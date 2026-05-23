import type { Command } from "commander";
import { getArxivPaper } from "../api/arxiv.js";
import { getCrossRefPaper } from "../api/crossref.js";
import { getSemanticScholarPaper } from "../api/semantic-scholar.js";
import { getPubMedPaper } from "../api/pubmed.js";
import { getOpenAlexPaper } from "../api/openalex.js";
import * as db from "../lib/db.js";
import { formatCitation } from "../lib/citations.js";
import { chatCompletion, withAICache, isAIConfigured, SYSTEM_PROMPT } from "../lib/ai.js";
import { conf } from "./config.js";
import {
  printPaperDetail,
  printSuccess,
  printError,
  printInfo,
  printRefsList,
} from "../lib/formatter.js";
import type { Paper, CitationFormat } from "../types/index.js";
import ora from "ora";
import chalk from "chalk";

export async function resolvePaper(id: string): Promise<Paper | null> {
  // Check local DB
  const saved = db.getPaper(id);
  if (saved) return saved;

  // Check HTTP cache
  const cached = db.getCached<Paper>(`paper:${id}`);
  if (cached) return cached;

  let paper: Paper | null = null;

  const clean = id.replace(/^https?:\/\/doi\.org\//i, "");

  if (/^arxiv:/i.test(clean) || /^\d{4}\.\d{4,5}/.test(clean)) {
    paper = await getArxivPaper(clean);
  } else if (/^doi:/i.test(clean) || /^10\.\d{4,}\//.test(clean)) {
    paper = await getCrossRefPaper(clean) ?? await getSemanticScholarPaper(clean);
  } else if (/^pmid:/i.test(clean) || /^\d{7,8}$/.test(clean)) {
    const pmid = clean.replace(/^pmid:/i, "");
    paper = await getPubMedPaper(pmid);
  } else {
    paper = await getSemanticScholarPaper(clean);
  }

  if (paper) db.setCached(`paper:${id}`, paper, 1440);
  return paper;
}

export function registerPaper(program: Command): void {
  const cmd = program.command("paper").description("Fetch paper details, abstracts, citations, and manage saved papers");

  cmd
    .command("get <id>")
    .description("Fetch full paper details by DOI, arXiv ID, or PMID")
    .option("--ai", "Append an AI-generated 2-sentence summary after the details")
    .action(async (id: string, opts: { ai?: boolean }) => {
      const spinner = ora("Fetching paper...").start();
      try {
        const paper = await resolvePaper(id);
        spinner.stop();
        if (!paper) {
          printError(`Could not find paper: ${id}`);
          process.exit(1);
        }
        printPaperDetail(paper);
        if (opts.ai) await appendAISummary(paper);
      } catch (err) {
        spinner.stop();
        printError(err instanceof Error ? err.message : String(err));
        process.exit(1);
      }
    });

  cmd
    .command("abstract <id>")
    .description("Show only the abstract of a paper")
    .option("--ai", "Append a plain-English AI explanation after the abstract")
    .action(async (id: string, opts: { ai?: boolean }) => {
      const spinner = ora("Fetching abstract...").start();
      try {
        const paper = await resolvePaper(id);
        spinner.stop();
        if (!paper) { printError(`Could not find paper: ${id}`); process.exit(1); }
        if (!paper.abstract) {
          printInfo("No abstract available for this paper.");
          return;
        }
        console.log();
        console.log(chalk.bold.white(paper.title));
        console.log(chalk.dim(`${paper.authors.slice(0, 3).join(", ")}  ${paper.year}`));
        console.log();
        console.log(paper.abstract);
        console.log();
        if (opts.ai) await appendAIExplain(paper);
      } catch (err) {
        spinner.stop();
        printError(err instanceof Error ? err.message : String(err));
        process.exit(1);
      }
    });

  cmd
    .command("cite <id>")
    .description("Generate a citation for a paper")
    .option("-f, --format <fmt>", "Citation format: bibtex, apa, mla, chicago (default: bibtex)", "bibtex")
    .option("-k, --key <key>", "Custom BibTeX cite key")
    .action(async (id: string, opts: { format: string; key?: string }) => {
      const validFormats = ["bibtex", "apa", "mla", "chicago"];
      if (!validFormats.includes(opts.format)) {
        printError(`Invalid format. Use: ${validFormats.join(", ")}`);
        process.exit(1);
      }
      const spinner = ora("Fetching paper...").start();
      try {
        const paper = await resolvePaper(id);
        spinner.stop();
        if (!paper) { printError(`Could not find paper: ${id}`); process.exit(1); }
        const citation = formatCitation(paper, opts.format as CitationFormat, opts.key);
        console.log(citation);
      } catch (err) {
        spinner.stop();
        printError(err instanceof Error ? err.message : String(err));
        process.exit(1);
      }
    });

  cmd
    .command("save <id>")
    .description("Save a paper to your local library")
    .option("-t, --tags <tags>", "Comma-separated tags")
    .action(async (id: string, opts: { tags?: string }) => {
      const spinner = ora("Fetching paper...").start();
      try {
        const paper = await resolvePaper(id);
        spinner.stop();
        if (!paper) { printError(`Could not find paper: ${id}`); process.exit(1); }
        const tags = opts.tags ? opts.tags.split(",").map(t => t.trim()) : [];
        db.savePaper(paper, tags);
        printSuccess(`Saved: "${paper.title}"`);
      } catch (err) {
        spinner.stop();
        printError(err instanceof Error ? err.message : String(err));
        process.exit(1);
      }
    });

  cmd
    .command("list")
    .description("List all saved papers")
    .option("-t, --tag <tag>", "Filter by tag")
    .option("--json", "Output as JSON")
    .action(async (opts: { tag?: string; json?: boolean }) => {
      const papers = db.listPapers(opts.tag);
      if (opts.json) {
        console.log(JSON.stringify(papers, null, 2));
        return;
      }
      if (papers.length === 0) {
        printInfo("No saved papers. Use: eddington paper save <doi|arxiv-id>");
        return;
      }
      const { printPapersTable } = await import("../lib/formatter.js");
      printPapersTable(papers);
    });

  cmd
    .command("delete <id>")
    .description("Remove a paper from your local library")
    .action((id: string) => {
      const paper = db.getPaper(id);
      if (!paper) {
        printError(`Paper not found in library: ${id}`);
        process.exit(1);
      }
      db.deletePaper(id);
      printSuccess(`Removed: "${paper.title}"`);
    });
}

async function appendAISummary(paper: Paper): Promise<void> {
  if (!isAIConfigured(conf.store)) {
    printInfo("AI not configured. Run: eddington ai setup");
    return;
  }
  if (!paper.abstract) { printInfo("No abstract to summarize."); return; }
  const spinner = ora("Generating AI summary...").start();
  try {
    const ttl = conf.get("aiCacheTtl") ?? 1440;
    const summary = await withAICache(`ai-summary:${paper.id}`, ttl, () =>
      chatCompletion(
        [{ role: "user", content: `Summarize in 2-3 sentences:\n\nTitle: ${paper.title}\n\n${paper.abstract}` }],
        SYSTEM_PROMPT,
        conf.store,
      ).then(r => r.content)
    );
    spinner.stop();
    console.log(chalk.bold("AI Summary:"));
    console.log(summary);
    console.log();
  } catch (err) {
    spinner.stop();
    printError(`AI error: ${err instanceof Error ? err.message : String(err)}`);
  }
}

async function appendAIExplain(paper: Paper): Promise<void> {
  if (!isAIConfigured(conf.store)) {
    printInfo("AI not configured. Run: eddington ai setup");
    return;
  }
  if (!paper.abstract) { printInfo("No abstract to explain."); return; }
  const spinner = ora("Generating plain-English explanation...").start();
  try {
    const ttl = conf.get("aiCacheTtl") ?? 1440;
    const explanation = await withAICache(`ai-explain:${paper.id}`, ttl, () =>
      chatCompletion(
        [{ role: "user", content: `Explain to a non-specialist in 3-4 plain sentences:\n\nTitle: ${paper.title}\n\n${paper.abstract}` }],
        SYSTEM_PROMPT,
        conf.store,
      ).then(r => r.content)
    );
    spinner.stop();
    console.log(chalk.bold("Plain-English Explanation:"));
    console.log(explanation);
    console.log();
  } catch (err) {
    spinner.stop();
    printError(`AI error: ${err instanceof Error ? err.message : String(err)}`);
  }
}
