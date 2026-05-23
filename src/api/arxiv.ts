import { parseStringPromise } from "xml2js";
import { http } from "../lib/http.js";
import type { Paper, SearchOptions } from "../types/index.js";

const BASE = "http://export.arxiv.org/api/query";

interface ArxivEntry {
  id: string[];
  title: string[];
  author: { name: string[] }[];
  published: string[];
  summary?: string[];
  link?: { $: { href: string; type?: string; rel?: string } }[];
  "arxiv:doi"?: string[];
  "arxiv:journal_ref"?: string[];
}

interface ArxivFeed {
  feed: {
    entry?: ArxivEntry[];
  };
}

function parseEntry(entry: ArxivEntry): Paper {
  const rawId = entry.id[0].replace("http://arxiv.org/abs/", "").replace("https://arxiv.org/abs/", "");
  const arxivId = rawId.replace(/v\d+$/, "");
  const doi = entry["arxiv:doi"]?.[0];
  const pdfLink = entry.link?.find(l => l.$.type === "application/pdf")?.$.href ?? `https://arxiv.org/pdf/${arxivId}`;

  return {
    id: `arxiv:${arxivId}`,
    arxivId,
    title: (entry.title[0] ?? "").replace(/\s+/g, " ").trim(),
    authors: (entry.author ?? []).map(a => a.name[0]),
    year: new Date(entry.published[0]).getFullYear(),
    abstract: (entry.summary?.[0] ?? "").replace(/\s+/g, " ").trim(),
    url: `https://arxiv.org/abs/${arxivId}`,
    source: "arxiv",
    doi,
    journal: entry["arxiv:journal_ref"]?.[0],
  };
}

export async function searchArxiv(options: SearchOptions): Promise<Paper[]> {
  const parts: string[] = [];
  if (options.author) parts.push(`au:${options.author}`);
  const base = options.author ? `ti:${options.query} OR abs:${options.query}` : `all:${options.query}`;
  parts.push(base);
  const q = parts.join(" AND ");

  const params: Record<string, string | number> = {
    search_query: q,
    max_results: options.limit,
    sortBy: "relevance",
  };
  if (options.year) {
    params.search_query = `${q} AND submittedDate:[${options.year}01010000 TO ${options.year}12312359]`;
  }

  const { data } = await http.get<string>(BASE, { params, responseType: "text" });
  const parsed = await parseStringPromise(data) as ArxivFeed;
  const entries = parsed.feed.entry ?? [];
  return entries.map(parseEntry);
}

export async function getArxivPaper(id: string): Promise<Paper | null> {
  const clean = id.replace(/^arxiv:/i, "").replace(/v\d+$/, "");
  const { data } = await http.get<string>(BASE, {
    params: { id_list: clean },
    responseType: "text",
  });
  const parsed = await parseStringPromise(data) as ArxivFeed;
  const entries = parsed.feed.entry ?? [];
  return entries.length > 0 ? parseEntry(entries[0]) : null;
}
