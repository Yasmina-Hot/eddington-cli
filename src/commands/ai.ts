import type { Command } from "commander";
import readline from "readline";
import ora from "ora";
import chalk from "chalk";
import {
  chatCompletion,
  withAICache,
  isAIConfigured,
  DEFAULT_MODELS,
  SYSTEM_PROMPT,
} from "../lib/ai.js";
import { resolvePaper } from "./paper.js";
import { listNotes } from "../lib/db.js";
import { conf } from "./config.js";
import { printSuccess, printError, printInfo, printDivider } from "../lib/formatter.js";
import type { AIProvider } from "../types/index.js";

const PROVIDERS: AIProvider[] = [
  "ollama",
  "lm-studio",
  "openrouter",
  "openai",
  "groq",
  "qwen",
  "anthropic",
  "gemini",
  "custom",
];

const PROVIDER_LABELS: Record<AIProvider, string> = {
  ollama: "Ollama (local)  — free, no key needed",
  "lm-studio": "LM Studio (local) — free, no key needed",
  openrouter: "OpenRouter — 300+ models, one key",
  openai: "OpenAI — GPT-4o, GPT-4o-mini",
  groq: "Groq — fast inference (Llama, Mixtral)",
  qwen: "Qwen / DashScope — Alibaba models",
  anthropic: "Anthropic — Claude models",
  gemini: "Google Gemini — Gemini 2.0 Flash",
  custom: "Custom / self-hosted (set ai-base-url)",
};

const LOCAL_PROVIDERS = new Set<AIProvider>(["ollama", "lm-studio"]);

function question(rl: readline.Interface, prompt: string): Promise<string> {
  return new Promise(resolve => rl.question(prompt, resolve));
}

async function askSecret(prompt: string): Promise<string> {
  return new Promise(resolve => {
    process.stdout.write(prompt);
    const stdin = process.stdin;
    const wasPaused = stdin.isPaused();
    if (wasPaused) stdin.resume();
    stdin.setRawMode(true);
    stdin.setEncoding("utf8");
    let buf = "";
    const handler = (ch: string) => {
      if (ch === "\r" || ch === "\n") {
        stdin.setRawMode(false);
        stdin.removeListener("data", handler);
        if (wasPaused) stdin.pause();
        process.stdout.write("\n");
        resolve(buf);
      } else if (ch === "") {
        process.stdout.write("\n");
        process.exit(0);
      } else if (ch === "") {
        if (buf.length > 0) { buf = buf.slice(0, -1); process.stdout.write("\b \b"); }
      } else {
        buf += ch;
        process.stdout.write("*");
      }
    };
    stdin.on("data", handler);
  });
}

export function registerAI(program: Command): void {
  const cmd = program
    .command("ai")
    .description("AI-powered research assistant (BYOK — bring your own key)");

  // ── setup ──────────────────────────────────────────────────────────────────
  cmd
    .command("setup")
    .description("Interactive wizard to configure your AI provider and model")
    .action(async () => {
      console.log();
      console.log(chalk.bold("eddington AI setup"));
      printDivider();
      console.log("Choose your AI provider:\n");
      PROVIDERS.forEach((p, i) => {
        console.log(`  ${chalk.cyan(String(i + 1).padStart(2))}. ${PROVIDER_LABELS[p]}`);
      });
      console.log();

      const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

      try {
        const choice = await question(rl, "Provider number: ");
        const idx = parseInt(choice.trim(), 10) - 1;
        if (isNaN(idx) || idx < 0 || idx >= PROVIDERS.length) {
          printError("Invalid choice");
          rl.close();
          process.exit(1);
        }
        const provider = PROVIDERS[idx];
        conf.set("aiProvider", provider);

        // Base URL override for custom / local
        if (provider === "custom") {
          const url = await question(rl, "Base URL (e.g. http://localhost:8080/v1): ");
          if (url.trim()) conf.set("aiBaseUrl", url.trim());
        } else if (provider === "lm-studio" || provider === "ollama") {
          const defaultPort = provider === "ollama" ? "11434" : "1234";
          const port = await question(rl, `Port [${defaultPort}]: `);
          const p = port.trim() || defaultPort;
          const host = provider === "ollama"
            ? `http://localhost:${p}/v1`
            : `http://localhost:${p}/v1`;
          conf.set("aiBaseUrl", host);
        }

        // API key (not needed for local)
        if (!LOCAL_PROVIDERS.has(provider)) {
          rl.close();
          const key = await askSecret("API key: ");
          if (!key.trim()) { printError("API key is required for this provider"); process.exit(1); }
          conf.set("aiApiKey", key.trim());
        }

        // Model
        const defaultModel = DEFAULT_MODELS[provider];
        const rl2 = readline.createInterface({ input: process.stdin, output: process.stdout });
        const modelInput = await question(rl2, `Model [${defaultModel}]: `);
        rl2.close();
        conf.set("aiModel", modelInput.trim() || defaultModel);

        // Test call
        const spinner = ora("Testing connection...").start();
        try {
          const result = await chatCompletion(
            [{ role: "user", content: 'Respond with exactly: "OK"' }],
            "You are a test. Reply only with OK.",
            conf.store,
          );
          spinner.stop();
          if (result.content.includes("OK")) {
            printSuccess(`Connected! Model: ${result.model}`);
          } else {
            printSuccess(`Connected (model: ${result.model})`);
          }
        } catch (err) {
          spinner.stop();
          printError(`Connection failed: ${err instanceof Error ? err.message : String(err)}`);
          printInfo("Your settings were saved. Fix the issue and try again.");
        }

        console.log();
        printSuccess(`AI provider set to: ${chalk.bold(provider)}`);
        printInfo(`Model: ${conf.get("aiModel")}`);
        printInfo('Try: eddington ai ask "what is quantum entanglement?"');
      } catch (err) {
        rl.close();
        printError(err instanceof Error ? err.message : String(err));
        process.exit(1);
      }
    });

  // ── ask ────────────────────────────────────────────────────────────────────
  cmd
    .command("ask <question>")
    .description("Ask a general research question")
    .option("--with-notes", "Include your saved notes as context")
    .option("--no-cache", "Bypass cached response")
    .action(async (question: string, opts: { withNotes?: boolean; cache: boolean }) => {
      if (!isAIConfigured(conf.store)) {
        printError("No AI provider configured. Run: eddington ai setup");
        process.exit(1);
      }

      const messages: import("../types/index.js").AIMessage[] = [];
      if (opts.withNotes) {
        const notes = listNotes();
        if (notes.length > 0) {
          const ctx = notes
            .slice(0, 10)
            .map(n => `[Note: ${n.title}]\n${n.content}`)
            .join("\n\n---\n\n");
          messages.push({
            role: "user" as const,
            content: `Here are my research notes for context:\n\n${ctx}`,
          });
          messages.push({ role: "assistant" as const, content: "Understood, I have your notes." });
        }
      }
      messages.push({ role: "user" as const, content: question });

      const spinner = ora("Thinking...").start();
      try {
        const cacheKey = `ai-ask:${Buffer.from(question).toString("base64").slice(0, 32)}`;
        const ttl = conf.get("aiCacheTtl") ?? 1440;

        let answer: string;
        if (opts.cache !== false) {
          answer = await withAICache(cacheKey, ttl, () =>
            chatCompletion(messages, SYSTEM_PROMPT, conf.store).then(r => r.content)
          );
        } else {
          const res = await chatCompletion(messages, SYSTEM_PROMPT, conf.store);
          answer = res.content;
        }

        spinner.stop();
        console.log();
        console.log(answer);
        console.log();
      } catch (err) {
        spinner.stop();
        printError(err instanceof Error ? err.message : String(err));
        process.exit(1);
      }
    });

  // ── summarize ──────────────────────────────────────────────────────────────
  cmd
    .command("summarize <id>")
    .description("Summarize a paper's abstract in 2-3 sentences")
    .option("--no-cache", "Bypass cached response")
    .action(async (id: string, opts: { cache: boolean }) => {
      if (!isAIConfigured(conf.store)) {
        printError("No AI provider configured. Run: eddington ai setup");
        process.exit(1);
      }

      const spinner = ora("Fetching paper...").start();
      const paper = await resolvePaper(id).catch(() => null);
      if (!paper) {
        spinner.stop();
        printError(`Could not find paper: ${id}`);
        process.exit(1);
      }
      if (!paper.abstract) {
        spinner.stop();
        printError("No abstract available for this paper.");
        process.exit(1);
      }

      spinner.text = "Summarizing...";
      try {
        const cacheKey = `ai-summary:${paper.id}`;
        const ttl = conf.get("aiCacheTtl") ?? 1440;

        const input = `Title: ${paper.title}\nAuthors: ${paper.authors.slice(0, 5).join(", ")}\n\n${paper.abstract}`;
        const prompt = "Summarize this research paper abstract in 2-3 concise sentences. Focus on what was done, what was found, and why it matters.";

        let summary: string;
        if (opts.cache !== false) {
          summary = await withAICache(cacheKey, ttl, () =>
            chatCompletion([{ role: "user", content: `${prompt}\n\n${input}` }], SYSTEM_PROMPT, conf.store).then(r => r.content)
          );
        } else {
          const res = await chatCompletion([{ role: "user", content: `${prompt}\n\n${input}` }], SYSTEM_PROMPT, conf.store);
          summary = res.content;
        }

        spinner.stop();
        console.log();
        console.log(chalk.bold.white(paper.title));
        console.log(chalk.dim(`${paper.authors.slice(0, 3).join(", ")}  ${paper.year}`));
        console.log();
        console.log(chalk.bold("AI Summary:"));
        console.log(summary);
        console.log();
      } catch (err) {
        spinner.stop();
        printError(err instanceof Error ? err.message : String(err));
        process.exit(1);
      }
    });

  // ── explain ────────────────────────────────────────────────────────────────
  cmd
    .command("explain <id>")
    .description("Explain a paper in plain English for a non-specialist")
    .option("--no-cache", "Bypass cached response")
    .action(async (id: string, opts: { cache: boolean }) => {
      if (!isAIConfigured(conf.store)) {
        printError("No AI provider configured. Run: eddington ai setup");
        process.exit(1);
      }

      const spinner = ora("Fetching paper...").start();
      const paper = await resolvePaper(id).catch(() => null);
      if (!paper) {
        spinner.stop();
        printError(`Could not find paper: ${id}`);
        process.exit(1);
      }
      if (!paper.abstract) {
        spinner.stop();
        printError("No abstract available for this paper.");
        process.exit(1);
      }

      spinner.text = "Explaining...";
      try {
        const cacheKey = `ai-explain:${paper.id}`;
        const ttl = conf.get("aiCacheTtl") ?? 1440;

        const input = `Title: ${paper.title}\n\n${paper.abstract}`;
        const prompt = "Explain this research paper to a curious non-specialist in 3-4 sentences. Use everyday language, avoid jargon, and make clear why this work is interesting or useful.";

        let explanation: string;
        if (opts.cache !== false) {
          explanation = await withAICache(cacheKey, ttl, () =>
            chatCompletion([{ role: "user", content: `${prompt}\n\n${input}` }], SYSTEM_PROMPT, conf.store).then(r => r.content)
          );
        } else {
          const res = await chatCompletion([{ role: "user", content: `${prompt}\n\n${input}` }], SYSTEM_PROMPT, conf.store);
          explanation = res.content;
        }

        spinner.stop();
        console.log();
        console.log(chalk.bold.white(paper.title));
        console.log(chalk.dim(`${paper.authors.slice(0, 3).join(", ")}  ${paper.year}`));
        console.log();
        console.log(chalk.bold("Plain-English Explanation:"));
        console.log(explanation);
        console.log();
      } catch (err) {
        spinner.stop();
        printError(err instanceof Error ? err.message : String(err));
        process.exit(1);
      }
    });

  // ── compare ────────────────────────────────────────────────────────────────
  cmd
    .command("compare <id1> <id2>")
    .description("Compare two papers: methods, findings, and relative impact")
    .option("--no-cache", "Bypass cached response")
    .action(async (id1: string, id2: string, opts: { cache: boolean }) => {
      if (!isAIConfigured(conf.store)) {
        printError("No AI provider configured. Run: eddington ai setup");
        process.exit(1);
      }

      const spinner = ora("Fetching papers...").start();
      const [p1, p2] = await Promise.all([resolvePaper(id1), resolvePaper(id2)]);

      if (!p1) { spinner.stop(); printError(`Could not find paper: ${id1}`); process.exit(1); }
      if (!p2) { spinner.stop(); printError(`Could not find paper: ${id2}`); process.exit(1); }

      spinner.text = "Comparing...";
      try {
        const cacheKey = `ai-compare:${[p1.id, p2.id].sort().join("-")}`;
        const ttl = conf.get("aiCacheTtl") ?? 1440;

        const p1Text = `Paper 1: ${p1.title} (${p1.year})\n${p1.abstract ?? "(no abstract)"}`;
        const p2Text = `Paper 2: ${p2.title} (${p2.year})\n${p2.abstract ?? "(no abstract)"}`;
        const prompt = "Compare these two research papers. Cover: (1) similarities in topic or method, (2) key differences in approach or findings, (3) which appears more impactful and why. Be concise — 4-6 sentences total.";

        let comparison: string;
        if (opts.cache !== false) {
          comparison = await withAICache(cacheKey, ttl, () =>
            chatCompletion(
              [{ role: "user", content: `${prompt}\n\n${p1Text}\n\n${p2Text}` }],
              SYSTEM_PROMPT,
              conf.store,
            ).then(r => r.content)
          );
        } else {
          const res = await chatCompletion(
            [{ role: "user", content: `${prompt}\n\n${p1Text}\n\n${p2Text}` }],
            SYSTEM_PROMPT,
            conf.store,
          );
          comparison = res.content;
        }

        spinner.stop();
        console.log();
        console.log(chalk.bold("[1] ") + chalk.white(p1.title) + chalk.dim(` ${p1.year}`));
        console.log(chalk.bold("[2] ") + chalk.white(p2.title) + chalk.dim(` ${p2.year}`));
        console.log();
        console.log(chalk.bold("Comparison:"));
        console.log(comparison);
        console.log();
      } catch (err) {
        spinner.stop();
        printError(err instanceof Error ? err.message : String(err));
        process.exit(1);
      }
    });
}
