import type { Command } from "commander";
import pLimit from "p-limit";
import ora from "ora";
import chalk from "chalk";
import readline from "readline";
import { searchArxiv } from "../api/arxiv.js";
import { searchPubMed } from "../api/pubmed.js";
import { searchSemanticScholar } from "../api/semantic-scholar.js";
import { searchCrossRef } from "../api/crossref.js";
import { searchOpenAlex } from "../api/openalex.js";
import * as db from "../lib/db.js";
import { printPapersTable, printError, printInfo, printWarning } from "../lib/formatter.js";
import { chatCompletion, isAIConfigured, SYSTEM_PROMPT } from "../lib/ai.js";
import type { Paper, SearchOptions, SourceResult } from "../types/index.js";
import { conf } from "./config.js";
import { createHash } from "crypto";
import openUrl from "open";

const ALL_SOURCES = ["arxiv", "pubmed", "ss", "crossref", "openalex"];

function cacheKey(options: SearchOptions): string {
  const hash = createHash("md5").update(JSON.stringify(options)).digest("hex").slice(0, 12);
  return `search:${hash}`;
}

function normalizeTitle(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9\s]/g, "").replace(/\s+/g, " ").trim();
}

function deduplicatePapers(papers: Paper[]): Paper[] {
  const seenDois = new Set<string>();
  const seenTitles = new Set<string>();
  const result: Paper[] = [];

  for (const paper of papers) {
    if (paper.doi) {
      const doi = paper.doi.toLowerCase();
      if (seenDois.has(doi)) continue;
      seenDois.add(doi);
    }
    const normTitle = normalizeTitle(paper.title);
    if (seenTitles.has(normTitle)) continue;
    seenTitles.add(normTitle);
    result.push(paper);
  }

  return result;
}

function sortPapers(papers: Paper[]): Paper[] {
  return papers.sort((a, b) => {
    const yearDiff = (b.year ?? 0) - (a.year ?? 0);
    if (yearDiff !== 0) return yearDiff;
    return (b.citationCount ?? 0) - (a.citationCount ?? 0);
  });
}

export function registerSearch(program: Command): void {
  program
    .command("search <query>")
    .description("Search papers across arXiv, PubMed, Semantic Scholar, CrossRef, and OpenAlex")
    .option("-n, --limit <n>", "Results per source", String(conf.get("defaultResultLimit") ?? 5))
    .option("-y, --year <year>", "Filter by publication year")
    .option("-a, --author <name>", "Filter by author name")
    .option("-f, --field <field>", "Subject field filter")
    .option("-s, --sources <list>", "Comma-separated sources: arxiv,pubmed,ss,crossref,openalex", "all")
    .option("--no-cache", "Bypass cached results")
    .option("--json", "Output results as JSON")
    .option("--ai-suggest", "Show AI-generated alternative search queries after results")
    .action(async (query: string, opts: {
      limit: string;
      year?: string;
      author?: string;
      field?: string;
      sources: string;
      cache: boolean;
      json?: boolean;
      aiSuggest?: boolean;
    }) => {
      const limit = Math.max(1, Math.min(50, parseInt(opts.limit, 10) || 5));
      const sources = opts.sources === "all" ? ALL_SOURCES : opts.sources.split(",").map(s => s.trim().toLowerCase());

      const searchOpts: SearchOptions = {
        query,
        limit,
        year: opts.year ? parseInt(opts.year, 10) : undefined,
        author: opts.author,
        field: opts.field,
        sources,
      };

      // Check cache
      if (opts.cache !== false) {
        const cached = db.getCached<Paper[]>(cacheKey(searchOpts));
        if (cached) {
          if (opts.json) { console.log(JSON.stringify(cached, null, 2)); return; }
          printInfo("(cached results)");
          printPapersTable(cached);
          await interactiveOpen(cached);
          return;
        }
      }

      const spinner = ora(`Searching "${query}" across ${sources.join(", ")}...`).start();
      const limit3 = pLimit(3);
      const start = Date.now();

      const tasks = sources.map(source => limit3(async (): Promise<SourceResult> => {
        const t0 = Date.now();
        try {
          let papers: Paper[] = [];
          switch (source) {
            case "arxiv": papers = await searchArxiv(searchOpts); break;
            case "pubmed": papers = await searchPubMed(searchOpts); break;
            case "ss": papers = await searchSemanticScholar(searchOpts); break;
            case "crossref": papers = await searchCrossRef(searchOpts); break;
            case "openalex": papers = await searchOpenAlex(searchOpts); break;
          }
          return { source, papers, durationMs: Date.now() - t0 };
        } catch (err) {
          return {
            source,
            papers: [],
            durationMs: Date.now() - t0,
            error: err instanceof Error ? err.message : String(err),
          };
        }
      }));

      const results = await Promise.all(tasks);
      spinner.stop();

      // Report errors
      const errors = results.filter(r => r.error);
      errors.forEach(r => printWarning(`${r.source}: ${r.error}`));

      // Merge, dedup, sort
      const all = results.flatMap(r => r.papers);
      const papers = sortPapers(deduplicatePapers(all));

      if (papers.length === 0) {
        printInfo(`No results found for "${query}"`);
        return;
      }

      // Cache results
      const ttl = conf.get("cacheTtlMinutes") ?? 60;
      db.setCached(cacheKey(searchOpts), papers, ttl);

      if (opts.json) {
        console.log(JSON.stringify(papers, null, 2));
        return;
      }

      printInfo(`Found ${papers.length} results in ${((Date.now() - start) / 1000).toFixed(1)}s`);
      printPapersTable(papers);

      if (opts.aiSuggest) await showAISuggestedQueries(query, papers);

      await interactiveOpen(papers);
    });
}

async function showAISuggestedQueries(query: string, papers: Paper[]): Promise<void> {
  if (!isAIConfigured(conf.store)) {
    printInfo("Tip: run `eddington ai setup` to enable AI-suggested queries (--ai-suggest)");
    return;
  }
  const spinner = ora("Generating related search queries...").start();
  try {
    const titles = papers.slice(0, 5).map(p => `- ${p.title} (${p.year})`).join("\n");
    const prompt = `The user searched for: "${query}"\n\nTop results:\n${titles}\n\nSuggest 3 alternative or more specific search queries that would help find related papers the user may have missed. Output only the 3 queries, one per line, no numbering.`;
    const res = await chatCompletion([{ role: "user", content: prompt }], SYSTEM_PROMPT, conf.store);
    spinner.stop();
    console.log();
    console.log(chalk.bold("AI-suggested related queries:"));
    res.content.split("\n").filter(l => l.trim()).forEach(line => {
      console.log(chalk.cyan("  → ") + line.trim());
    });
    console.log();
  } catch {
    spinner.stop();
  }
}

async function interactiveOpen(papers: Paper[]): Promise<void> {
  if (!process.stdout.isTTY) return;

  return new Promise(resolve => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question("\nOpen paper [1-" + papers.length + ", q=quit]: ", async answer => {
      rl.close();
      const n = parseInt(answer, 10);
      if (!isNaN(n) && n >= 1 && n <= papers.length) {
        const paper = papers[n - 1];
        await openUrl(paper.url);
        printInfo(`Opening: ${paper.url}`);
      }
      resolve();
    });
  });
}
