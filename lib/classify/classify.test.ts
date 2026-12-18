import { describe, expect, it } from "vitest";
import { parseFiling } from "../filing/document";
import type { LeaseRegimeResult } from "../filing/leaseRegime";
import { TREATMENTS, type ModelClassification } from "../ai/prompts/classify";
import { isTaxItem, ruleFor } from "./rules";
import { treatmentConflict, treatmentEffects, verifyClassification, type ClassifyItem } from "./verify";

// A miniature 10-K: a restructuring Note, a lease Note and an income-taxes
// Note whose wording is Apple's FY2024 10-K (accession 0000320193-24-000123,
// Note 7 p.40), the case the tax rule must get right.
const HR = '<hr style="page-break-after:always">';
const page = (label: string, body: string) => `${body}<div>${label}</div>${HR}`;
const HTML = [
  page("2", "<div>Cover</div>"),
  page(
    "60",
    "<div><b>Note 5. Restructuring and Exit Costs</b></div>" +
      "<div>In the first quarter of fiscal 2020 we announced the closure of our Leeds plant. Severance and facility exit costs are recognized when incurred.</div>" +
      "<table><tr><td>(Dollars in millions)</td></tr><tr><td>Total restructuring and exit costs</td><td>$18</td></tr></table>",
  ),
  page(
    "61",
    "<div><b>Note 6. Commitments</b></div>" +
      "<div>The minimum future rentals on our operating leases are as follows:</div>" +
      "<table><tr><td>(Dollars in millions)</td></tr><tr><td>Total minimum lease payments</td><td>$120</td></tr></table>",
  ),
  page(
    "40",
    "<div><b>Note 7 – Income Taxes</b></div>" +
      "<div>As a result, during the fourth quarter of 2024 the Company recorded a one-time income tax charge of $10.2 billion, net, which represents $15.8 billion payable to Ireland.</div>" +
      "<table><tr><td></td><td>2024</td><td>2023</td></tr><tr><td>Computed expected tax</td><td>$25,932</td><td>$23,885</td></tr><tr><td>Impact of the State Aid Decision</td><td>10,246</td><td>—</td></tr></table>",
  ),
].join("");
const doc = parseFiling(HTML);
const at = (needle: string) => doc.blocks.findIndex((b) => (b.kind === "text" ? b.text.includes(needle) : b.rows.some((r) => r.join(" | ").includes(needle))));
const whole = [{ start: 0, end: doc.blocks.length }];

const lease = (regime: "asc840" | "asc842"): LeaseRegimeResult => ({
  regime,
  basis: "confirmed",
  fiscalYearStart: "2019-07-01",
  evidence: null,
  summary: regime === "asc842" ? "ASC 842 (year from 2019-07-01)" : "Pre-ASC 842 (year from 2014-01-26)",
  itemTag: "",
});

const item = (over: Partial<ClassifyItem> = {}): ClassifyItem => ({
  id: "i1",
  label: "Total restructuring and exit costs",
  category: "restructuring",
  amountAsPrinted: "$18",
  unit: "millions",
  amountM: 18,
  quote: "Total restructuring and exit costs | $18",
  blockIndex: at("Total restructuring"),
  page: "60",
  sectionId: "note-5",
  sectionTitle: "Restructuring and Exit Costs",
  negative: false,
  proposedAdjustment: "add back to operating income",
  ...over,
});

// The Apple FY2024 item as an AI might misread it: a "litigation" outcome in operating income.
const stateAid = item({
  id: "aapl",
  label: "Impact of the State Aid Decision",
  category: "litigation",
  amountAsPrinted: "10,246",
  amountM: 10246,
  quote: "Impact of the State Aid Decision | 10,246 | —",
  blockIndex: at("Impact of the State Aid"),
  page: "40",
  sectionId: "note-7",
  sectionTitle: "Income Taxes",
});

const raw = (over: Partial<ModelClassification> = {}): ModelClassification => ({
  operating: "operating",
  recurring: "non-recurring",
  treatment: "add back to operating income",
  confidence: 0.9,
  rationale: "The Leeds plant closure is a one-off charge.",
  supportingQuote: "In the first quarter of fiscal 2020 we announced the closure of our Leeds plant.",
  blockId: `b${at("Leeds plant")}`,
  ...over,
});
const meta = { provider: "scaleway", model: "qwen", promptVersion: "classify.v1", usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 }, contextTokens: 100, computedAt: "2026-10-25T00:00:00Z" };

describe("effects of each treatment (computed by code)", () => {
  it("covers every treatment", () => {
    for (const t of TREATMENTS) expect(treatmentEffects(t, item()).investedCapital).toMatch(/none|increase/);
    expect(treatmentEffects("add back to operating income", item())).toEqual({ nopat: "increase", investedCapital: "none" });
    expect(treatmentEffects("remove from operating income", item())).toEqual({ nopat: "decrease", investedCapital: "none" });
    expect(treatmentEffects("capitalise as asset and debt (pre-ASC 842)", item())).toEqual({ nopat: "increase", investedCapital: "increase" });
    expect(treatmentEffects("already on balance sheet – no adjustment", item())).toEqual({ nopat: "none", investedCapital: "none" });
    expect(treatmentEffects("no adjustment", item())).toEqual({ nopat: "none", investedCapital: "none" });
  });

  it("reclassifying a charge out of the operating items raises NOPAT; a benefit lowers it", () => {
    expect(treatmentEffects("reclassify (e.g. tax, not operating)", stateAid).nopat).toBe("increase");
    const charge = item({ category: "other", label: "One-time income tax charge", quote: "the Company recorded a one-time income tax charge of $10.2 billion" });
    expect(treatmentEffects("reclassify (e.g. tax, not operating)", charge).nopat).toBe("increase");
    const benefit = item({ category: "other", label: "Tax benefit from a settlement", quote: "a one-time tax benefit of $2 billion" });
    expect(treatmentEffects("reclassify (e.g. tax, not operating)", benefit).nopat).toBe("decrease");
    expect(treatmentEffects("reclassify (e.g. tax, not operating)", item({ category: "other", label: "Item", quote: "An amount" })).nopat).toBe("unclear");
  });
});

describe("code rules", () => {
  it("lease regime decides the lease treatment", () => {
    const l = item({ category: "operating_leases", label: "Total minimum lease payments" });
    expect(ruleFor(l, lease("asc840"))?.sets.treatment).toBe("capitalise as asset and debt (pre-ASC 842)");
    expect(ruleFor(l, lease("asc842"))?.sets.treatment).toBe("already on balance sheet – no adjustment");
    expect(ruleFor(l, null)).toBeNull();
  });

  it("recognises income tax items, not amounts merely stated net of tax", () => {
    expect(isTaxItem(stateAid)).toBe(true);
    expect(isTaxItem({ ...stateAid, sectionTitle: "Other" })).toBe(true); // "State Aid" in the label
    expect(isTaxItem(item({ label: "One-time charge", quote: "the Company recorded a one-time income tax charge of $10.2 billion, net", sectionTitle: "MD&A" }))).toBe(true);
    expect(isTaxItem(item())).toBe(false);
    expect(isTaxItem(item({ quote: "Restructuring charges of $50 million, net of tax benefit of $12 million, were recorded." }))).toBe(false);
    expect(isTaxItem(item({ category: "litigation", label: "Patent verdict", quote: "The jury awarded $17 million, before income taxes, to the plaintiff." }))).toBe(false);
    expect(isTaxItem(item({ category: "operating_leases", sectionTitle: "Income Taxes" }))).toBe(false);
  });
});

describe("verifying a classification", () => {
  it("keeps a verified AI answer and computes its effects", () => {
    const c = verifyClassification(doc, whole, raw(), item(), lease("asc840"), meta);
    expect(c).toMatchObject({ operating: "operating", recurring: "non-recurring", treatment: "add back to operating income", effectOnNopat: "increase", quoteVerified: true, rule: null, flags: [] });
    expect(c.page).toBe("60");
  });

  it("Apple FY2024: the State Aid charge classified as operating litigation is overridden to a non-operating tax reclassification", () => {
    const ai = raw({
      operating: "operating",
      treatment: "add back to operating income",
      supportingQuote: "Impact of the State Aid Decision | 10,246 | —",
      blockId: `b${stateAid.blockIndex}`,
    });
    const c = verifyClassification(doc, whole, ai, stateAid, lease("asc842"), meta);
    expect(c).toMatchObject({ operating: "non-operating", treatment: "reclassify (e.g. tax, not operating)", recurring: "non-recurring", effectOnNopat: "increase", effectOnInvestedCapital: "none" });
    expect(c.ai).toEqual({ operating: "operating", recurring: "non-recurring", treatment: "add back to operating income" });
    expect(c.rule).toMatchObject({ id: "tax-item", overrode: true });
    expect(c.flags).toContain("rule_override");
    expect(c.quoteVerified).toBe(true);
  });

  it("the lease rule replaces a capitalisation under ASC 842 (no double counting)", () => {
    const l = item({ category: "operating_leases", label: "Total minimum lease payments", quote: "Total minimum lease payments | $120", blockIndex: at("Total minimum lease"), sectionTitle: "Commitments" });
    const ai = raw({ operating: "operating", recurring: "recurring", treatment: "capitalise as asset and debt (pre-ASC 842)", supportingQuote: "The minimum future rentals on our operating leases are as follows:", blockId: "b0" });
    const c = verifyClassification(doc, whole, ai, l, lease("asc842"), meta);
    expect(c.treatment).toBe("already on balance sheet – no adjustment");
    expect(c.rule).toMatchObject({ id: "lease-asc842", overrode: true });
    expect(c.flags).toEqual(["block_id_corrected", "rule_override"]);
    // Same answer as the rule: the rule applies but overrides nothing.
    const agree = verifyClassification(doc, whole, ai, l, lease("asc840"), meta);
    expect(agree.rule).toMatchObject({ id: "lease-asc840", overrode: false });
    expect(agree.flags).not.toContain("rule_override");
  });

  it("flags a quote not in the text, an out-of-range confidence and a treatment that does not fit", () => {
    const c = verifyClassification(doc, whole, raw({ supportingQuote: "A sentence that the filing never contains anywhere.", confidence: 1.4, recurring: "recurring" }), item(), null, meta);
    expect(c.quoteVerified).toBe(false);
    expect(c.confidence).toBe(1);
    expect(c.flags).toEqual(expect.arrayContaining(["supporting_quote_not_found", "confidence_out_of_range", "treatment_conflict"]));
  });

  it("removes a line tag the model copied into its quote, then verifies the rest", () => {
    const b = at("Total minimum lease");
    const c = verifyClassification(doc, whole, raw({ supportingQuote: `[b${b} · p.61 · table] Total minimum lease payments | $120`, blockId: "b0" }), item(), null, meta);
    expect(c).toMatchObject({ quoteVerified: true, supportingQuote: "Total minimum lease payments | $120", blockIndex: b });
    expect(c.flags).toContain("line_tag_removed");
    expect(c.flags).not.toContain("block_id_corrected");
  });

  it("a lease treatment on a non-lease item is a conflict", () => {
    expect(treatmentConflict({ operating: "operating", recurring: "non-recurring", treatment: "capitalise as asset and debt (pre-ASC 842)" }, "restructuring")).toBe(true);
    expect(treatmentConflict({ operating: "operating", recurring: "recurring", treatment: "capitalise as asset and debt (pre-ASC 842)" }, "operating_leases")).toBe(false);
  });
});
