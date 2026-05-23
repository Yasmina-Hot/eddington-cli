import { http } from "../lib/http.js";
import type { Paper, SearchOptions, Journal } from "../types/index.js";

const BASE = "https://api.openalex.org";
const MAILTO = "eddington-cli@example.com";

interface OAWork {
  id: string;
  doi?: string;
  title: string;
  authorships: Array<{ author: { display_name: string } }>;
  publication_year: number;
  abstract_inverted_index?: Record<string, number[]>;
  primary_location?: { source?: { display_name?: string } };
  cited_by_count: number;
  open_access?: { is_oa: boolean; oa_url?: string };
  keywords?: Array<{ display_name: string }>;
  best_oa_location?: { pdf_url?: string; landing_page_url?: string };
}

interface OASource {
  id: string;
  display_name: string;
  issn_l?: string;
  issn?: string[];
  publisher?: string;
  is_oa?: boolean;
  type?: string;
  h_index?: number;
  works_count?: number;
  cited_by_count?: number;
  homepage_url?: string;
  topics?: Array<{ display_name: string }>;
}

function reconstructAbstract(inv: Record<string, number[]>): string {
  const arr: string[] = [];
  for (const [word, indices] of Object.entries(inv)) {
    for (const i of indices) arr[i] = word;
  }
  return arr.filter(Boolean).join(" ");
}

function oaWorkToPaper(w: OAWork): Paper {
  const doi = w.doi?.replace("https://doi.org/", "");
  const oaUrl = w.open_access?.oa_url ?? w.best_oa_location?.pdf_url ?? w.best_oa_location?.landing_page_url;
  const url = oaUrl ?? (doi ? `https://doi.org/${doi}` : w.id);

  return {
    id: doi ? `doi:${doi}` : `openalex:${w.id.split("/").pop()}`,
    title: w.title ?? "Untitled",
    authors: (w.authorships ?? []).map(a => a.author.display_name),
    year: w.publication_year ?? 0,
    abstract: w.abstract_inverted_index ? reconstructAbstract(w.abstract_inverted_index) : undefined,
    url,
    source: "openalex",
    doi,
    journal: w.primary_location?.source?.display_name,
    citationCount: w.cited_by_count,
    keywords: w.keywords?.map(k => k.display_name),
  };
}

export async function searchOpenAlex(options: SearchOptions): Promise<Paper[]> {
  const params: Record<string, string | number> = {
    search: options.query,
    select: "id,doi,title,authorships,publication_year,abstract_inverted_index,primary_location,cited_by_count,open_access,best_oa_location,keywords",
    "per-page": options.limit,
    mailto: MAILTO,
  };
  const filters: string[] = [];
  if (options.year) filters.push(`publication_year:${options.year}`);
  if (filters.length > 0) params.filter = filters.join(",");

  const { data } = await http.get<{ results: OAWork[] }>(`${BASE}/works`, { params });
  return (data.results ?? []).map(oaWorkToPaper);
}

export async function getOpenAlexPaper(doi: string): Promise<Paper | null> {
  const clean = doi.replace(/^doi:/i, "").replace(/^https?:\/\/doi\.org\//i, "");
  try {
    const { data } = await http.get<OAWork>(`${BASE}/works/doi:${encodeURIComponent(clean)}`, {
      params: {
        select: "id,doi,title,authorships,publication_year,abstract_inverted_index,primary_location,cited_by_count,open_access,best_oa_location,keywords",
        mailto: MAILTO,
      },
    });
    return oaWorkToPaper(data);
  } catch {
    return null;
  }
}

export async function searchJournals(query: string, limit = 10): Promise<Journal[]> {
  const { data } = await http.get<{ results: OASource[] }>(`${BASE}/sources`, {
    params: {
      search: query,
      "per-page": limit,
      select: "id,display_name,issn_l,issn,publisher,is_oa,h_index,works_count,cited_by_count,homepage_url,topics",
      mailto: MAILTO,
    },
  });
  return (data.results ?? []).map(oaSourceToJournal);
}

export async function getJournalByISSN(issn: string): Promise<Journal | null> {
  try {
    const { data } = await http.get<OASource>(`${BASE}/sources/issn:${issn}`, {
      params: { mailto: MAILTO },
    });
    return oaSourceToJournal(data);
  } catch {
    return null;
  }
}

function oaSourceToJournal(s: OASource): Journal {
  return {
    id: s.id,
    issn: s.issn_l ?? s.issn?.[0],
    name: s.display_name,
    publisher: s.publisher,
    isOpenAccess: s.is_oa,
    hIndex: s.h_index,
    worksCount: s.works_count,
    citedByCount: s.cited_by_count,
    url: s.homepage_url,
    subjects: s.topics?.slice(0, 5).map(t => t.display_name),
  };
}
