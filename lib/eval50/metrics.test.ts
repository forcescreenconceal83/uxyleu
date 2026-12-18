// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it } from "vitest";
import nvda from "../../data/demo-runs/nvda-fy2015.json";
import type { ExtractedItem } from "../ai/verify";
import type { Classification } from "../classify/verify";
import { settledRowsFrom } from "../finance/adjustments";
import type { ContentBlock } from "../filing/pages";
import type { RunFile } from "../runFile";
import {
  amountMatchesQuote,
  costOf,
  csvCell,
  figuresIn,
  looseMatch,
  median,
  parseCsv,
  priceFrom,
  quoteVerbatim,
  seededSample,
  stability,
  strictMatch,
  toCsv,
} from "./metrics";
import { scenarioRows, valueFromExtraction } from "./scenarios";

const run = (nvda as unknown as RunFile).run;
const items = run.items as ExtractedItem[];
const byAmount = (m: number) => items.find((i) => i.amountM !== null && Math.abs(i.amountM - m) < 0.01)!;

describe("seeded sampling", () => {
  it("is reproducible and draws without replacement", () => {
    const xs = Array.from({ length: 48 }, (_, i) => i);
    const a = seededSample(xs, 10, 50);
    expect(seededSample(xs, 10, 50)).toEqual(a);
    expect(new Set(a).size).toBe(10);
    expect(seededSample(xs, 10, 51)).not.toEqual(a);
    expect(seededSample([1, 2], 5, 50)).toHaveLength(2);
  });
});

describe("CSV", () => {
  it("quotes commas, quotes and line breaks, and round-trips", () => {
    expect(csvCell('a "b", c')).toBe('"a ""b"", c"');
    expect(csvCell(null)).toBe("");
    expect(csvCell(Number.NaN)).toBe("");
    const text = toCsv(["x", "y"], [["1,5", 'say "hi"'], [2, null]]);
    expect(parseCsv(text)).toEqual([
      { x: "1,5", y: 'say "hi"' },
      { x: "2", y: "" },
    ]);
  });
});

describe("statistics and cost", () => {
  it("median of odd, even and empty lists", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(median([])).toBeNull();
  });
  it("cost only when both prices are given", () => {
    expect(costOf({ inputTokens: 1_000_000, outputTokens: 500_000 }, { inPerM: 0.2, outPerM: 0.8 })).toBeCloseTo(0.6);
    expect(costOf({ inputTokens: 1, outputTokens: 1 }, { inPerM: null, outPerM: 0.8 })).toBeNull();
    expect(priceFrom("0,15")).toBe(0.15);
    expect(priceFrom("")).toBeNull();
    expect(priceFrom(undefined)).toBeNull();
    expect(priceFrom("abc")).toBeNull();
  });
});

describe("quotes", () => {
  const text: ContentBlock = { kind: "text", text: "Charges to cost of sales for inventory provisions totaled $59.4 million.", pageIndex: 0, page: "29" } as ContentBlock;
  const table: ContentBlock = { kind: "table", rows: [["Total", "$241,311"]], pageIndex: 0, page: "76" } as ContentBlock;
  it("verbatim: whitespace aside, character for character", () => {
    expect(quoteVerbatim(text, "inventory  provisions totaled $59.4 million")).toBe(true);
    expect(quoteVerbatim(table, "Total | $241,311")).toBe(true);
    // The desk's check folds case and "$ 59"; the strict one does not.
    expect(quoteVerbatim(text, "Inventory provisions totaled $59.4 million")).toBe(false);
    expect(quoteVerbatim(text, "provisions totaled $ 59.4 million")).toBe(false);
    expect(quoteVerbatim(undefined, "x")).toBe(false);
  });
});

describe("amounts against their quote (NVIDIA FY2015 items)", () => {
  it("reads figures with parentheses, separators and scale words", () => {
    expect(figuresIn("(16,549) and $2.9 billion")).toEqual([
      { raw: "(16,549)", value: 16549, decimals: 0, scale: null },
      { raw: "$2.9 billion", value: 2.9, decimals: 1, scale: 1000 },
    ]);
  });
  it("matches every reference item with its unit conversion", () => {
    for (const m of [59.4, 32.4, 16.549, 241.311, 37.355]) expect(amountMatchesQuote(byAmount(m))).toBe(true);
  });
  it("uses the printed scale word over the item's unit, and rejects a wrong amount", () => {
    expect(amountMatchesQuote({ amountM: 2900, unit: "millions", quote: "a release of $2.9 billion" })).toBe(true);
    expect(amountMatchesQuote({ amountM: 16.5, unit: "thousands", quote: "Net gain | (16,549)" })).toBe(false);
    expect(amountMatchesQuote({ amountM: 59.4, unit: "millions", quote: "provisions totaled $50.1 million" })).toBe(false);
    expect(amountMatchesQuote({ amountM: null, unit: "millions", quote: "$1" })).toBeNull();
  });
});

describe("stability", () => {
  it("counts items found in both runs over the union, strict and loose", () => {
    const a = items;
    const moved = { ...byAmount(59.4), quote: "Inventory provisions of $59.4 million were charged" };
    const b = [moved, ...items.filter((i) => i !== byAmount(59.4) && i !== byAmount(32.4))];
    const strict = stability(a, b, strictMatch);
    expect(strict).toMatchObject({ first: 5, second: 4, both: 3, union: 6 });
    const loose = stability(a, b, looseMatch);
    expect(loose).toMatchObject({ both: 4, union: 5, share: 0.8 });
    expect(stability([], [], strictMatch).share).toBeNull();
  });
});

describe("scenarios (NVIDIA FY2015, empty journal)", () => {
  const rows = settledRowsFrom({ items: run.items, classifications: run.classifications, journal: [] });

  it("reported applies nothing", () => {
    expect(scenarioRows(rows, "reported")).toEqual([]);
  });

  it("AI only uses the model's own answer, without the rule", () => {
    const lease = rows.find((r) => r.c?.rule?.id === "lease-asc840")!;
    const changed: Classification = { ...lease.c!, treatment: "capitalise as asset and debt (pre-ASC 842)", ai: { ...lease.c!.ai, treatment: "no adjustment" } };
    const out = scenarioRows(rows.map((r) => (r === lease ? { ...r, c: changed } : r)), "aiOnly");
    const got = out.find((r) => r.proposal.id === lease.proposal.id)!;
    expect(got.state.status).toBe("accepted");
    expect(got.state.classify.value?.treatment).toBe("no adjustment");
    expect(got.c?.rule).toBeNull();
    expect(out).toHaveLength(rows.length);
  });

  it("AI only falls back on the extraction's adjustment when the classifier never saw the item", () => {
    const r0 = rows[2];
    const lost = { ...r0, c: null, item: { ...r0.item, blockIndex: null }, proposal: { ...r0.proposal, blockIndex: null, proposedAdjustment: "remove from operating income" as const } };
    const [got] = scenarioRows([lost], "aiOnly");
    expect(got.state.classify.value?.treatment).toBe("remove from operating income");
    expect(scenarioRows([lost], "rulesAll")).toEqual([]);
    expect(valueFromExtraction("capitalise as asset and debt")?.treatment).toBe("capitalise as asset and debt (pre-ASC 842)");
  });

  it("the rules scenarios use the classification in force; To-decide items are left out of one of them", () => {
    const all = scenarioRows(rows, "rulesAll");
    const out = scenarioRows(rows, "rulesQueueOut");
    const queued = rows.filter((r) => r.state.status === "to_decide" && r.item.blockIndex !== null && r.c);
    expect(all).toHaveLength(rows.filter((r) => r.item.blockIndex !== null && r.c && r.item.amountM !== null).length);
    expect(out).toHaveLength(all.length - queued.length);
    for (const r of all) expect(r.state.classify.value?.treatment).toBe(r.c!.treatment);
  });
});
