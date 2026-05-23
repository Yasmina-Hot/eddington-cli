import type { Command } from "commander";
import ora from "ora";
import { http } from "../lib/http.js";
import { printDatasetsTable, printError, printInfo } from "../lib/formatter.js";
import type { Dataset } from "../types/index.js";
import { conf } from "./config.js";
import chalk from "chalk";

async function searchZenodo(query: string, limit: number): Promise<Dataset[]> {
  const { data } = await http.get<{
    hits: { hits: Array<{ id: number; doi?: string; metadata: { title: string; description?: string; access_right?: string }; links: { html: string }; stats?: { downloads?: number } }> }
  }>("https://zenodo.org/api/records", {
    params: { q: query, type: "dataset", size: limit, sort: "bestmatch" },
  });
  return (data.hits.hits ?? []).map(r => ({
    id: `zenodo:${r.id}`,
    name: r.metadata.title ?? "Untitled",
    description: r.metadata.description?.replace(/<[^>]*>/g, "").slice(0, 200) ?? "",
    url: r.links.html,
    source: "zenodo" as const,
    license: r.metadata.access_right,
    downloadCount: r.stats?.downloads,
  }));
}

async function searchHarvardDataverse(query: string, limit: number): Promise<Dataset[]> {
  const { data } = await http.get<{
    data: { items: Array<{ name: string; description?: string; url?: string; global_id?: string; file_count?: number }> }
  }>("https://dataverse.harvard.edu/api/search", {
    params: { q: query, type: "dataset", per_page: limit, sort: "score", order: "desc" },
  });
  return (data.data.items ?? []).map(r => ({
    id: `harvard:${r.global_id ?? r.name}`,
    name: r.name,
    description: r.description?.slice(0, 200) ?? "",
    url: r.url ?? `https://dataverse.harvard.edu/dataset.xhtml?persistentId=${r.global_id}`,
    source: "harvard-dataverse" as const,
    fileCount: r.file_count,
  }));
}

async function searchKaggle(query: string, limit: number): Promise<Dataset[]> {
  const username = conf.get("kaggleUsername");
  const key = conf.get("kaggleKey");
  if (!username || !key) return [];

  const { data } = await http.get<Array<{ ref: string; title: string; subtitle?: string; url: string; totalBytes?: number; licenseName?: string; downloadCount?: number }>>(
    "https://www.kaggle.com/api/v1/datasets/list",
    {
      params: { search: query, pageSize: limit },
      auth: { username, password: key },
    }
  );
  return (data ?? []).map(r => ({
    id: `kaggle:${r.ref}`,
    name: r.title,
    description: r.subtitle ?? "",
    url: r.url ?? `https://www.kaggle.com/datasets/${r.ref}`,
    source: "kaggle" as const,
    size: r.totalBytes ? formatBytes(r.totalBytes) : undefined,
    license: r.licenseName,
    downloadCount: r.downloadCount,
  }));
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
}

export function registerDataset(program: Command): void {
  const cmd = program.command("dataset").description("Discover datasets from Zenodo, Kaggle, and Harvard Dataverse");

  cmd
    .command("search <query>")
    .description("Search for datasets")
    .option("-n, --limit <n>", "Number of results per source", "5")
    .option("-s, --source <src>", "Source: zenodo, kaggle, harvard (default: zenodo,harvard)")
    .option("--json", "Output as JSON")
    .action(async (query: string, opts: { limit: string; source?: string; json?: boolean }) => {
      const limit = Math.max(1, parseInt(opts.limit, 10) || 5);
      const sources = opts.source ? opts.source.split(",").map(s => s.trim()) : ["zenodo", "harvard"];

      const spinner = ora(`Searching datasets for "${query}"...`).start();
      const all: Dataset[] = [];
      const errors: string[] = [];

      for (const src of sources) {
        try {
          switch (src) {
            case "zenodo": all.push(...await searchZenodo(query, limit)); break;
            case "harvard": all.push(...await searchHarvardDataverse(query, limit)); break;
            case "kaggle": {
              const k = await searchKaggle(query, limit);
              if (k.length === 0 && !conf.get("kaggleUsername")) {
                errors.push("Kaggle: set kaggle-username and kaggle-key in config to enable");
              }
              all.push(...k);
              break;
            }
          }
        } catch (err) {
          errors.push(`${src}: ${err instanceof Error ? err.message : String(err)}`);
        }
      }

      spinner.stop();
      errors.forEach(e => printInfo(e));

      if (opts.json) {
        console.log(JSON.stringify(all, null, 2));
        return;
      }

      printDatasetsTable(all);
    });

  cmd
    .command("info <id>")
    .description("Show details for a dataset (use the ID from search results)")
    .action(async (id: string) => {
      // Resolve full Zenodo record
      if (id.startsWith("zenodo:")) {
        const zenodoId = id.replace("zenodo:", "");
        const spinner = ora("Fetching dataset info...").start();
        try {
          const { data } = await http.get<{
            id: number;
            doi?: string;
            metadata: { title: string; description?: string; access_right?: string; creators?: Array<{ name: string }> };
            links: { html: string };
            stats?: { downloads?: number; views?: number };
          }>(`https://zenodo.org/api/records/${zenodoId}`);
          spinner.stop();
          console.log();
          console.log(chalk.bold.white(data.metadata.title));
          if (data.metadata.creators) {
            console.log(chalk.cyan("Authors: ") + data.metadata.creators.slice(0, 5).map(c => c.name).join(", "));
          }
          if (data.doi) console.log(chalk.cyan("DOI:     ") + data.doi);
          if (data.metadata.access_right) console.log(chalk.cyan("Access:  ") + data.metadata.access_right);
          if (data.stats?.downloads) console.log(chalk.cyan("Downloads: ") + data.stats.downloads.toLocaleString());
          if (data.metadata.description) {
            console.log();
            console.log(data.metadata.description.replace(/<[^>]*>/g, "").slice(0, 500));
          }
          console.log(chalk.cyan("\nURL: ") + chalk.underline(data.links.html));
          console.log();
        } catch (err) {
          spinner.stop();
          printError(err instanceof Error ? err.message : String(err));
          process.exit(1);
        }
      } else {
        printInfo(`Detailed info not yet supported for source type in ID: ${id}`);
        printInfo("Try visiting the URL from the search results.");
      }
    });
}
