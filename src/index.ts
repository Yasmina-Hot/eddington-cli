import { Command } from "commander";
import chalk from "chalk";
import { clearExpired, listPapers, listNotes, listRefs } from "./lib/db.js";
import { registerSearch } from "./commands/search.js";
import { registerPaper } from "./commands/paper.js";
import { registerCalc } from "./commands/calc.js";
import { registerNote } from "./commands/note.js";
import { registerRef } from "./commands/ref.js";
import { registerDataset } from "./commands/dataset.js";
import { registerJournal } from "./commands/journal.js";
import { registerConfig, conf } from "./commands/config.js";
import { registerAI } from "./commands/ai.js";
import { printError } from "./lib/formatter.js";

async function showWelcome(): Promise<void> {
  // DB stats (best-effort — DB may not exist yet on first run)
  let papers = 0, notes = 0, refs = 0;
  try {
    clearExpired();
    papers = listPapers().length;
    notes  = listNotes().length;
    refs   = listRefs().length;
  } catch { /* first run, DB not yet created */ }

  const aiProvider = conf.get("aiProvider");
  const aiModel    = conf.get("aiModel");

  const w = Math.min(process.stdout.columns ?? 60, 60);
  const line = chalk.dim("─".repeat(w));

  console.log();
  console.log(chalk.bold.white("  eddington") + chalk.dim("  v0.1.0") + chalk.dim("  Scientific Research CLI"));
  console.log(line);
  console.log();

  // Library stats
  const statsLine = [
    chalk.cyan(`${papers}`) + chalk.dim(" papers"),
    chalk.cyan(`${notes}`) + chalk.dim(" notes"),
    chalk.cyan(`${refs}`) + chalk.dim(" references"),
  ].join("  ·  ");
  console.log("  " + statsLine);

  // AI status
  if (aiProvider) {
    const model = aiModel ?? "(default model)";
    console.log("  " + chalk.dim("AI:  ") + chalk.green(`${aiProvider}`) + chalk.dim(` › ${model}`));
  } else {
    console.log("  " + chalk.dim("AI:  ") + chalk.yellow("not configured") + chalk.dim("  →  eddington ai setup"));
  }

  console.log();
  console.log(line);
  console.log();
  console.log(chalk.bold("  Quick commands:"));
  console.log(`  ${chalk.cyan("eddington search")} ${chalk.dim('"your topic"')}             search literature`);
  console.log(`  ${chalk.cyan("eddington paper cite")} ${chalk.dim("<doi>")}               generate citation`);
  console.log(`  ${chalk.cyan("eddington calc expr")} ${chalk.dim('"G * M / r^2"')}        calculate`);
  console.log(`  ${chalk.cyan("eddington ai ask")} ${chalk.dim('"explain X"')}             ask AI`);
  console.log(`  ${chalk.cyan("eddington --help")}                         all commands`);
  console.log();
}

// Show welcome when invoked with no arguments
if (process.argv.length === 2) {
  showWelcome().then(() => process.exit(0));
} else {
  const program = new Command();

  program
    .name("eddington")
    .description("Scientific research CLI — literature search, calculations, notes, references, and more")
    .version("0.1.0")
    .option("--no-color", "Disable colored output")
    .option("--json", "Output results as JSON (where supported)")
    .hook("preAction", () => {
      try { clearExpired(); } catch { /* non-fatal */ }
    });

  registerSearch(program);
  registerPaper(program);
  registerCalc(program);
  registerNote(program);
  registerRef(program);
  registerDataset(program);
  registerJournal(program);
  registerConfig(program);
  registerAI(program);

  program.addHelpText("after", `
Examples:
  $ eddington search "gravitational waves" -n 10 -y 2023
  $ eddington search "CRISPR gene editing" --sources arxiv,pubmed --ai-suggest
  $ eddington paper get 10.1103/PhysRevLett.116.061102 --ai
  $ eddington paper cite 10.1038/nature12345 --format apa
  $ eddington calc expr "G * 1.989e30 / (6.957e8)^2"
  $ eddington calc const planck
  $ eddington calc units "1 AU to km"
  $ eddington calc stats 2.1 3.4 2.9 3.1 2.7
  $ eddington note add "LIGO summary" "First detection of gravitational waves" --tag physics
  $ eddington note search "gravitational"
  $ eddington ref add 10.1103/PhysRevLett.116.061102
  $ eddington ref export --format bibtex --output thesis.bib
  $ eddington dataset search "climate change temperature"
  $ eddington journal info 0028-0836
  $ eddington ai setup
  $ eddington ai ask "what is the difference between CRISPR-Cas9 and base editing?"
  $ eddington ai summarize 2301.00001
  $ eddington ai compare 10.1038/s41586-021-03819-2 2301.00001
  $ eddington config set default-citation-format apa
`);

  program.parseAsync(process.argv).catch(err => {
    printError(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
