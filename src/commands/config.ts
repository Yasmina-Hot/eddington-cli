import type { Command } from "commander";
import Conf from "conf";
import type { Config } from "../types/index.js";
import { printSuccess, printError, printInfo } from "../lib/formatter.js";

export const conf = new Conf<Config>({
  projectName: "eddington-cli",
  defaults: {
    defaultCitationFormat: "bibtex",
    defaultResultLimit: 10,
    cacheTtlMinutes: 60,
    aiCacheTtl: 1440,
  },
});

const VALID_KEYS: Record<string, string> = {
  "pubmed-api-key": "pubmedApiKey",
  "semantic-scholar-api-key": "semanticScholarApiKey",
  "kaggle-username": "kaggleUsername",
  "kaggle-key": "kaggleKey",
  "default-citation-format": "defaultCitationFormat",
  "default-result-limit": "defaultResultLimit",
  "cache-ttl-minutes": "cacheTtlMinutes",
  "ai-provider": "aiProvider",
  "ai-api-key": "aiApiKey",
  "ai-model": "aiModel",
  "ai-base-url": "aiBaseUrl",
  "ai-cache-ttl": "aiCacheTtl",
};

const NUMBER_KEYS = new Set(["defaultResultLimit", "cacheTtlMinutes", "aiCacheTtl"]);

export function maskKey(val: string): string {
  if (val.length <= 4) return "****";
  return val.slice(0, 4) + "****";
}

const SENSITIVE = ["pubmedApiKey", "semanticScholarApiKey", "kaggleKey", "aiApiKey"];

export function registerConfig(program: Command): void {
  const cmd = program.command("config").description("Manage CLI configuration and API keys");

  cmd
    .command("set <key> <value>")
    .description("Set a configuration value")
    .action((key: string, value: string) => {
      const internalKey = VALID_KEYS[key.toLowerCase()];
      if (!internalKey) {
        printError(`Unknown key: ${key}`);
        printInfo(`Valid keys: ${Object.keys(VALID_KEYS).join(", ")}`);
        process.exit(1);
      }
      if (NUMBER_KEYS.has(internalKey)) {
        const n = parseInt(value, 10);
        if (isNaN(n)) { printError("Value must be a number"); process.exit(1); }
        conf.set(internalKey as keyof Config, n as never);
      } else if (internalKey === "defaultCitationFormat") {
        const valid = ["apa", "mla", "bibtex", "chicago"];
        if (!valid.includes(value)) {
          printError(`Invalid format. Use: ${valid.join(", ")}`);
          process.exit(1);
        }
        conf.set(internalKey as keyof Config, value as never);
      } else {
        conf.set(internalKey as keyof Config, value as never);
      }
      printSuccess(`Set ${key}`);
    });

  cmd
    .command("get <key>")
    .description("Get a configuration value")
    .action((key: string) => {
      const internalKey = VALID_KEYS[key.toLowerCase()];
      if (!internalKey) {
        printError(`Unknown key: ${key}`);
        process.exit(1);
      }
      const val = conf.get(internalKey as keyof Config);
      if (val === undefined) {
        printInfo(`${key} is not set`);
      } else {
        const display = SENSITIVE.includes(internalKey) ? maskKey(String(val)) : String(val);
        console.log(display);
      }
    });

  cmd
    .command("show")
    .description("Show all configuration values")
    .action(() => {
      const all = conf.store;
      console.log("\neddington-cli configuration:\n");
      for (const [k, v] of Object.entries(all)) {
        const displayKey = Object.entries(VALID_KEYS).find(([, ik]) => ik === k)?.[0] ?? k;
        const display = SENSITIVE.includes(k) && v ? maskKey(String(v)) : (v ?? chalk_dim_not_set());
        console.log(`  ${displayKey.padEnd(28)} ${display}`);
      }
      console.log();
    });

  cmd
    .command("reset")
    .description("Reset all configuration to defaults")
    .action(() => {
      conf.clear();
      printSuccess("Configuration reset to defaults");
    });
}

function chalk_dim_not_set(): string {
  return "(not set)";
}
