export interface Paper {
  id: string;
  title: string;
  authors: string[];
  year: number;
  abstract?: string;
  url: string;
  source: "arxiv" | "pubmed" | "semantic-scholar" | "crossref" | "openalex";
  doi?: string;
  arxivId?: string;
  pmid?: string;
  journal?: string;
  volume?: string;
  issue?: string;
  pages?: string;
  keywords?: string[];
  citationCount?: number;
}

export interface SavedPaper extends Paper {
  savedAt: string;
  tags: string[];
  notes?: string;
}

export interface Note {
  id: number;
  title: string;
  content: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface Ref {
  id: number;
  paperId: string;
  paper: Paper;
  addedAt: string;
  citeKey?: string;
}

export interface PhysicalConstant {
  name: string;
  symbol: string;
  aliases: string[];
  value: number;
  unit: string;
  uncertainty?: string;
  description: string;
  category: string;
}

export interface Dataset {
  id: string;
  name: string;
  description: string;
  url: string;
  source: "kaggle" | "uci" | "zenodo" | "harvard-dataverse";
  size?: string;
  format?: string[];
  license?: string;
  downloadCount?: number;
  fileCount?: number;
}

export interface Journal {
  id?: string;
  issn?: string;
  name: string;
  publisher?: string;
  isOpenAccess?: boolean;
  hIndex?: number;
  worksCount?: number;
  citedByCount?: number;
  url?: string;
  subjects?: string[];
}

export interface SearchOptions {
  query: string;
  year?: number;
  author?: string;
  field?: string;
  limit: number;
  sources?: string[];
}

export type CitationFormat = "apa" | "mla" | "bibtex" | "chicago";

export type AIProvider =
  | "ollama"
  | "lm-studio"
  | "openrouter"
  | "openai"
  | "groq"
  | "qwen"
  | "anthropic"
  | "gemini"
  | "custom";

export interface Config {
  pubmedApiKey?: string;
  semanticScholarApiKey?: string;
  kaggleUsername?: string;
  kaggleKey?: string;
  defaultCitationFormat: CitationFormat;
  defaultResultLimit: number;
  cacheTtlMinutes: number;
  aiProvider?: AIProvider;
  aiApiKey?: string;
  aiModel?: string;
  aiBaseUrl?: string;
  aiCacheTtl: number;
}

export interface AIMessage {
  role: "user" | "assistant" | "system";
  content: string;
}

export interface AIResponse {
  content: string;
  model: string;
  provider: string;
}

export interface SourceResult {
  source: string;
  papers: Paper[];
  durationMs: number;
  error?: string;
}
