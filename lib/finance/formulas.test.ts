// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it } from "vitest";
import { impliedLeaseInterest, leasePV, leaseRegimeFor } from "./leases";
import { computeNopat, effectiveTaxRate, type NopatInput } from "./nopat";
import { netDebt, noa, nolta, nowc, operatingCash, reformulateBalanceSheet, tieOut, totalCapital, TIE_OUT_TOLERANCE_M } from "./reformulate";
import type { MappedLine, SectionMap } from "./mapping";
import { STEP4_REFERENCE } from "../reference/step4-reference";

// Hand numbers first, then the NVIDIA FY2015 reference figures (lib/reference/step4-reference.ts).

describe("balance-sheet formulas", () => {
  it("operating cash is a share of sales, capped at the cash there is", () => {
    expect(operatingCash(4623.339, 4681.507, 0.05)).toBeCloseTo(234.075, 3);
    expect(operatingCash(100, 4681.507, 0.05)).toBe(100);
    expect(operatingCash(100, 4681.507, 0)).toBe(0);
  });

  it("NOWC, NOLTA, NOA, net debt and total capital", () => {
    expect(nowc(234.075, 1089.958, 892.616)).toBeCloseTo(431.417, 3);
    expect(nolta(1488.071, 211.65, 488.928)).toBeCloseTo(1210.793, 3);
    expect(noa(431.417, 1210.793)).toBeCloseTo(1642.21, 3);
    expect(netDebt(1401.842, 211.65, 4389.264, 0)).toBeCloseTo(-2775.772, 3);
    expect(totalCapital(-2775.772, 4417.982)).toBeCloseTo(1642.21, 3);
  });

  it("tie-out passes within 0.5 M$ and always reports the residual with its sign", () => {
    const pass = tieOut(1642.21, 1642.0, []);
    expect(pass.ok).toBe(true);
    expect(pass.differenceM).toBeCloseTo(0.21, 6);
    const edge = tieOut(100 + TIE_OUT_TOLERANCE_M, 100, []);
    expect(edge.ok).toBe(true);
    const fail = tieOut(100, 100.6, []);
    expect(fail.ok).toBe(false);
    expect(fail.differenceM).toBeCloseTo(-0.6, 6);
  });

  const l = (key: string, valueM: number, side: "operating" | "financial" | undefined, status: MappedLine["status"] = "mapped"): MappedLine => ({ key, label: key, valueM, side, source: null, status });
  const section = (key: SectionMap["key"], lines: MappedLine[], residual: MappedLine | null = null): SectionMap => ({ key, label: key, totalM: 0, totalNote: "", fit: null, lines, residual });

  it("reformulates sections; an unclassified line is left out of both sides and listed", () => {
    const sections = [
      section("ca", [l("cash", 100, "financial"), l("receivables", 50, "operating")]),
      section("cl", [l("payables", 30, "operating"), l("currentDebt", 10, "financial")]),
      section("nca", [l("ppe", 200, "operating"), l("lti", 20, "financial")], { ...l("ncaResidual", 7, undefined, "needs_mapping") }),
      section("ncl", [l("ltDebt", 100, "financial"), l("otherNcl", 40, "operating")]),
    ];
    // Equity = assets − liabilities = (150 + 227) − (40 + 140) = 197.
    const bs = reformulateBalanceSheet({ sections, equityM: 197, revenueM: 1000, operatingCashPct: 0.05, leasePvM: 0 });
    expect(bs.operatingCashM).toBe(50);
    expect(bs.nowcM).toBe(50 + 50 - 30);
    expect(bs.noltaM).toBe(200 - 40);
    expect(bs.netDebtM).toBe(10 + 100 - 50 - 20);
    expect(bs.tieOut.differenceM).toBe(bs.noaM - bs.totalCapitalM);
    expect(bs.tieOut.differenceM).toBe(-7);
    expect(bs.tieOut.ok).toBe(false);
    expect(bs.tieOut.unclassified.map((x) => x.key)).toEqual(["ncaResidual"]);

    const classified = sections.map((s) => (s.key === "nca" ? { ...s, residual: { ...s.residual!, side: "operating" as const, status: "derived" as const } } : s));
    const bs2 = reformulateBalanceSheet({ sections: classified, equityM: 197, revenueM: 1000, operatingCashPct: 0.05, leasePvM: 12 });
    expect(bs2.tieOut.ok).toBe(true);
    expect(bs2.leaseAssetM).toBe(12);
    expect(bs2.leaseLiabilityM).toBe(12);
  });
});

describe("operating leases", () => {
  const NOTE_12 = [76.741, 66.242, 34.07, 26.793, 9.988, 27.477];

  it("NVIDIA FY2015 Note 12 at 5.07%, thereafter over 3 years = the reference lease PV", () => {
    const pv = leasePV(NOTE_12, 0.0507, 3);
    expect(pv.rows).toHaveLength(8);
    expect(pv.rows.slice(5).every((r) => r.spread && Math.abs(r.paymentM - 27.477 / 3) < 1e-9)).toBe(true);
    expect(pv.pvM).toBeCloseTo(STEP4_REFERENCE.NVDA2015.adjusted.lease_PV, 2);
    expect(impliedLeaseInterest(0.0507, pv.pvM)).toBeCloseTo(STEP4_REFERENCE.NVDA2015.adjusted.lease_implied_interest, 2);
  });

  it("each payment is discounted at the end of its year; more years for thereafter lowers the PV", () => {
    const one = leasePV([110, 0, 0, 0, 0, 0], 0.1, 3);
    expect(one.pvM).toBeCloseTo(100, 9);
    expect(leasePV(NOTE_12, 0.0507, 5).pvM).toBeLessThan(leasePV(NOTE_12, 0.0507, 3).pvM);
    expect(leasePV([0, 0, 0, 0, 0, 30], 0, 3).pvM).toBeCloseTo(30, 9);
  });

  it("the regime: the step-3 lease rule first, then XBRL lease lines, then the date (flagged)", () => {
    expect(leaseRegimeFor(["lease-asc840"], false, "asc840").regime).toBe("asc840");
    expect(leaseRegimeFor([null, "lease-asc842"], false, "asc840")).toMatchObject({ regime: "asc842", basis: "step 3 lease rule" });
    expect(leaseRegimeFor([], true, "asc842")).toMatchObject({ regime: "asc842", basis: "XBRL lease lines" });
    expect(leaseRegimeFor([], false, "asc840")).toMatchObject({ regime: "asc840", basis: "date only" });
  });
});

describe("NOPAT, top-down and bottom-up", () => {
  // NVIDIA FY2015 (XBRL, M$) with the reference's adjusted items.
  const nvda: NopatInput = {
    operatingIncomeM: 758.989,
    interestExpenseM: 46.133,
    interestIncomeM: 28.09,
    otherNonopM: 13.89,
    pretaxM: 754.836,
    taxM: 124.249,
    netIncomeM: 630.587,
    afterTaxItemsM: 0,
    adjustmentsM: 37.355 - 16.549 + 59.4 - 32.4,
    reclassifiedTaxM: 0,
    leaseInterestM: 10.731,
    nonOperatingOut: true,
    taxMode: "effective",
    statutoryRate: 0.35,
    taxRateOverride: null,
  };

  it("effective rate: top-down = (OI ± adjustments + lease interest) × (1 − t) = bottom-up", () => {
    const n = computeNopat(nvda);
    expect(n.taxRate).toBeCloseTo(124.249 / 754.836, 9);
    expect(n.topDownM).toBeCloseTo((758.989 + nvda.adjustmentsM + 10.731) * (1 - n.taxRate), 9);
    expect(n.bottomUpM).toBeCloseTo(n.topDownM, 9);
    expect(n.topDownM).toBeCloseTo(STEP4_REFERENCE.NVDA2015.adjusted.NOPAT, 0);
  });

  it("statutory rate (tax-shield form): top-down = bottom-up", () => {
    const n = computeNopat({ ...nvda, taxMode: "statutory" });
    expect(n.taxRate).toBe(0.35);
    expect(n.checkM).toBeCloseTo(0, 9);
    expect(n.operatingTaxesM).toBeCloseTo(124.249 + 0.35 * n.nonOperatingTotalM, 9);
  });

  it("the analyst's own rate replaces the mode's", () => {
    expect(computeNopat({ ...nvda, taxRateOverride: 0.2 }).taxRate).toBe(0.2);
  });

  it("basic: NOPAT = net income + after-tax net interest", () => {
    const n = computeNopat({ ...nvda, adjustmentsM: 0, leaseInterestM: 0, nonOperatingOut: false });
    expect(n.topDownM).toBeCloseTo(630.587 + (46.133 - 28.09) * (1 - n.taxRate), 9);
    expect(n.checkM).toBeCloseTo(0, 9);
  });

  // Apple FY2024: the State Aid charge (10,246 M$ in the tax Note; the item reads $10.2 billion) leaves income tax.
  const aapl: NopatInput = {
    operatingIncomeM: 123216,
    interestExpenseM: 0,
    interestIncomeM: 0,
    otherNonopM: 269,
    pretaxM: 123485,
    taxM: 29749,
    netIncomeM: 93736,
    afterTaxItemsM: 0,
    adjustmentsM: 0,
    reclassifiedTaxM: 10246,
    leaseInterestM: 0,
    nonOperatingOut: true,
    taxMode: "effective",
    statutoryRate: 0.21,
    taxRateOverride: null,
  };

  it("a reclassified tax item changes the rate, not operating income (Apple FY2024: 15.8%)", () => {
    expect(effectiveTaxRate(29749, 10246, 123485)).toBeCloseTo(0.158, 3);
    const n = computeNopat(aapl);
    expect(n.adjustedOperatingIncomeM).toBe(123216);
    expect(n.topDownM).toBeCloseTo(123216 * (1 - n.taxRate), 6);
  });

  it("Apple FY2024: top-down = bottom-up (with R) at the effective and the statutory rate", () => {
    for (const taxMode of ["effective", "statutory"] as const) {
      const n = computeNopat({ ...aapl, taxMode });
      expect(n.bottomUpM).toBeCloseTo(n.topDownM, 6);
      // Without adding R back, bottom-up would be short by exactly R.
      expect(n.bottomUpM - (93736 + n.afterTaxNonOperatingM)).toBeCloseTo(10246, 6);
    }
  });
});
