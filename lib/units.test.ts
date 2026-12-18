import { describe, expect, it } from "vitest";
import { REFERENCE_ITEMS } from "./reference/nvda-fy2015";
import { formatConversion, parsePrinted, thousandsToMillions } from "./units";

describe("parsePrinted", () => {
  it("reads parentheses as negative and strips separators", () => {
    expect(parsePrinted("(16,549)")).toBe(-16549);
    expect(parsePrinted("241,311")).toBe(241311);
    expect(parsePrinted("$ 76,741")).toBe(76741);
  });
  it("treats a dash as no value", () => {
    expect(parsePrinted("—")).toBeNull();
  });
  it("rejects text", () => {
    expect(() => parsePrinted("n/a")).toThrow();
  });
});

describe("NVIDIA FY2015 table items", () => {
  const tables = REFERENCE_ITEMS.filter((i) => i.source.kind === "table-row");

  it("covers the three table-sourced items", () => {
    expect(tables.map((i) => i.id).sort()).toEqual(["acq-costs", "gain-sale", "leases"]);
  });

  it("converts each printed figure to the reference amount in M$", () => {
    for (const item of tables) {
      if (item.source.kind !== "table-row") continue;
      const m = thousandsToMillions(item.source.raw)!;
      expect(Math.abs(m)).toBeCloseTo(item.amount, 1);
    }
  });

  it("formats the conversion explicitly", () => {
    expect(formatConversion("(16,549)")).toBe("16,549 thousand $ → 16.5 M$");
    expect(formatConversion("(37,355)")).toBe("37,355 thousand $ → 37.4 M$");
    expect(formatConversion("241,311")).toBe("241,311 thousand $ → 241.3 M$");
  });

  it("lease rows add up to the printed total", () => {
    const lease = REFERENCE_ITEMS.find((i) => i.id === "leases")!.source;
    if (lease.kind !== "table-row") throw new Error("expected a table");
    const years = lease.rows.filter((r) => !r.highlight).map((r) => parsePrinted(r.values[0])!);
    expect(years.reduce((a, b) => a + b, 0)).toBe(parsePrinted(lease.raw));
  });
});

describe("sentence sources", () => {
  it("highlights only text that is in the quote", () => {
    for (const item of REFERENCE_ITEMS) {
      for (const src of [item.source, item.supporting]) {
        if (src?.kind !== "sentence") continue;
        for (const h of src.highlights) expect(src.text).toContain(h);
      }
    }
  });
});
