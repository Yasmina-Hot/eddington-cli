import type { Command } from "commander";
import ora from "ora";
import { searchJournals, getJournalByISSN } from "../api/openalex.js";
import { printJournalDetail, printJournalsTable, printError, printInfo } from "../lib/formatter.js";

export function registerJournal(program: Command): void {
  const cmd = program.command("journal").description("Look up journal info, h-index, and open access status");

  cmd
    .command("search <query>")
    .description("Search for journals by name or subject")
    .option("-n, --limit <n>", "Number of results", "10")
    .option("--json", "Output as JSON")
    .action(async (query: string, opts: { limit: string; json?: boolean }) => {
      const limit = Math.max(1, parseInt(opts.limit, 10) || 10);
      const spinner = ora(`Searching journals for "${query}"...`).start();
      try {
        const journals = await searchJournals(query, limit);
        spinner.stop();
        if (opts.json) {
          console.log(JSON.stringify(journals, null, 2));
          return;
        }
        printJournalsTable(journals);
      } catch (err) {
        spinner.stop();
        printError(err instanceof Error ? err.message : String(err));
        process.exit(1);
      }
    });

  cmd
    .command("info <issn-or-name>")
    .description("Get detailed info for a journal by ISSN or exact name")
    .option("--json", "Output as JSON")
    .action(async (id: string, opts: { json?: boolean }) => {
      const spinner = ora("Fetching journal info...").start();
      try {
        // Detect ISSN format
        const isISSN = /^\d{4}-?\d{3}[\dX]$/i.test(id);
        let journal = null;

        if (isISSN) {
          journal = await getJournalByISSN(id);
        } else {
          const results = await searchJournals(id, 1);
          journal = results[0] ?? null;
        }

        spinner.stop();
        if (!journal) {
          printInfo(`No journal found for: ${id}`);
          return;
        }
        if (opts.json) {
          console.log(JSON.stringify(journal, null, 2));
          return;
        }
        printJournalDetail(journal);
      } catch (err) {
        spinner.stop();
        printError(err instanceof Error ? err.message : String(err));
        process.exit(1);
      }
    });
}
