import { describe, expect, it } from "vitest";
import { parseFiling } from "../filing/document";
import { formatM } from "../format";
import { EFFECTS_OF, amountFlags, statedUnit, toMillions, verifyItem } from "./verify";

// Invented large-filer wording (billions in sentences and in table headers).
const HR = '<hr style="page-break-after:always">';
const doc = parseFiling(
  "<div>Cover</div><div>1</div>" +
    HR +
    "<div><b>Note 10. Income Taxes</b></div>" +
    "<div>The Company recorded a one-time income tax charge of $10.2 billion, net, related to the State Aid Decision.</div>" +
    "<div>Lease liabilities</div>" +
    "<table><tr><td>(In billions)</td></tr><tr><td>Total undiscounted liabilities</td><td>$</td><td>15.6</td></tr></table>" +
    "<div>60</div>",
);
const all = [{ start: 0, end: doc.blocks.length }];
const at = (needle: string) => doc.blocks.findIndex((b) => (b.kind === "text" ? b.text.includes(needle) : b.rows.some((r) => r.join(" | ").includes(needle))));
const meta = { provider: "scaleway", model: "m", promptVersion: "extract.v4", chunkTokens: 60000, accession: "0000000000-24-000001" };
const raw = (over: Record<string, unknown>) => ({
  quote: "The Company recorded a one-time income tax charge of $10.2 billion, net, related to the State Aid Decision.",
  blockId: `b${at("State Aid")}`,
  sourceType: "sentence" as const,
  label: "One-time income tax charge",
  summary: "A one-time tax charge.",
  category: "other" as const,
  amountAsPrinted: "$10.2",
  unit: "millions" as const,
  proposedAdjustment: "add back to operating income" as const,
  effectOnNopat: "increase" as const,
  effectOnInvestedCapital: "none" as const,
  confidence: 0.9,
  rationale: "One-off.",
  ...over,
});

describe("units stated by the filing", () => {
  it("reads the scale word right after the figure", () => {
    expect(statedUnit("$10.2", "a charge of $10.2 billion, net", "")).toBe("billions");
    expect(statedUnit("$3.1", "proceeds of $3.1 bn in the year", "")).toBe("billions");
    expect(statedUnit("$59.4", "totaled $59.4 million, $50.1 million", "")).toBe("millions");
    expect(statedUnit("10.2", "a charge of $110.2 billion", "")).toBeNull(); // another figure
  });

  it("falls back to the nearest table header above", () => {
    expect(statedUnit("15.6", "Total undiscounted liabilities | $ | 15.6", "Lease liabilities (In billions)")).toBe("billions");
    expect(statedUnit("241,311", "Total | $241,311", "(In millions) … (In thousands)")).toBe("thousands");
    expect(statedUnit("442", "Total | $442", "(Dollars in millions)")).toBe("millions");
    expect(statedUnit("12", "Total | 12", "no header")).toBeNull();
  });

  it("converts billions ×1,000 to M$ and says so", () => {
    expect(toMillions("$10.2", "billions")).toMatchObject({ amountM: 10200, conversion: "10.2 billion $ → 10,200.0 M$" });
    expect(toMillions("(16,549)", "thousands")).toMatchObject({ conversion: "16,549 thousand $ → 16.5 M$", negative: true });
    expect(formatM(-10200)).toBe("−10.2 B$");
    expect(formatM(15600)).toBe("15.6 B$");
  });

  it("flags an AI unit that conflicts with the quote or the table header", () => {
    expect(amountFlags({ amountAsPrinted: "$10.2", unit: "millions", quote: "a charge of $10.2 billion" }, "")).toContain("unit_conflict");
    expect(amountFlags({ amountAsPrinted: "$10.2", unit: "billions", quote: "a charge of $10.2 billion" }, "")).not.toContain("unit_conflict");
    expect(amountFlags({ amountAsPrinted: "15.6", unit: "millions", quote: "Total | 15.6" }, "(In billions)")).toContain("unit_conflict");
  });
});

describe("verifyItem with billions", () => {
  it("converts with the filing's unit even when the AI said millions, keeping both", () => {
    const v = verifyItem(doc, all, raw({}), meta);
    expect(v).toMatchObject({ unit: "billions", modelUnit: "millions", amountM: 10200, conversion: "10.2 billion $ → 10,200.0 M$" });
    expect(v.flags).toContain("unit_conflict");
  });

  it("reads '(In billions)' tables", () => {
    const v = verifyItem(
      doc,
      all,
      raw({ quote: "Total undiscounted liabilities | $ | 15.6", blockId: `b${at("Total undiscounted")}`, sourceType: "table-row", amountAsPrinted: "15.6", unit: "millions", category: "operating_leases" }),
      meta,
    );
    expect(v).toMatchObject({ unit: "billions", amountM: 15600 });
  });

  it("has no conflict when the AI already said billions", () => {
    const v = verifyItem(doc, all, raw({ unit: "billions" }), meta);
    expect(v.flags).not.toContain("unit_conflict");
    expect(v.modelUnit).toBeUndefined();
  });
});

describe("effects computed from the proposed adjustment", () => {
  it("replaces 'unclear' with the code's direction", () => {
    const v = verifyItem(doc, all, raw({ unit: "billions", effectOnNopat: "unclear", effectOnInvestedCapital: "unclear" }), meta);
    expect(v).toMatchObject({ effectOnNopat: "increase", effectOnInvestedCapital: "none" });
    expect(v.flags).not.toContain("effect_conflict");
  });

  it("flags and keeps an AI direction that contradicts the adjustment", () => {
    const v = verifyItem(doc, all, raw({ unit: "billions", proposedAdjustment: "remove from operating income", effectOnNopat: "increase" }), meta);
    expect(v).toMatchObject({ effectOnNopat: "decrease", modelEffects: { nopat: "increase", investedCapital: "none" } });
    expect(v.flags).toContain("effect_conflict");
  });

  it("raises both NOPAT and invested capital when leases are capitalised", () => {
    expect(EFFECTS_OF["capitalise as asset and debt"]).toEqual({ nopat: "increase", investedCapital: "increase" });
    expect(EFFECTS_OF["already on balance sheet – no adjustment"]).toEqual({ nopat: "none", investedCapital: "none" });
  });
});
