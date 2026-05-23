import { http } from "../lib/http.js";
import type { Paper, SearchOptions } from "../types/index.js";

const BASE = "https://api.crossref.org";

interface CrossRefAuthor {
  given?: string;
  family?: string;
  sequence?: string;
}

interface CrossRefWork {
  DOI: string;
  title: string[];
  author?: CrossRefAuthor[];
  published?: { "date-parts": [number[], ...number[][]] };
  "published-print"?: { "date-parts": [number[], ...number[][]] };
  "published-online"?: { "date-parts": [number[], ...number[][]] };
  abstract?: string;
  "container-title"?: string[];
  volume?: string;
  issue?: string;
  page?: string;
  URL: string;
  "is-referenced-by-count"?: number;
  subject?: string[];
}

function formatAuthor(a: CrossRefAuthor): string {
  if (a.given && a.family) return `${a.given} ${a.family}`;
  return a.family ?? a.given ?? "Unknown";
}

function getYear(work: CrossRefWork): number {
  const dateParts =
    work.published?.["date-parts"]?.[0] ??
    work["published-print"]?.["date-parts"]?.[0] ??
    work["published-online"]?.["date-parts"]?.[0];
  return dateParts?.[0] ?? 0;
}

function stripHtmlTags(html: string): string {
  return html.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
}

export function workToPaper(work: CrossRefWork): Paper {
  return {
    id: `doi:${work.DOI}`,
    title: work.title?.[0] ?? "Untitled",
    authors: (work.author ?? []).map(formatAuthor),
    year: getYear(work),
    abstract: work.abstract ? stripHtmlTags(work.abstract) : undefined,
    url: work.URL ?? `https://doi.org/${work.DOI}`,
    source: "crossref",
    doi: work.DOI,
    journal: work["container-title"]?.[0],
    volume: work.volume,
    issue: work.issue,
    pages: work.page,
    citationCount: work["is-referenced-by-count"],
    keywords: work.subject,
  };
}

export async function searchCrossRef(options: SearchOptions): Promise<Paper[]> {
  const params: Record<string, string | number> = {
    query: options.query,
    rows: options.limit,
    mailto: "eddington-cli@example.com",
  };
  if (options.author) params["query.author"] = options.author;
  if (options.year) params.filter = `from-pub-date:${options.year}-01-01,until-pub-date:${options.year}-12-31`;

  const { data } = await http.get<{ message: { items: CrossRefWork[] } }>(`${BASE}/works`, { params });
  return (data.message.items ?? []).map(workToPaper);
}

export async function getCrossRefPaper(doi: string): Promise<Paper | null> {
  const clean = doi.replace(/^doi:/i, "").replace(/^https?:\/\/doi\.org\//i, "");
  try {
    const { data } = await http.get<{ message: CrossRefWork }>(
      `${BASE}/works/${encodeURIComponent(clean)}`,
      { params: { mailto: "eddington-cli@example.com" } }
    );
    return workToPaper(data.message);
  } catch {
    return null;
  }
}
