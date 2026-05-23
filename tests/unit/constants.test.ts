import { describe, it, expect } from "vitest";
import { lookupConstant, CONSTANTS, CATEGORIES } from "../../src/lib/constants.js";

describe("lookupConstant", () => {
  it("finds constant by symbol", () => {
    const results = lookupConstant("c");
    expect(results.length).toBeGreaterThan(0);
    const speedOfLight = results.find(r => r.symbol === "c");
    expect(speedOfLight).toBeDefined();
    expect(speedOfLight!.value).toBe(299792458);
  });

  it("finds constant by name substring", () => {
    const results = lookupConstant("planck");
    expect(results.length).toBeGreaterThanOrEqual(1);
    expect(results.some(r => r.name.toLowerCase().includes("planck"))).toBe(true);
  });

  it("finds constant by alias", () => {
    const results = lookupConstant("avogadro");
    expect(results.length).toBeGreaterThan(0);
    expect(results[0].symbol).toBe("N_A");
  });

  it("returns empty array for unknown constant", () => {
    expect(lookupConstant("xyzzy_nonexistent")).toHaveLength(0);
  });
});

describe("CONSTANTS", () => {
  it("has entries for all major categories", () => {
    expect(CATEGORIES).toContain("Physics");
    expect(CATEGORIES).toContain("Chemistry");
    expect(CATEGORIES).toContain("Astronomy");
  });

  it("all constants have required fields", () => {
    for (const c of CONSTANTS) {
      expect(c.name).toBeTruthy();
      expect(c.symbol).toBeTruthy();
      expect(typeof c.value).toBe("number");
      expect(c.unit).toBeTruthy();
      expect(Array.isArray(c.aliases)).toBe(true);
    }
  });
});
