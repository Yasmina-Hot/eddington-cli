import { describe, it, expect } from "vitest";
import { formatBibTeX, formatAPA, formatMLA, formatChicago, generateCiteKey } from "../../src/lib/citations.js";
import type { Paper } from "../../src/types/index.js";

const paper: Paper = {
  id: "doi:10.1038/nature12345",
  title: "Observation of Gravitational Waves from a Binary Black Hole Merger",
  authors: ["B. P. Abbott", "R. Abbott", "T. D. Abbott"],
  year: 2016,
  abstract: "We report the observation of gravitational waves.",
  url: "https://doi.org/10.1038/nature12345",
  source: "crossref",
  doi: "10.1038/nature12345",
  journal: "Physical Review Letters",
  volume: "116",
  issue: "6",
  pages: "061102",
};

describe("generateCiteKey", () => {
  it("generates key from last name, year, first word", () => {
    const key = generateCiteKey(paper);
    expect(key).toMatch(/abbott2016/);
  });
});

describe("formatBibTeX", () => {
  it("produces @article for journal papers", () => {
    const result = formatBibTeX(paper);
    expect(result).toContain("@article{");
    expect(result).toContain("journal = {Physical Review Letters}");
    expect(result).toContain("volume = {116}");
    expect(result).toContain("doi = {10.1038/nature12345}");
  });

  it("respects custom cite key", () => {
    const result = formatBibTeX(paper, "ligo2016");
    expect(result).toContain("@article{ligo2016,");
  });
});

describe("formatAPA", () => {
  it("includes authors, year, title, journal", () => {
    const result = formatAPA(paper);
    expect(result).toContain("2016");
    expect(result).toContain("Observation of Gravitational Waves");
    expect(result).toContain("Physical Review Letters");
  });
});

describe("formatMLA", () => {
  it("includes title in quotes", () => {
    const result = formatMLA(paper);
    expect(result).toContain('"Observation of Gravitational Waves');
  });
});

describe("formatChicago", () => {
  it("includes author list and doi url", () => {
    const result = formatChicago(paper);
    expect(result).toContain("Abbott");
    expect(result).toContain("https://doi.org/");
  });
});
