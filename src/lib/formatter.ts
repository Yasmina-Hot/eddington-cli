import chalk from "chalk";
import Table from "cli-table3";
import type { Paper, Note, Dataset, Journal, SavedPaper } from "../types/index.js";

export function truncate(str: string, maxLen: number): string {
  if (str.length <= maxLen) return str;
  return str.slice(0, maxLen - 1) + "…";
}

export function formatAuthors(authors: string[], max = 3): string {
  if (authors.length === 0) return "Unknown";
  if (authors.length <= max) return authors.join(", ");
  return `${authors.slice(0, max).join(", ")} et al.`;
}

export function printPapersTable(papers: Paper[]): void {
  const tw = process.stdout.columns ?? 120;
  const titleW = Math.min(55, Math.floor(tw * 0.42));
  const authorW = Math.min(28, Math.floor(tw * 0.20));

  const table = new Table({
    head: [
      chalk.cyan("#"),
      chalk.cyan("Title"),
      chalk.cyan("Authors"),
      chalk.cyan("Year"),
      chalk.cyan("Source"),
      chalk.cyan("Citations"),
    ],
    colWidths: [4, titleW, authorW, 6, 14, 10],
    wordWrap: false,
    style: { head: [], border: ["grey"] },
  });

  papers.forEach((p, i) => {
    table.push([
      chalk.dim(String(i + 1)),
      truncate(p.title, titleW - 2),
      truncate(formatAuthors(p.authors), authorW - 2),
      String(p.year ?? "?"),
      p.source,
      p.citationCount !== undefined ? String(p.citationCount) : "—",
    ]);
  });

  console.log(table.toString());
}

export function printPaperDetail(paper: Paper): void {
  console.log();
  console.log(chalk.bold.white(paper.title));
  console.log(chalk.dim("─".repeat(Math.min(paper.title.length, 80))));
  console.log(chalk.cyan("Authors:   ") + formatAuthors(paper.authors, 10));
  console.log(chalk.cyan("Year:      ") + (paper.year ?? "Unknown"));
  if (paper.journal) console.log(chalk.cyan("Journal:   ") + paper.journal);
  if (paper.doi) console.log(chalk.cyan("DOI:       ") + paper.doi);
  if (paper.arxivId) console.log(chalk.cyan("arXiv:     ") + paper.arxivId);
  if (paper.pmid) console.log(chalk.cyan("PMID:      ") + paper.pmid);
  if (paper.citationCount !== undefined) console.log(chalk.cyan("Citations: ") + paper.citationCount);
  console.log(chalk.cyan("Source:    ") + paper.source);
  console.log(chalk.cyan("URL:       ") + chalk.underline(paper.url));
  if (paper.abstract) {
    console.log();
    console.log(chalk.bold("Abstract:"));
    console.log(wrapText(paper.abstract, 80));
  }
  console.log();
}

export function printNotesList(notes: Note[]): void {
  if (notes.length === 0) {
    printInfo("No notes found.");
    return;
  }
  const table = new Table({
    head: [chalk.cyan("ID"), chalk.cyan("Title"), chalk.cyan("Tags"), chalk.cyan("Updated")],
    colWidths: [6, 45, 25, 22],
    style: { head: [], border: ["grey"] },
  });
  notes.forEach(n => {
    table.push([
      chalk.dim(String(n.id)),
      truncate(n.title, 43),
      n.tags.join(", ") || chalk.dim("—"),
      formatDate(n.updatedAt),
    ]);
  });
  console.log(table.toString());
}

export function printNoteDetail(note: Note): void {
  console.log();
  console.log(chalk.bold.white(`[${note.id}] ${note.title}`));
  if (note.tags.length > 0) {
    console.log(chalk.cyan("Tags: ") + note.tags.map(t => chalk.yellow(`#${t}`)).join(" "));
  }
  console.log(chalk.dim(`Created: ${formatDate(note.createdAt)}  Updated: ${formatDate(note.updatedAt)}`));
  console.log(chalk.dim("─".repeat(60)));
  console.log(note.content);
  console.log();
}

export function printDatasetsTable(datasets: Dataset[]): void {
  if (datasets.length === 0) {
    printInfo("No datasets found.");
    return;
  }
  const table = new Table({
    head: [chalk.cyan("#"), chalk.cyan("Name"), chalk.cyan("Source"), chalk.cyan("Description")],
    colWidths: [4, 35, 16, 45],
    wordWrap: false,
    style: { head: [], border: ["grey"] },
  });
  datasets.forEach((d, i) => {
    table.push([
      chalk.dim(String(i + 1)),
      truncate(d.name, 33),
      d.source,
      truncate(d.description, 43),
    ]);
  });
  console.log(table.toString());
}

export function printJournalDetail(journal: Journal): void {
  console.log();
  console.log(chalk.bold.white(journal.name));
  if (journal.issn) console.log(chalk.cyan("ISSN:        ") + journal.issn);
  if (journal.publisher) console.log(chalk.cyan("Publisher:   ") + journal.publisher);
  console.log(chalk.cyan("Open Access: ") + (journal.isOpenAccess ? chalk.green("Yes") : chalk.red("No")));
  if (journal.hIndex !== undefined) console.log(chalk.cyan("h-index:     ") + journal.hIndex);
  if (journal.worksCount !== undefined) console.log(chalk.cyan("Works:       ") + journal.worksCount.toLocaleString());
  if (journal.citedByCount !== undefined) console.log(chalk.cyan("Total cites: ") + journal.citedByCount.toLocaleString());
  if (journal.subjects && journal.subjects.length > 0) {
    console.log(chalk.cyan("Subjects:    ") + journal.subjects.slice(0, 5).join(", "));
  }
  if (journal.url) console.log(chalk.cyan("URL:         ") + chalk.underline(journal.url));
  console.log();
}

export function printJournalsTable(journals: Journal[]): void {
  if (journals.length === 0) {
    printInfo("No journals found.");
    return;
  }
  const table = new Table({
    head: [chalk.cyan("#"), chalk.cyan("Name"), chalk.cyan("Publisher"), chalk.cyan("OA"), chalk.cyan("h-index")],
    colWidths: [4, 40, 30, 5, 9],
    style: { head: [], border: ["grey"] },
  });
  journals.forEach((j, i) => {
    table.push([
      chalk.dim(String(i + 1)),
      truncate(j.name, 38),
      truncate(j.publisher ?? "—", 28),
      j.isOpenAccess ? chalk.green("✓") : chalk.red("✗"),
      j.hIndex !== undefined ? String(j.hIndex) : "—",
    ]);
  });
  console.log(table.toString());
}

export function printRefsList(refs: (SavedPaper & { citeKey?: string; refId: number })[]): void {
  if (refs.length === 0) {
    printInfo("No references found.");
    return;
  }
  const table = new Table({
    head: [chalk.cyan("ID"), chalk.cyan("Cite Key"), chalk.cyan("Title"), chalk.cyan("Authors"), chalk.cyan("Year")],
    colWidths: [5, 22, 40, 25, 6],
    style: { head: [], border: ["grey"] },
  });
  refs.forEach(r => {
    table.push([
      chalk.dim(String(r.refId)),
      chalk.yellow(r.citeKey ?? "—"),
      truncate(r.title, 38),
      truncate(formatAuthors(r.authors), 23),
      String(r.year ?? "?"),
    ]);
  });
  console.log(table.toString());
}

export function printSuccess(msg: string): void {
  console.log(chalk.green("✓ ") + msg);
}

export function printError(msg: string): void {
  console.error(chalk.red("✗ ") + msg);
}

export function printWarning(msg: string): void {
  console.log(chalk.yellow("⚠ ") + msg);
}

export function printInfo(msg: string): void {
  console.log(chalk.blue("ℹ ") + msg);
}

export function printDivider(): void {
  console.log(chalk.dim("─".repeat(60)));
}

function wrapText(text: string, width: number): string {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if (current.length + word.length + 1 > width) {
      if (current) lines.push(current);
      current = word;
    } else {
      current = current ? `${current} ${word}` : word;
    }
  }
  if (current) lines.push(current);
  return lines.join("\n");
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toISOString().slice(0, 10);
  } catch {
    return iso;
  }
}
