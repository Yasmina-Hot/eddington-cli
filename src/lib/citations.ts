import type { Paper, CitationFormat } from "../types/index.js";

function toAscii(str: string): string {
  return str.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9]/g, "");
}

function escapeBibTeX(str: string): string {
  return str
    .replace(/\\/g, "\\textbackslash{}")
    .replace(/&/g, "\\&")
    .replace(/%/g, "\\%")
    .replace(/\$/g, "\\$")
    .replace(/#/g, "\\#")
    .replace(/_/g, "\\_")
    .replace(/\{/g, "\\{")
    .replace(/\}/g, "\\}");
}

export function generateCiteKey(paper: Paper): string {
  const lastName = paper.authors[0]
    ? toAscii(paper.authors[0].split(" ").pop() ?? paper.authors[0]).toLowerCase()
    : "unknown";
  const year = paper.year ?? "0000";
  const word = toAscii((paper.title.split(/\s+/)[0] ?? "untitled")).toLowerCase();
  return `${lastName}${year}${word}`;
}

export function formatBibTeX(paper: Paper, citeKey?: string): string {
  const key = citeKey ?? generateCiteKey(paper);
  const type = paper.doi && paper.journal ? "@article" : "@misc";
  const authors = paper.authors.join(" and ");
  const title = escapeBibTeX(paper.title);

  const fields: [string, string][] = [
    ["title", `{${title}}`],
    ["author", `{${escapeBibTeX(authors)}}`],
    ["year", `{${paper.year}}`],
  ];

  if (paper.journal) fields.push(["journal", `{${escapeBibTeX(paper.journal)}}`]);
  if (paper.volume) fields.push(["volume", `{${paper.volume}}`]);
  if (paper.issue) fields.push(["number", `{${paper.issue}}`]);
  if (paper.pages) fields.push(["pages", `{${paper.pages}}`]);
  if (paper.doi) fields.push(["doi", `{${paper.doi}}`]);
  if (paper.arxivId) fields.push(["note", `{arXiv:${paper.arxivId}}`]);
  fields.push(["url", `{${paper.url}}`]);

  const body = fields.map(([k, v]) => `  ${k} = ${v}`).join(",\n");
  return `${type}{${key},\n${body}\n}`;
}

export function formatAPA(paper: Paper): string {
  const MAX_AUTHORS = 20;
  const authorList = paper.authors.length <= MAX_AUTHORS
    ? paper.authors
    : [...paper.authors.slice(0, 19), "...", paper.authors[paper.authors.length - 1]];

  const formattedAuthors = authorList.map(a => {
    const parts = a.trim().split(/\s+/);
    if (parts.length < 2) return a;
    const last = parts.pop()!;
    const initials = parts.map(p => p[0].toUpperCase() + ".").join(" ");
    return `${last}, ${initials}`;
  }).join(", ");

  let citation = `${formattedAuthors} (${paper.year}). ${paper.title}.`;

  if (paper.journal) {
    citation += ` *${paper.journal}*`;
    if (paper.volume) {
      citation += `, *${paper.volume}*`;
      if (paper.issue) citation += `(${paper.issue})`;
    }
    if (paper.pages) citation += `, ${paper.pages}`;
    citation += ".";
  }

  if (paper.doi) citation += ` https://doi.org/${paper.doi}`;
  else citation += ` ${paper.url}`;

  return citation;
}

export function formatMLA(paper: Paper): string {
  const maxAuthors = 3;
  let authorStr: string;

  if (paper.authors.length === 0) {
    authorStr = "Unknown";
  } else if (paper.authors.length === 1) {
    const parts = paper.authors[0].trim().split(/\s+/);
    const last = parts.pop()!;
    authorStr = `${last}, ${parts.join(" ")}`;
  } else if (paper.authors.length <= maxAuthors) {
    const first = paper.authors[0].trim().split(/\s+/);
    const firstLast = first.pop()!;
    const firstFormatted = `${firstLast}, ${first.join(" ")}`;
    const rest = paper.authors.slice(1).join(", ");
    authorStr = `${firstFormatted}, and ${rest}`;
  } else {
    const first = paper.authors[0].trim().split(/\s+/);
    const firstLast = first.pop()!;
    authorStr = `${firstLast}, ${first.join(" ")}, et al.`;
  }

  let citation = `${authorStr}. "${paper.title}."`;

  if (paper.journal) {
    citation += ` *${paper.journal}*`;
    if (paper.volume) citation += `, vol. ${paper.volume}`;
    if (paper.issue) citation += `, no. ${paper.issue}`;
    citation += `, ${paper.year}`;
    if (paper.pages) citation += `, pp. ${paper.pages}`;
    citation += ".";
  } else {
    citation += ` ${paper.year}.`;
  }

  if (paper.doi) citation += ` DOI: ${paper.doi}.`;
  else citation += ` ${paper.url}.`;

  return citation;
}

export function formatChicago(paper: Paper): string {
  const MAX_AUTHORS = 10;
  let authorStr: string;

  if (paper.authors.length === 0) {
    authorStr = "Unknown";
  } else if (paper.authors.length <= MAX_AUTHORS) {
    authorStr = paper.authors.join(", ");
  } else {
    authorStr = paper.authors.slice(0, 7).join(", ") + " et al.";
  }

  let citation = `${authorStr}. "${paper.title}."`;

  if (paper.journal) {
    citation += ` *${paper.journal}*`;
    if (paper.volume) citation += ` ${paper.volume}`;
    if (paper.issue) citation += `, no. ${paper.issue}`;
    citation += ` (${paper.year})`;
    if (paper.pages) citation += `: ${paper.pages}`;
    citation += ".";
  } else {
    citation += ` ${paper.year}.`;
  }

  if (paper.doi) citation += ` https://doi.org/${paper.doi}.`;

  return citation;
}

export function formatCitation(paper: Paper, format: CitationFormat, citeKey?: string): string {
  switch (format) {
    case "bibtex": return formatBibTeX(paper, citeKey);
    case "apa": return formatAPA(paper);
    case "mla": return formatMLA(paper);
    case "chicago": return formatChicago(paper);
  }
}
