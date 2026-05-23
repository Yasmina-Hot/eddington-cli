import { http } from "./http.js";
import { getCached, setCached } from "./db.js";
import type { AIMessage, AIResponse, AIProvider, Config } from "../types/index.js";

const PROVIDER_URLS: Record<AIProvider, string> = {
  ollama: "http://localhost:11434/v1",
  "lm-studio": "http://localhost:1234/v1",
  openrouter: "https://openrouter.ai/api/v1",
  openai: "https://api.openai.com/v1",
  groq: "https://api.groq.com/openai/v1",
  qwen: "https://dashscope.aliyuncs.com/compatible-mode/v1",
  anthropic: "https://api.anthropic.com/v1",
  gemini: "https://generativelanguage.googleapis.com/v1beta/openai",
  custom: "",
};

export const DEFAULT_MODELS: Record<AIProvider, string> = {
  ollama: "llama3.2",
  "lm-studio": "local-model",
  openrouter: "openai/gpt-4o-mini",
  openai: "gpt-4o-mini",
  groq: "llama-3.3-70b-versatile",
  qwen: "qwen-plus",
  anthropic: "claude-haiku-4-5-20251001",
  gemini: "gemini-2.0-flash",
  custom: "default",
};

export const SYSTEM_PROMPT =
  "You are a scientific research assistant embedded in a CLI tool called eddington. " +
  "Be concise, precise, and use plain language. When summarizing papers, focus on: " +
  "what was done, what was found, and why it matters. " +
  "Respond in plain text only — no markdown headers, no bullet points unless explicitly asked.";

export function isAIConfigured(config: Config): boolean {
  return !!config.aiProvider;
}

function getBaseUrl(provider: AIProvider, customUrl?: string): string {
  if (provider === "custom") {
    if (!customUrl) throw new Error("ai-base-url must be set when using provider 'custom'");
    return customUrl;
  }
  return PROVIDER_URLS[provider];
}

async function openaiCompatChat(
  messages: AIMessage[],
  systemPrompt: string,
  baseUrl: string,
  model: string,
  apiKey?: string,
  provider?: AIProvider,
): Promise<AIResponse> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (apiKey) headers["Authorization"] = `Bearer ${apiKey}`;
  if (provider === "openrouter") {
    headers["HTTP-Referer"] = "https://github.com/yasmina-hot/eddington-cli";
    headers["X-Title"] = "eddington-cli";
  }

  const body = {
    model,
    messages: [{ role: "system", content: systemPrompt }, ...messages],
    max_tokens: 1024,
    temperature: 0.3,
  };

  const { data } = await http.post<{
    choices: Array<{ message: { content: string } }>;
    model: string;
  }>(`${baseUrl}/chat/completions`, body, { headers, timeout: 60_000 });

  return {
    content: data.choices[0]?.message?.content ?? "",
    model: data.model ?? model,
    provider: provider ?? "custom",
  };
}

async function anthropicChat(
  messages: AIMessage[],
  systemPrompt: string,
  model: string,
  apiKey: string,
): Promise<AIResponse> {
  const { data } = await http.post<{
    content: Array<{ text: string }>;
    model: string;
  }>(
    "https://api.anthropic.com/v1/messages",
    {
      model,
      max_tokens: 1024,
      system: systemPrompt,
      messages: messages.map(m => ({ role: m.role === "system" ? "user" : m.role, content: m.content })),
    },
    {
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      timeout: 60_000,
    },
  );

  return {
    content: data.content[0]?.text ?? "",
    model: data.model ?? model,
    provider: "anthropic",
  };
}

export async function chatCompletion(
  messages: AIMessage[],
  systemPrompt: string,
  config: Config,
): Promise<AIResponse> {
  const provider = config.aiProvider;
  if (!provider) throw new Error("No AI provider configured. Run: eddington ai setup");

  const model = config.aiModel ?? DEFAULT_MODELS[provider];
  const apiKey = config.aiApiKey;

  if (provider === "anthropic") {
    if (!apiKey) throw new Error("ai-api-key is required for Anthropic");
    return anthropicChat(messages, systemPrompt, model, apiKey);
  }

  const baseUrl = getBaseUrl(provider, config.aiBaseUrl);
  return openaiCompatChat(messages, systemPrompt, baseUrl, model, apiKey, provider);
}

export async function withAICache(
  key: string,
  ttlMinutes: number,
  fn: () => Promise<string>,
): Promise<string> {
  const cached = getCached<string>(key);
  if (cached !== null) return cached;
  const result = await fn();
  setCached(key, result, ttlMinutes);
  return result;
}
