import { describe, expect, it } from "vitest";
import { CATEGORY_LABELS } from "./prompts/current";
import { parseFiling } from "../filing/document";
import { planChunks } from "./chunks";
import { blockWith, fixtureDoc } from "./fixture";
import type { ModelItem } from "./prompts/extract.v1";
import {
  amountFlags,
  fallbackLabel,
  isMissingLabel,
  nameFromQuote,
  figureToken,
  findSameFigure,
  locateQuote,
  mergeItems,
  normalize,
  preferNoteSource,
  readPrinted,
  toMillions,
  verifyItem,
  type ExtractedItem,
} from "./verify";

const doc = fixtureDoc();
const all = [{ start: 0, end: doc.blocks.length }];
const meta = { provider: "gemini", model: "gemini-3.5-flash", promptVersion: "extract.v1", chunkTokens: 60000, accession: "0001045810-15-000036" };

const PROVISIONS =
  "Charges to cost of sales for inventory provisions totaled $59.4 million, $50.1 million and $89.9 million for fiscal years 2015, 2014 and 2013, unfavorably impacting our gross margin by 1.3%, 1.2% and 2.1%, respectively.";
const SOLD =
  "Sales of inventory that was previously written-off or written-down totaled $32.4 million, $43.4 million and $53.7 million for fiscal years 2015, 2014 and 2013, favorably impacting our gross margin by 0.7%, 1.1% and 1.3%, respectively.";

const item = (over: Partial<ModelItem>): ModelItem => ({
  label: "Inventory provisions",
  category: "inventory_writedown",
  amountAsPrinted: "$59.4",
  unit: "millions",
  sourceType: "sentence",
  quote: PROVISIONS,
  blockId: `b${blockWith(doc, "inventory provisions")}`,
  confidence: 0.9,
  rationale: "Provision charged to cost of sales distorts gross margin.",
  ...over,
});

describe("quote verification", () => {
  it("finds the exact quote in the cited block", () => {
    const i = blockWith(doc, "inventory provisions");
    expect(locateQuote(doc, all, `b${i}`, PROVISIONS)).toEqual({ blockIndex: i, corrected: false });
  });

  it("tolerates whitespace, nbsp, curly quotes and dash variants", () => {
    const i = blockWith(doc, "inventory provisions");
    const messy = PROVISIONS.replace(/ /g, "  ").replace("Charges", " Charges").replace("2015, 2014", "2015,\n2014");
    expect(locateQuote(doc, all, `b${i}`, messy)?.blockIndex).toBe(i);
    expect(normalize("Management’s – “view”")).toBe("management's - \"view\"");
  });

  it("matches a table row quoted with or without the cell separators", () => {
    const i = blockWith(doc, "Net gain on sale");
    expect(locateQuote(doc, all, `b${i}`, "Net gain on sale and disposal of long-lived assets and investments | (16,549) | (8,140) | —")?.blockIndex).toBe(i);
    expect(locateQuote(doc, all, `b${i}`, "Net gain on sale and disposal of long-lived assets and investments (16,549)")?.blockIndex).toBe(i);
  });

  it("corrects a wrong block id when the quote is elsewhere in the chunk", () => {
    expect(locateQuote(doc, all, "b0", PROVISIONS)).toEqual({ blockIndex: blockWith(doc, "inventory provisions"), corrected: true });
  });

  it("rejects text that is not in the filing, and very short quotes", () => {
    expect(locateQuote(doc, all, "b1", "Restructuring charges totaled $12.0 million in fiscal 2015.")).toBeNull();
    expect(locateQuote(doc, all, "b1", "$59.4")).toBeNull();
  });

  it("only searches inside the chunk's ranges", () => {
    const outside = [{ start: 0, end: 1 }];
    expect(locateQuote(doc, outside, "b1", PROVISIONS)).toBeNull();
  });
});

describe("verifyItem", () => {
  it("takes section and printed page from the parser, not the model", () => {
    const v = verifyItem(doc, all, item({}), meta);
    expect(v).toMatchObject({ status: "ai", page: "29", sectionId: "item-7", amountM: 59.4, flags: [] });
  });

  it("marks an unfound quote Unverified", () => {
    const v = verifyItem(doc, all, item({ quote: "Inventory provisions were a record $59.4 million this year." }), meta);
    expect(v).toMatchObject({ status: "unverified", page: null, sectionId: null });
    expect(v.flags).toContain("quote_not_found");
  });

  it("clamps confidence and flags it", () => {
    expect(verifyItem(doc, all, item({ confidence: 1.4 }), meta)).toMatchObject({ confidence: 1, flags: ["confidence_out_of_range"] });
  });
});

describe("amount parsing", () => {
  it("converts printed figures to M$ in code", () => {
    expect(toMillions("$32.4", "millions")).toEqual({ amountM: 32.4, negative: false, conversion: "32.4 M$" });
    expect(toMillions("(16,549)", "thousands")).toEqual({ amountM: 16.549, negative: true, conversion: "16,549 thousand $ → 16.5 M$" });
    expect(toMillions("$ 241,311", "thousands")?.amountM).toBeCloseTo(241.311);
    expect(readPrinted("n/a")).toBeNull();
  });

  it("flags an amount that is not in the quote", () => {
    expect(amountFlags({ amountAsPrinted: "$61.0", unit: "millions", quote: PROVISIONS }, "")).toEqual(["amount_not_in_quote"]);
  });

  it("flags a unit that conflicts with the text or the table header", () => {
    expect(amountFlags({ amountAsPrinted: "$32.4", unit: "thousands", quote: SOLD }, "")).toEqual(["unit_conflict"]);
    expect(amountFlags({ amountAsPrinted: "(16,549)", unit: "millions", quote: "Net gain on sale | (16,549)" }, "(In thousands)")).toEqual([
      "unit_conflict",
    ]);
    expect(amountFlags({ amountAsPrinted: "(16,549)", unit: "thousands", quote: "Net gain on sale | (16,549)" }, "(In thousands)")).toEqual([]);
  });

  it("verifies the table items with their unit", () => {
    const lease = verifyItem(
      doc,
      all,
      item({ category: "operating_leases", amountAsPrinted: "$241,311", unit: "thousands", sourceType: "table-row", quote: "Total | $241,311", blockId: `b${blockWith(doc, "Total")}` }),
      meta,
    );
    expect(lease).toMatchObject({ status: "ai", page: "76", sectionId: "note-12", conversion: "241,311 thousand $ → 241.3 M$", flags: [] });
  });
});

describe("dedup", () => {
  const sold29 = verifyItem(doc, [{ start: 0, end: blockWith(doc, "Rates.") }], item({ category: "inventory_recovery", amountAsPrinted: "$32.4", quote: SOLD, blockId: `b${blockWith(doc, "inventory provisions")}` }), meta);
  const p34 = doc.blocks.findIndex((b, k) => k > blockWith(doc, "inventory provisions") && b.kind === "text" && b.text.startsWith("Sales of inventory"));
  const sold34 = verifyItem(doc, all, item({ category: "inventory_recovery", amountAsPrinted: "$32.4", quote: SOLD, blockId: `b${p34}` }), meta);

  it("merges the same item found on two pages, keeping the first in filing order", () => {
    expect(sold29.page).toBe("29");
    expect(sold34.page).toBe("34");
    const merged = mergeItems([sold34], [sold29]);
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({ page: "29", alsoFound: [{ page: "34", sectionId: "item-7" }] });
  });

  it("keeps items with different amounts or categories apart", () => {
    const provisions = verifyItem(doc, all, item({}), meta);
    expect(mergeItems([provisions], [sold29])).toHaveLength(2);
  });

  it("never replaces an item the analyst already decided on", () => {
    const decided: ExtractedItem = { ...sold34, status: "validated" };
    expect(mergeItems([decided], [sold29])[0]).toMatchObject({ status: "validated", page: "34" });
  });
});

describe("chunk plan feeds verification", () => {
  it("only extract sections are in the plan", () => {
    const ids = planChunks(doc).flatMap((c) => c.sectionIds);
    expect(ids).toEqual(["item-7", "stmt-cash-flows", "note-12", "note-16"]);
  });
});

describe("Note preferred over MD&A (code, extract v2)", () => {
  const md = blockWith(doc, "Operating leases (2)");
  const leaseFromMdna = verifyItem(
    doc,
    all,
    item({
      label: "Operating lease commitments",
      category: "operating_leases",
      amountAsPrinted: "241,311",
      unit: "thousands",
      sourceType: "table-row",
      quote: "Operating leases (2) | 241,311 | 76,741 | 100,312",
      blockId: `b${md}`,
    }),
    meta,
  );

  it("finds the same printed figure elsewhere in the extract sections", () => {
    expect(findSameFigure(doc, leaseFromMdna).map((s) => [s.sectionId, s.page, s.quote])).toEqual([["note-12", "76", "Total | $241,311"]]);
  });

  it("makes the Note the primary source and lists MD&A as also on", () => {
    expect(leaseFromMdna).toMatchObject({ sectionId: "item-7", page: "40" });
    const moved = preferNoteSource(doc, leaseFromMdna);
    expect(moved).toMatchObject({
      sectionId: "note-12",
      page: "76",
      quote: "Total | $241,311",
      status: "ai",
      alsoFound: [{ page: "40", sectionId: "item-7" }],
      sourceNote: "Note preferred: the same figure is also disclosed in MD&A p.40",
      modelSource: { page: "40", sectionId: "item-7" },
    });
    expect(moved.flags).toEqual([]);
  });

  it("only adds also-on locations when no Note has the figure", () => {
    const sold = verifyItem(doc, all, item({ category: "inventory_recovery", amountAsPrinted: "$32.4", quote: SOLD }), meta);
    const after = preferNoteSource(doc, sold);
    expect(after).toMatchObject({ page: "29", sectionId: "item-7", alsoFound: [{ page: "34", sectionId: "item-7" }] });
    expect(after.sourceNote).toBeUndefined();
  });

  it("needs 'million' after short figures, so '32.4' alone never matches", () => {
    expect(figureToken("$32.4")).toEqual({ token: "32.4", needsMillion: true });
    expect(figureToken("(16,549)")).toEqual({ token: "16,549", needsMillion: false });
  });

  it("merging prefers a Note over MD&A for the same amount", () => {
    const moved = preferNoteSource(doc, leaseFromMdna);
    expect(mergeItems([leaseFromMdna], [moved])[0]).toMatchObject({ sectionId: "note-12", page: "76" });
  });

  it("leaves unverified items alone", () => {
    const unverified = { ...leaseFromMdna, status: "unverified" as const };
    expect(preferNoteSource(doc, unverified)).toBe(unverified);
  });
});

describe("label and summary checks (extract v3)", () => {
  const v3 = (over: Partial<ModelItem> & { summary?: string }) => ({
    ...item(over),
    summary: "Provisions for excess and obsolete inventory charged to cost of sales in the year.",
    proposedAdjustment: "add back to operating income" as const,
    effectOnNopat: "increase" as const,
    effectOnInvestedCapital: "none" as const,
    ...over,
  });

  it("flags a category id used as label and names the item from the filing", () => {
    for (const label of ["inventory_writedown", "Inventory writedown", "RESTRUCTURING", "", "  "]) {
      const v = verifyItem(doc, all, v3({ label }), meta);
      expect(v.flags).toContain("label_missing");
      expect(v.label).toBe("Charges to cost of sales for inventory provisions");
      expect(v.modelLabel).toBe(label);
    }
  });

  it("takes a table row's own label when the quote is a row", () => {
    const quote = "Net gain on sale and disposal of long-lived assets and investments | (16,549) | (8,140) | —";
    const v = verifyItem(doc, all, v3({ label: "gain_loss_sale", category: "gain_loss_sale", quote, amountAsPrinted: "(16,549)", unit: "thousands", sourceType: "table-row", blockId: `b${blockWith(doc, "Net gain on sale")}` }), meta);
    expect(v.label).toBe("Net gain on sale and disposal of long-lived assets and investments");
  });

  it("keeps a real label and the v3 fields", () => {
    const v = verifyItem(doc, all, v3({}), meta);
    expect(v.flags).not.toContain("label_missing");
    expect(v.modelLabel).toBeUndefined();
    expect(v).toMatchObject({ label: "Inventory provisions", proposedAdjustment: "add back to operating income", effectOnNopat: "increase", effectOnInvestedCapital: "none" });
    expect(v.summary).toMatch(/^Provisions for excess/);
  });

  it("flags an empty summary and shows the rationale (else the quote's first clause)", () => {
    expect(verifyItem(doc, all, v3({ summary: "" }), meta)).toMatchObject({ summary: "Provision charged to cost of sales distorts gross margin.", flags: ["summary_missing"] });
    expect(verifyItem(doc, all, v3({ summary: " ", rationale: "" }), meta).summary).toBe("Charges to cost of sales for inventory provisions");
  });

  it("does not ask older (v2) items for a summary", () => {
    const v = verifyItem(doc, all, item({}), meta);
    expect(v.flags).toEqual([]);
    expect(v.summary).toBeUndefined();
  });

  it("names a sentence by its first clause, shortened to 80 characters", () => {
    expect(nameFromQuote("Restructuring costs of $12 million were recorded in the year.")).toBe("Restructuring costs");
    expect(nameFromQuote("x".repeat(120)).length).toBe(80);
    expect(nameFromQuote("Operating leases (2) | 241,311 | 76,741 | 100,312")).toBe("Operating leases");
    expect(nameFromQuote("Restructuring (Note 6) | 252")).toBe("Restructuring (Note 6)");
    expect(isMissingLabel("Acquisition-related costs, net")).toBe(false);
    expect(isMissingLabel("Acquisition costs")).toBe(true);
    expect(isMissingLabel("acquisition-costs")).toBe(true);
  });
});

describe("Note preferred for short figures in tables", () => {
  it("links a short table figure only when the row label shares the item's words", () => {
    const short = parseFiling(
      "<div><b>Item 7. Management’s Discussion and Analysis</b></div><div>Operating leases | 442</div>" +
        "<table><tr><td>Operating leases (3)</td><td>442</td><td>103</td></tr></table>" +
        "<div><b>Note 7. Commitments and Contingencies</b></div>" +
        "<table><tr><td>(Dollars in millions)</td></tr><tr><td>Total minimum future lease payments</td><td>$442</td></tr><tr><td>Unrelated accrual</td><td>442</td></tr></table>",
    );
    const mdna = short.blocks.findIndex((b) => b.kind === "table" && b.rows.some((r) => r[0] === "Operating leases (3)"));
    const hits = findSameFigure(short, { amountAsPrinted: "442", blockIndex: mdna, label: "Future minimum payments under non-cancelable operating leases", quote: "Operating leases (3) | 442 | 103" });
    expect(hits.map((h) => [h.sectionId, h.quote])).toEqual([["note-7", "Total minimum future lease payments | $442"]]);
  });
});

describe("fallback names for generic table rows", () => {
  it("names a 'Total' row after the category, and keeps a real row label", () => {
    expect(fallbackLabel("Total | $241,311", "operating_leases")).toBe("Operating leases (total)");
    expect(fallbackLabel("Net | (12)", "gain_loss_sale")).toBe(`${CATEGORY_LABELS.gain_loss_sale}`);
    expect(fallbackLabel("Total minimum future lease payments | $442", "operating_leases")).toBe("Total minimum future lease payments");
  });
});
