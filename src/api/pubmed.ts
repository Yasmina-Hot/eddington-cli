import { parseStringPromise } from "xml2js";
import { http } from "../lib/http.js";
import { setTimeout as wait } from "timers/promises";
import type { Paper, SearchOptions } from "../types/index.js";

const BASE = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils";
let lastRequestTime = 0;

async function throttle(apiKey?: string): Promise<void> {
  // Without key: 3 req/sec; with key: 10 req/sec
  const minInterval = apiKey ? 100 : 340;
  const elapsed = Date.now() - lastRequestTime;
  if (elapsed < minInterval) await wait(minInterval - elapsed);
  lastRequestTime = Date.now();
}

async function esearch(query: string, limit: number, year?: number, apiKey?: string): Promise<string[]> {
  await throttle(apiKey);
  let term = query;
  if (year) term += ` AND ${year}[pdat]`;

  const params: Record<string, string | number> = {
    db: "pubmed",
    term,
    retmax: limit,
    retmode: "json",
  };
  if (apiKey) params.api_key = apiKey;

  const { data } = await http.get<{ esearchresult: { idlist: string[] } }>(
    `${BASE}/esearch.fcgi`,
    { params }
  );
  return data.esearchresult.idlist ?? [];
}

interface ArticleXml {
  MedlineCitation?: {
    PMID?: Array<{ _: string } | string>;
    Article?: {
      ArticleTitle?: string | string[] | { _: string };
      AuthorList?: { Author?: AuthorXml[] };
      Abstract?: { AbstractText?: string | string[] | Array<{ _: string }> };
      Journal?: {
        Title?: string | string[];
        JournalIssue?: {
          Volume?: string | string[];
          Issue?: string | string[];
          PubDate?: { Year?: string | string[] };
        };
      };
    };
  };
  PubmedData?: {
    ArticleIdList?: {
      ArticleId?: Array<{ _: string; $: { IdType: string } }>;
    };
  };
}

interface AuthorXml {
  LastName?: string | string[];
  ForeName?: string | string[];
  Initials?: string | string[];
  CollectiveName?: string | string[];
}

function getText(val: unknown): string {
  if (!val) return "";
  if (typeof val === "string") return val;
  if (Array.isArray(val)) return getText(val[0]);
  if (typeof val === "object" && "_" in (val as object)) return (val as { _: string })._;
  return String(val);
}

function parseArticle(article: ArticleXml): Paper | null {
  const med = article.MedlineCitation;
  if (!med) return null;
  const art = med.Article;
  if (!art) return null;

  const pmid = getText(med.PMID);
  const title = getText(art.ArticleTitle) || "Untitled";
  const journal = getText(art.Journal?.Title);

  const authors: string[] = (art.AuthorList?.Author ?? []).map(a => {
    if (a.CollectiveName) return getText(a.CollectiveName);
    const last = getText(a.LastName);
    const fore = getText(a.ForeName) || getText(a.Initials);
    return fore ? `${fore} ${last}` : last;
  }).filter(Boolean);

  const year = parseInt(getText(art.Journal?.JournalIssue?.PubDate?.Year) || "0", 10);

  let abstract = "";
  const abstractField = art.Abstract?.AbstractText;
  if (Array.isArray(abstractField)) {
    abstract = abstractField.map(t => getText(t)).join(" ");
  } else {
    abstract = getText(abstractField);
  }

  const ids = article.PubmedData?.ArticleIdList?.ArticleId ?? [];
  const doi = ids.find(i => i.$?.IdType === "doi")?._?.trim();

  return {
    id: `pmid:${pmid}`,
    title,
    authors,
    year,
    abstract,
    url: `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`,
    source: "pubmed",
    pmid,
    doi,
    journal,
    volume: getText(art.Journal?.JournalIssue?.Volume) || undefined,
    issue: getText(art.Journal?.JournalIssue?.Issue) || undefined,
  };
}

export async function searchPubMed(options: SearchOptions, apiKey?: string): Promise<Paper[]> {
  let query = options.query;
  if (options.author) query += ` AND ${options.author}[au]`;

  const pmids = await esearch(query, options.limit, options.year, apiKey);
  if (pmids.length === 0) return [];

  await throttle(apiKey);

  const params: Record<string, string | number> = {
    db: "pubmed",
    id: pmids.join(","),
    retmode: "xml",
  };
  if (apiKey) params.api_key = apiKey;

  const { data } = await http.get<string>(`${BASE}/efetch.fcgi`, { params, responseType: "text" });
  const parsed = await parseStringPromise(data, { explicitArray: true });
  const articles: ArticleXml[] = parsed?.PubmedArticleSet?.PubmedArticle ?? [];
  return articles.map(parseArticle).filter((p): p is Paper => p !== null);
}

export async function getPubMedPaper(pmid: string, apiKey?: string): Promise<Paper | null> {
  await throttle(apiKey);
  const params: Record<string, string | number> = {
    db: "pubmed",
    id: pmid,
    retmode: "xml",
  };
  if (apiKey) params.api_key = apiKey;

  try {
    const { data } = await http.get<string>(`${BASE}/efetch.fcgi`, { params, responseType: "text" });
    const parsed = await parseStringPromise(data, { explicitArray: true });
    const articles: ArticleXml[] = parsed?.PubmedArticleSet?.PubmedArticle ?? [];
    return articles.length > 0 ? (parseArticle(articles[0]) ?? null) : null;
  } catch {
    return null;
  }
}
