// free signals: https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it } from "vitest";
import abnb from "../../test/fixtures/xbrl/abnb-fy2023.json";
import nvda from "../../test/fixtures/xbrl/nvda-fy2015.json";
import { xbrlTaxItem } from "../classify/xbrlItem";
import { treatmentEffects } from "../classify/verify";
import { REFERENCE_ASSUMPTIONS, assumptionEntry, reformulateState } from "../reformulate/decisions";
import { dataDefaults } from "../reformulate/defaults";
import { acceptBothEntries } from "../review";
import { settledRowsFrom } from "./adjustments";
import type { FactSet } from "./facts";
import { computeReformulation, UNUSUAL_TAX_BLOCK } from "./reformulation";
import { taxItemProposals } from "./taxItems";
import { provisionalTax, taxSanity } from "./taxSanity";

const set = abnb as FactSet;

function defaultsFor(facts: FactSet, rows = settledRowsFrom({ items: [], journal: [] })) {
  const probe = computeReformulation(facts, rows, REFERENCE_ASSUMPTIONS);
  return dataDefaults({ facts, current: probe.current.statements, prior: probe.prior?.statements ?? null, regime: probe.current.lease.regime.regime, capitalise: !!probe.items.capitalise, fred: null, reclassifiedTaxM: probe.items.reclassifiedTaxM });
}

describe("tax sanity rule", () => {
  it("flags a rate below 0%, above 50% or of the opposite sign; a loss with a benefit is normal", () => {
    expect(taxSanity(-2690, 0, 2102)).toMatchObject({ unusual: true, reason: "The effective rate is −128.0% because of a one-off tax item in the 10-K." });
    expect(taxSanity(124.2, 0, 754.8).unusual).toBe(false);
    expect(taxSanity(60, 0, 100).unusual).toBe(true);
    expect(taxSanity(50, 0, 100).unusual).toBe(false);
    expect(taxSanity(-20, 0, -100).unusual).toBe(false);
    expect(taxSanity(20, 0, -100).unusual).toBe(true);
    expect(taxSanity(-2690, -2871.3, 2102).unusual).toBe(false);
  });

  it("the provisional line P = (tax − R) − rate × pre-tax", () => {
    expect(provisionalTax(-2690, 0, 2102, 0.21, false)).toMatchObject({ calc: "−2,690.0 − 21% × 2,102.0 = −3,131.4" });
    expect(provisionalTax(-2690, 0, 2102, 0.21, false).amountM).toBeCloseTo(-3131.42, 9);
  });
});

describe("the direction of a one-off tax item", () => {
  it("a valuation allowance released is a tax benefit (out of tax, NOPAT lower); one established is a charge", () => {
    const item = (label: string) => ({ category: "tax_item" as const, label, quote: label, sectionId: "note-13", negative: false });
    expect(treatmentEffects("reclassify (e.g. tax, not operating)", item("Release of the valuation allowance on U.S. federal and California deferred tax assets")).nopat).toBe("decrease");
    expect(treatmentEffects("reclassify (e.g. tax, not operating)", item("Valuation allowance established against deferred tax assets (tax charge)")).nopat).toBe("increase");
  });
});

describe("Airbnb FY2023: a valuation-allowance release makes the effective rate −128%", () => {
  it("the 584.0 between operating and pre-tax income is explained by interest income, interest expense and other income", () => {
    // No ASC 842 lease interest here: this test is about the lines between operating and pre-tax income.
    const r = computeReformulation(set, [], { ...REFERENCE_ASSUMPTIONS, leaseRate: 0 });
    const st = r.current.statements;
    expect(st.nonop.filter((l) => l.source).map((l) => [l.source!.tag, l.valueM])).toEqual([
      ["InvestmentIncomeNonoperating", 721],
      ["InterestIncomeExpenseNonoperatingNet", -83],
      ["OtherNonoperatingIncomeExpense", -54],
    ]);
    expect(st.nonopFit?.status).toBe("fit");
    expect(r.current.nopat.netInterestM).toBeCloseTo(83 - 721, 9);
    // With the effective rate, NOPAT is meaningless (3,460.6 on 1,518.0 of operating income).
    expect(r.current.nopat.topDownM).toBeCloseTo(3460.64, 1);
  });

  it("the default is the statutory rate with a provisional tax line: NOPAT ≈ (1,518 + lease interest) × 79%, both methods agree, Confirm blocked", () => {
    const d = defaultsFor(set);
    expect(d.assumptions.taxMode).toBe("statutory");
    expect(d.meta.taxMode).toMatchObject({ pill: "statutory rate · effective rate unusual" });
    expect(d.meta.taxMode!.why).toBe("The effective rate is −128.0% because of a one-off tax item in the 10-K. Using it would make NOPAT meaningless, so the statutory rate is used until the one-off item is taken out.");
    const r = computeReformulation(set, [], d.assumptions);
    const c = r.current;
    expect(c.provisionalTax).toMatchObject({ rate: 0.21, accepted: false, calc: "−2,690.0 − 21% × 2,102.0 = −3,131.4" });
    expect(c.nopat.taxRate).toBe(0.21);
    // ASC 842: the interest inside rent at the disclosed 7.2%, on the average operating-lease liability.
    expect(c.lease.embedded!.rate).toBeCloseTo(0.072, 9);
    expect(c.lease.interestM).toBeCloseTo(0.072 * c.lease.embedded!.averageM, 9);
    expect(c.nopat.topDownM).toBeCloseTo((1518 + c.lease.interestM) * 0.79, 6);
    expect(c.nopat.checkM).toBeCloseTo(0, 9);
    expect(r.blocking).toContain(UNUSUAL_TAX_BLOCK);
  });

  it("accepting the provisional line (journaled, with a reason) unblocks the step", () => {
    const d = defaultsFor(set);
    const e = assumptionEntry([], "provisionalTaxAccepted", true, { reason: "Tax Note read: one-off release, normalised", base: d.assumptions });
    const st = reformulateState([e], d.assumptions);
    const r = computeReformulation(set, [], st.assumptions);
    expect(r.current.provisionalTax!.accepted).toBe(true);
    expect(r.blocking).not.toContain(UNUSUAL_TAX_BLOCK);
  });

  it("the XBRL proposal: −136.6% × 2,102.0 = −2,871.3; accepted, the rate is 8.6% again effective, the line goes and NOPAT ≈ (1,518 + lease interest) × 91.4%", () => {
    const [p] = taxItemProposals(set, "current", 2102);
    expect(p).toMatchObject({ key: "valuationAllowance", tag: "EffectiveIncomeTaxRateReconciliationChangeInDeferredTaxAssetsValuationAllowance", calc: "−136.6% × 2,102.0 = −2,871.3", derived: true, crossCheck: { tag: "ValuationAllowanceDeferredTaxAssetChangeInAmount", valueM: -2900 } });
    const { item, classification } = xbrlTaxItem(p, set.accession);
    expect(item).toMatchObject({ status: "unverified", category: "tax_item", sourceType: "xbrl", flags: ["from_xbrl"] });
    // Rule 3: no quote from the 10-K, so accepting needs a note.
    expect(() => acceptBothEntries(item, classification, [])).toThrow(/note/);
    const journal = acceptBothEntries(item, classification, [], { reason: "Checked in the income-taxes Note" });
    const rows = settledRowsFrom({ items: [item], classifications: { [item.id]: classification }, journal });
    const d = defaultsFor(set, rows);
    expect(d.assumptions.taxMode).toBe("effective");
    const r = computeReformulation(set, rows, d.assumptions);
    const c = r.current;
    expect(c.reclassifiedTaxM).toBeCloseTo(-2871.332, 3);
    expect(c.provisionalTax).toBeNull();
    expect(c.nopat.taxRate).toBeCloseTo((-2690 + 2871.332) / 2102, 6);
    expect(c.nopat.taxRate).toBeCloseTo(0.0863, 4);
    expect(c.nopat.topDownM).toBeCloseTo((1518 + c.lease.interestM) * (1 - c.nopat.taxRate), 6);
    expect(c.nopat.topDownM).toBeCloseTo(1409.0, 0);
    expect(c.nopat.checkM).toBeCloseTo(0, 9);
    expect(r.blocking).toEqual([]);
  });

  it("a plausible rate keeps the effective default and no line (NVIDIA FY2015)", () => {
    const d = defaultsFor(nvda as FactSet);
    expect(d.assumptions.taxMode).toBe("effective");
    expect(computeReformulation(nvda as FactSet, [], d.assumptions).current.provisionalTax).toBeNull();
    expect(taxItemProposals(nvda as FactSet, "current", 754.8)).toEqual([]);
  });
});

describe("the open tax item's what-if", () => {
  it("re-derives the tax basis the desk would use: the outcome equals the figure after accepting it", async () => {
    const { openItems } = await import("../reformulate/story");
    const [p] = taxItemProposals(set, "current", 2102);
    const { item, classification } = xbrlTaxItem(p, set.accession);
    const openRows = settledRowsFrom({ items: [item], classifications: { [item.id]: classification }, journal: [] });
    const d = defaultsFor(set, openRows);
    const r = computeReformulation(set, openRows, d.assumptions);
    const [o] = openItems({ facts: set, rows: openRows, assumptions: d.assumptions, choices: [], r, taxFromDefault: true });
    const out = o.outcomes.find((x) => x.treatment === "reclassify (e.g. tax, not operating)")!;
    const journal = acceptBothEntries(item, classification, [], { reason: "Checked in the income-taxes Note" });
    const rows = settledRowsFrom({ items: [item], classifications: { [item.id]: classification }, journal });
    const after = computeReformulation(set, rows, defaultsFor(set, rows).assumptions);
    expect(out.nopatM).toBeCloseTo(after.current.nopat.topDownM, 6);
  });
});
