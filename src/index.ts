import { Command } from "commander";
import { clearExpired } from "./lib/db.js";
import { registerSearch } from "./commands/search.js";
import { registerPaper } from "./commands/paper.js";
import { registerCalc } from "./commands/calc.js";
import { registerNote } from "./commands/note.js";
import { registerRef } from "./commands/ref.js";
import { registerDataset } from "./commands/dataset.js";
import { registerJournal } from "./commands/journal.js";
import { registerConfig } from "./commands/config.js";
import { printError } from "./lib/formatter.js";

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

program.addHelpText("after", `
Examples:
  $ eddington search "gravitational waves" -n 10 -y 2023
  $ eddington search "CRISPR gene editing" --sources arxiv,pubmed
  $ eddington paper get 10.1103/PhysRevLett.116.061102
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
  $ eddington config set default-citation-format apa
`);

program.parseAsync(process.argv).catch(err => {
  printError(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
