import type { Command } from "commander";
import { writeFileSync } from "fs";
import * as db from "../lib/db.js";
import { formatBibTeX, formatCitation } from "../lib/citations.js";
import { resolvePaper } from "./paper.js";
import {
  printRefsList,
  printPaperDetail,
  printSuccess,
  printError,
  printInfo,
} from "../lib/formatter.js";
import type { CitationFormat } from "../types/index.js";
import ora from "ora";

export function registerRef(program: Command): void {
  const cmd = program.command("ref").description("Manage your reference library and export bibliographies");

  cmd
    .command("add <id>")
    .description("Add a paper to your reference library by DOI or arXiv ID")
    .option("-k, --key <key>", "Custom BibTeX cite key")
    .action(async (id: string, opts: { key?: string }) => {
      const spinner = ora("Fetching paper...").start();
      try {
        const paper = await resolvePaper(id);
        spinner.stop();
        if (!paper) { printError(`Could not find paper: ${id}`); process.exit(1); }
        db.addRef(paper, opts.key);
        printSuccess(`Added to references: "${paper.title}"`);
      } catch (err) {
        spinner.stop();
        const msg = err instanceof Error ? err.message : String(err);
        printError(msg.includes("already exists") ? msg : `Error: ${msg}`);
        process.exit(1);
      }
    });

  cmd
    .command("list")
    .description("List all references")
    .option("--json", "Output as JSON")
    .action((opts: { json?: boolean }) => {
      const refs = db.listRefs();
      if (opts.json) {
        console.log(JSON.stringify(refs, null, 2));
        return;
      }
      printRefsList(refs);
    });

  cmd
    .command("show <id>")
    .description("Show full details of a reference by ref ID")
    .action((id: string) => {
      const refs = db.listRefs();
      const ref = refs.find(r => r.refId === parseInt(id, 10));
      if (!ref) { printError(`Reference ${id} not found`); process.exit(1); }
      printPaperDetail(ref);
    });

  cmd
    .command("export")
    .description("Export references as BibTeX (or other format)")
    .option("-f, --format <fmt>", "Format: bibtex, apa, mla, chicago", "bibtex")
    .option("-o, --output <file>", "Output file (stdout if omitted)")
    .action((opts: { format: string; output?: string }) => {
      const refs = db.listRefs();
      if (refs.length === 0) {
        printInfo("No references to export.");
        return;
      }

      let output: string;
      if (opts.format === "bibtex") {
        output = refs.map(r => formatBibTeX(r, r.citeKey)).join("\n\n");
      } else {
        output = refs.map((r, i) => `[${i + 1}] ${formatCitation(r, opts.format as CitationFormat)}`).join("\n\n");
      }

      if (opts.output) {
        writeFileSync(opts.output, output, "utf8");
        printSuccess(`Exported ${refs.length} references to ${opts.output}`);
      } else {
        console.log(output);
      }
    });

  cmd
    .command("remove <id>")
    .description("Remove a reference by ref ID")
    .action((id: string) => {
      const refs = db.listRefs();
      const ref = refs.find(r => r.refId === parseInt(id, 10));
      if (!ref) { printError(`Reference ${id} not found`); process.exit(1); }
      db.removeRef(ref.refId);
      printSuccess(`Removed reference: "${ref.title}"`);
    });

  cmd
    .command("search <query>")
    .description("Search through saved references")
    .action((query: string) => {
      const results = db.searchRefs(query);
      if (results.length === 0) {
        printInfo(`No references matching "${query}"`);
      } else {
        printRefsList(results);
      }
    });
}
