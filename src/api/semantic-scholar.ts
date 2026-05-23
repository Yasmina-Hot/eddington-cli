import { http } from "../lib/http.js";
import type { Paper, SearchOptions } from "../types/index.js";

const BASE = "https://api.semanticscholar.org/graph/v1";
const FIELDS = "title,authors,year,abstract,externalIds,citationCount,journal,url,openAccessPdf";

interface SSAuthor {
  authorId: string;
  name: string;
}

interface SSJournal {
  name: string;
  volume?: string;
  pages?: string;
}

interface SSPaper {
  paperId: string;
  title: string;
  authors: SSAuthor[];
  year: number;
  abstract?: string;
  externalIds?: { DOI?: string; ArXiv?: string; PubMed?: string };
  citationCount?: number;
  journal?: SSJournal;
  url?: string;
  openAccessPdf?: { url: string };
}

function ssPaperToModel(p: SSPaper): Paper {
  return {
    id: p.externalIds?.DOI
      ? `doi:${p.externalIds.DOI}`
      : p.externalIds?.ArXiv
        ? `arxiv:${p.externalIds.ArXiv}`
        : `ss:${p.paperId}`,
    title: p.title ?? "Untitled",
    authors: (p.authors ?? []).map(a => a.name),
    year: p.year ?? 0,
    abstract: p.abstract,
    url: p.openAccessPdf?.url ?? p.url ?? `https://www.semanticscholar.org/paper/${p.paperId}`,
    source: "semantic-scholar",
    doi: p.externalIds?.DOI,
    arxivId: p.externalIds?.ArXiv,
    pmid: p.externalIds?.PubMed,
    journal: p.journal?.name,
    pages: p.journal?.pages,
    citationCount: p.citationCount,
  };
}

export async function searchSemanticScholar(options: SearchOptions, apiKey?: string): Promise<Paper[]> {
  const params: Record<string, string | number> = {
    query: options.query,
    fields: FIELDS,
    limit: options.limit,
  };
  if (options.year) params["year"] = options.year;

  const headers: Record<string, string> = {};
  if (apiKey) headers["x-api-key"] = apiKey;

  const { data } = await http.get<{ data: SSPaper[] }>(`${BASE}/paper/search`, { params, headers });
  return (data.data ?? []).map(ssPaperToModel);
}

export async function getSemanticScholarPaper(id: string, apiKey?: string): Promise<Paper | null> {
  const headers: Record<string, string> = {};
  if (apiKey) headers["x-api-key"] = apiKey;

  // Detect ID format
  let endpoint: string;
  if (/^doi:/i.test(id)) {
    endpoint = `${BASE}/paper/DOI:${id.replace(/^doi:/i, "")}`;
  } else if (/^arxiv:/i.test(id) || /^\d{4}\.\d{4,5}/.test(id)) {
    const arxivId = id.replace(/^arxiv:/i, "");
    endpoint = `${BASE}/paper/ARXIV:${arxivId}`;
  } else if (/^\d{7,8}$/.test(id)) {
    endpoint = `${BASE}/paper/PMID:${id}`;
  } else {
    endpoint = `${BASE}/paper/${id}`;
  }

  try {
    const { data } = await http.get<SSPaper>(endpoint, {
      params: { fields: FIELDS },
      headers,
    });
    return ssPaperToModel(data);
  } catch {
    return null;
  }
}
