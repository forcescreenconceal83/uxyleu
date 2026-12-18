// free signals: https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it } from "vitest";
import { parseFiling } from "../filing/document";
import type { LeaseRegimeResult } from "../filing/leaseRegime";
import type { ModelClassification } from "../ai/prompts/classify";
import type { ExtractedItem } from "../ai/verify";
import { reviewReasons } from "../review";
import { classifyState, queueReasons } from "./decisions";
import { RECURRENCE_REASON, severalYears } from "./recurrence";
import { verifyClassification, type Classification, type ClassifyItem } from "./verify";

describe("severalYears: the quote reports the item for several fiscal years (sentences only)", () => {
  it.each([
    ["Sales of previously reserved inventory resulted in a release of $1.1 billion and $420 million for fiscal years 2024 and 2023, respectively.", ["2024", "2023"]],
    ["Inventory provisions totaled $59.0 million, $41.0 million and $72.0 million for fiscal years 2016, 2015 and 2014, respectively.", ["2016", "2015", "2014"]],
    ["Warranty releases were $12 million in 2025, 2024 and 2023.", ["2025", "2024", "2023"]],
    ["Releases of $8 million and $6 million for the years ended January 28, 2024 and January 29, 2023 reduced cost of revenue.", ["2024", "2023"]],
    ["Releases were $3 million in fiscal 2022 and fiscal 2021.", ["2022", "2021"]],
  ])("signal: %s", (quote, years) => {
    expect(severalYears(quote)?.years).toEqual(years);
  });

  it.each([
    ["one year: a restructuring charge", "We recorded restructuring charges of $45 million in fiscal 2024 for the closure of the Leeds plant."],
    ["balances at two dates", "As of April 3, 2015 and March 28, 2014, we had reserves for rebates of $59 million and $68 million, respectively."],
    ["balances at two year-ends (at)", "Accrued litigation was $25 million at December 31, 2024 and 2023."],
    ["a plan across two years, not a list", "The plan initiated in fiscal 2023 and completed in fiscal 2024 cost $30 million."],
    ["a comparison", "General and administrative expense increased $1.1 billion in 2023, compared to 2022, due to a one-time charge."],
    ["a table row (several years by design)", "Acquisition-related costs, net | (37,355) | (31,652) | (36,138)"],
    ["a table total", "Total | $241,311"],
  ])("no signal: %s", (_, quote) => {
    expect(severalYears(quote)).toBeNull();
  });
});

// A miniature 10-K: an MD&A paragraph reporting a provision release for two years, and a restructuring Note for one.
const HR = '<hr style="page-break-after:always">';
const doc = parseFiling(
  [
    `<div><b>Gross Margin</b></div><div>Sales of previously reserved inventory resulted in a provision release of $1.1 billion and $420 million for fiscal years 2024 and 2023, respectively.</div><div>30</div>${HR}`,
    `<div><b>Note 5. Restructuring</b></div><div>We recorded restructuring charges of $45 million in fiscal 2024 for the closure of the Leeds plant.</div><div>60</div>${HR}`,
  ].join(""),
);
const at = (needle: string) => doc.blocks.findIndex((b) => b.kind === "text" && b.text.includes(needle));
const whole = [{ start: 0, end: doc.blocks.length }];
const asc842: LeaseRegimeResult = { regime: "asc842", basis: "confirmed", fiscalYearStart: "2023-01-30", evidence: null, summary: "ASC 842", itemTag: "" };
const meta = { provider: "scaleway", model: "qwen", promptVersion: "classify.v2", usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 }, contextTokens: 100, computedAt: "2026-11-11T00:00:00Z" };

const release: ClassifyItem = {
  id: "rel",
  label: "Provision release from sales of previously reserved inventory",
  category: "inventory_recovery",
  amountAsPrinted: "1.1",
  unit: "billions",
  amountM: 1100,
  quote: "Sales of previously reserved inventory resulted in a provision release of $1.1 billion and $420 million for fiscal years 2024 and 2023, respectively.",
  blockIndex: at("provision release"),
  page: "30",
  sectionId: null,
  sectionTitle: "Gross Margin",
  negative: false,
  proposedAdjustment: "remove from operating income",
};
const restructuring: ClassifyItem = { ...release, id: "rs", label: "Restructuring charges", category: "restructuring", amountAsPrinted: "45", unit: "millions", amountM: 45, quote: "We recorded restructuring charges of $45 million in fiscal 2024 for the closure of the Leeds plant.", blockIndex: at("Leeds"), page: "60", sectionTitle: "Restructuring", proposedAdjustment: "add back to operating income" };

const answer = (it: ClassifyItem, over: Partial<ModelClassification> = {}): ModelClassification => ({ operating: "operating", recurring: "non-recurring", treatment: "remove from operating income", confidence: 0.9, rationale: "A one-off release.", supportingQuote: it.quote, blockId: `b${it.blockIndex}`, ...over });
const classify = (it: ClassifyItem, over: Partial<ModelClassification> = {}) => verifyClassification(doc, whole, answer(it, over), it, asc842, meta);

/** The item as step 2 stored it (only what the review reads). */
const extracted = (it: ClassifyItem) => ({ ...it, confidence: 0.95, flags: [], proposedAdjustment: it.proposedAdjustment, category: "gain_loss_sale" }) as unknown as ExtractedItem;

describe("recurrence rule: non-recurring but reported in several years", () => {
  it("is kept beside the AI's answer, which is not changed", () => {
    const c = classify(release);
    expect(c.recurrence).toEqual({ years: ["2024", "2023"], text: "fiscal years 2024 and 2023", reason: RECURRENCE_REASON });
    expect(c.flags).toContain("reported_several_years");
    expect(c).toMatchObject({ operating: "operating", recurring: "non-recurring", treatment: "remove from operating income", confidence: 0.9, rule: null });
    expect(c.ai).toEqual({ operating: "operating", recurring: "non-recurring", treatment: "remove from operating income" });
  });

  it("caps the confidence below any threshold: the item is reviewed", () => {
    const c = classify(release);
    for (const threshold of [0.75, 0.5]) {
      expect(queueReasons(c, threshold)).toEqual(["several_years"]);
      expect(reviewReasons(extracted(release), c, threshold)).toContain("several_years");
      expect(classifyState(release.id, c, [], threshold).status).toBe("to_decide");
    }
  });

  it("does not apply to a recurring answer, nor to a one-year item", () => {
    expect(classify(release, { recurring: "recurring", treatment: "no adjustment" }).recurrence).toBeNull();
    const rs = classify(restructuring, { treatment: "add back to operating income" });
    expect(rs.recurrence).toBeNull();
    expect(queueReasons(rs, 0.75)).toEqual([]);
  });

  it("a classification stored before the rule (no field) queues as before", () => {
    const old: Classification = { ...classify(release) };
    delete old.recurrence;
    expect(queueReasons(old, 0.75)).toEqual([]);
    expect(reviewReasons(extracted(release), old, 0.75)).not.toContain("several_years");
  });
});
