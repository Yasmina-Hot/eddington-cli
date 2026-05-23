import type { Command } from "commander";
import { create, all, format as mathFormat } from "mathjs";
import { lookupConstant, CONSTANTS, CATEGORIES } from "../lib/constants.js";
import { printError, printInfo, printDivider } from "../lib/formatter.js";
import chalk from "chalk";
import Table from "cli-table3";

// Build a mathjs scope pre-loaded with all physical constants by symbol and common aliases
const math = create(all);

// Register astronomical / custom units
try {
  math.createUnit("AU",  { definition: "1.495978707e11 m", aliases: ["au"] });
  math.createUnit("ly",  { definition: "9.4607304725808e15 m" });
  math.createUnit("pc",  { definition: "3.085677581491367e16 m", aliases: ["parsec"] });
  math.createUnit("Msun", { definition: "1.989e30 kg" });
  math.createUnit("Rsun", { definition: "6.957e8 m" });
  math.createUnit("eV",   { definition: "1.602176634e-19 J" });
  math.createUnit("Da",   { definition: "1.66053906660e-27 kg", aliases: ["dalton"] });
} catch {
  // units may already exist
}

const CONST_SCOPE: Record<string, number> = {};
for (const c of CONSTANTS) {
  // Symbol (strip special chars for mathjs compatibility)
  const sym = c.symbol.replace(/[☉∞ℏ₀⁰¹²³⁴⁵⁶⁷⁸⁹α σ ε μ]/g, "").trim();
  if (sym && /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(sym)) {
    CONST_SCOPE[sym] = c.value;
  }
  // ASCII aliases
  for (const alias of c.aliases) {
    const key = alias.replace(/[\s\-]/g, "_");
    if (/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(key)) {
      CONST_SCOPE[key] = c.value;
    }
  }
}

export function registerCalc(program: Command): void {
  const cmd = program
    .command("calc")
    .description("Scientific calculator: expressions, constants, unit conversions, statistics");

  cmd
    .command("expr <expression>")
    .description("Evaluate a math expression (supports scientific notation, units, and physical constants like G, c, N_A)")
    .action((expression: string) => {
      try {
        const result = math.evaluate(expression, CONST_SCOPE);
        const formatted = mathFormat(result, { notation: "auto", precision: 14 });
        console.log(chalk.bold.green("= ") + chalk.white(formatted));
      } catch (err) {
        printError(`Invalid expression: ${err instanceof Error ? err.message : String(err)}`);
        process.exit(1);
      }
    });

  cmd
    .command("const [name]")
    .description("Look up physical and scientific constants. No argument lists all.")
    .option("-c, --category <cat>", "Filter by category (Physics, Chemistry, Astronomy)")
    .action((name: string | undefined, opts: { category?: string }) => {
      if (opts.category) {
        const results = CONSTANTS.filter(c => c.category.toLowerCase() === opts.category!.toLowerCase());
        printConstantsTable(results);
        return;
      }
      if (!name) {
        console.log(chalk.bold("\nAvailable categories: ") + CATEGORIES.join(", "));
        console.log(chalk.dim("Tip: use --category or provide a name to search\n"));
        printConstantsTable(CONSTANTS);
        return;
      }
      const results = lookupConstant(name);
      if (results.length === 0) {
        printError(`No constant matching "${name}"`);
        printInfo("Try: eddington calc const --category Physics");
        process.exit(1);
      }
      if (results.length === 1) {
        printConstantDetail(results[0]);
      } else {
        printConstantsTable(results);
      }
    });

  cmd
    .command("units <conversion>")
    .description('Convert units, e.g. "5 kg to lbs", "1 AU to km", "300 K to degC"')
    .action((conversion: string) => {
      const expr = conversion.replace(/\bto\b/gi, "in");
      try {
        const result = math.evaluate(expr);
        const formatted = mathFormat(result, { notation: "auto", precision: 10 });
        console.log(chalk.bold.green("= ") + chalk.white(formatted));
      } catch (err) {
        printError(`Cannot convert: ${err instanceof Error ? err.message : String(err)}`);
        printInfo('Example: eddington calc units "5 kg to lbs"');
        process.exit(1);
      }
    });

  cmd
    .command("stats <numbers...>")
    .description("Compute statistics for a list of numbers")
    .action((nums: string[]) => {
      const values = nums.map(n => parseFloat(n)).filter(n => !isNaN(n));
      if (values.length < 2) {
        printError("Provide at least 2 numbers");
        process.exit(1);
      }
      const sorted = [...values].sort((a, b) => a - b);
      const n = values.length;
      const sum = values.reduce((a, b) => a + b, 0);
      const mean = sum / n;
      const variance = values.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1);
      const std = Math.sqrt(variance);
      const median = n % 2 === 0
        ? (sorted[n / 2 - 1] + sorted[n / 2]) / 2
        : sorted[Math.floor(n / 2)];
      const min = sorted[0];
      const max = sorted[n - 1];
      const range = max - min;

      const fmt = (v: number) => mathFormat(v, { notation: "auto", precision: 8 });

      console.log();
      console.log(chalk.bold("Statistical Summary"));
      printDivider();
      console.log(`  ${chalk.cyan("Count:     ")} ${n}`);
      console.log(`  ${chalk.cyan("Sum:       ")} ${fmt(sum)}`);
      console.log(`  ${chalk.cyan("Mean:      ")} ${fmt(mean)}`);
      console.log(`  ${chalk.cyan("Median:    ")} ${fmt(median)}`);
      console.log(`  ${chalk.cyan("Std Dev:   ")} ${fmt(std)}`);
      console.log(`  ${chalk.cyan("Variance:  ")} ${fmt(variance)}`);
      console.log(`  ${chalk.cyan("Min:       ")} ${fmt(min)}`);
      console.log(`  ${chalk.cyan("Max:       ")} ${fmt(max)}`);
      console.log(`  ${chalk.cyan("Range:     ")} ${fmt(range)}`);
      console.log();
    });
}

import type { PhysicalConstant } from "../types/index.js";

function printConstantsTable(constants: PhysicalConstant[]): void {
  const table = new Table({
    head: [chalk.cyan("Symbol"), chalk.cyan("Name"), chalk.cyan("Value"), chalk.cyan("Unit"), chalk.cyan("Category")],
    colWidths: [8, 28, 22, 18, 12],
    style: { head: [], border: ["grey"] },
  });
  constants.forEach(c => {
    table.push([
      chalk.yellow(c.symbol),
      c.name,
      c.value.toExponential(4),
      c.unit,
      chalk.dim(c.category),
    ]);
  });
  console.log(table.toString());
}

function printConstantDetail(c: PhysicalConstant): void {
  console.log();
  console.log(chalk.bold.white(c.name) + chalk.dim(` (${c.symbol})`));
  printDivider();
  console.log(chalk.cyan("Value:       ") + chalk.bold(c.value.toExponential(6)) + " " + c.unit);
  if (c.uncertainty) console.log(chalk.cyan("Uncertainty: ") + c.uncertainty);
  console.log(chalk.cyan("Category:    ") + c.category);
  console.log(chalk.cyan("Description: ") + c.description);
  console.log();
}
