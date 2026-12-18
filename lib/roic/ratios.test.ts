import { describe, expect, it } from "vitest";
import aaplRun from "../../test/fixtures/demo-runs-v4/aapl-fy2024.json";
import nvdaRun from "../../test/fixtures/demo-runs-v4/nvda-fy2015.json";
import aapl from "../../test/fixtures/xbrl/aapl-fy2024.json";
import nvda from "../../test/fixtures/xbrl/nvda-fy2015.json";
import sbux from "../../test/fixtures/xbrl/sbux-fy2024.json";
import { analystRun } from "../../test/demoRuns";
import { settledRowsFrom } from "../finance/adjustments";
import type { FactSet } from "../finance/facts";
import { computeReformulation, type PeriodResult } from "../finance/reformulation";
import { REFERENCE_ASSUMPTIONS, reformulateState } from "../reformulate/decisions";
import { balancesFor, computeRatios, computeRoicRatios, valueOf, type Ratio } from "./ratios";

/** A period with only what the ratios read; the identity holds when noa = netDebt + equity. */
function period(o: { sales?: number; ni: number; nopat: number; noa: number; netDebt: number; equity: number; afterTaxInterest?: number; leaseInterest?: number; t?: number; interestLine?: boolean }): PeriodResult {
  return {
    period: "current",
    end: "2024-12-31",
    statements: {
      revenue: { valueM: o.sales ?? 1000 },
      netIncome: { valueM: o.ni },
      equityReason: "buybacks",
      nonop: o.interestLine === false ? [] : [{ key: "interestExpense", valueM: 10 }],
    },
    nopat: { topDownM: o.nopat, afterTaxInterestM: o.afterTaxInterest ?? 0, taxRate: o.t ?? 0.25 },
    lease: { interestM: o.leaseInterest ?? 0 },
    bs: { noaM: o.noa, netDebtM: o.netDebt, equityM: o.equity },
  } as unknown as PeriodResult;
}

const ratios = (p: PeriodResult, ta = 2000) => computeRatios(p, balancesFor(p, null, ta, null, "ending"));
const v = (r: Ratio) => valueOf(r);
const nmText = (r: Ratio) => (r.ok ? "" : r.nm);

describe("alternative DuPont", () => {
  it("ROE = ROIC + spread × leverage − one-off and other items / equity, each term shown", () => {
    // NOPAT 120 = NI 90 + financing 15 (net interest 12 + lease 4 × 0.75) + one-off 15.
    const s = ratios(period({ ni: 90, nopat: 120, noa: 800, netDebt: 300, equity: 500, afterTaxInterest: 12, leaseInterest: 4 }));
    expect(s.nfe).toMatchObject({ afterTaxNetInterestM: 12, afterTaxLeaseInterestM: 3, financingM: 15, totalM: 30, oneOffOtherM: 15 });
    expect(v(s.alternative.roic)).toBeCloseTo(0.15, 12);
    expect(v(s.alternative.netInterestCost)).toBeCloseTo(15 / 300, 12);
    expect(v(s.alternative.spread)).toBeCloseTo(0.15 - 0.05, 12);
    expect(v(s.alternative.netFinancialLeverage)).toBeCloseTo(0.6, 12);
    expect(v(s.roeTerms.spreadTimesLeverage)).toBeCloseTo(0.1 * 0.6, 12);
    expect(v(s.roeTerms.oneOffOtherOverEquity)).toBeCloseTo(15 / 500, 12);
    expect(v(s.roeTerms.roe)).toBeCloseTo(90 / 500, 12);
    expect(v(s.roeTerms.residual)).toBeCloseTo(0, 12);
    expect(v(s.alternative.nopatMargin)! * v(s.alternative.operatingAssetTurnover)!).toBeCloseTo(v(s.alternative.roic)!, 12);
  });

  it("a gap between NOA and net debt + equity shows as the residual, never plugged", () => {
    const s = ratios(period({ ni: 90, nopat: 120, noa: 810, netDebt: 300, equity: 500, afterTaxInterest: 30 }));
    expect(v(s.roeTerms.residual)).not.toBeCloseTo(0, 4);
  });

  it("net cash: the rate is the return on the net financial assets; leverage is negative and the identity still holds", () => {
    const s = ratios(period({ ni: 105, nopat: 100, noa: 600, netDebt: -400, equity: 1000, afterTaxInterest: -5 }));
    expect(s.alternative.netCash).toBe(true);
    // 5 M$ of net interest income on 400 M$ of net financial assets: +1.25% earned, as financing / net debt.
    expect(v(s.alternative.netInterestCost)).toBeCloseTo(-5 / -400, 12);
    expect(v(s.alternative.netFinancialLeverage)).toBeCloseTo(-0.4, 12);
    expect(v(s.roeTerms.residual)).toBeCloseTo(0, 12);
  });

  it("net debt close to zero: net interest cost and spread n/m; spread × leverage still computed from its parts", () => {
    const s = ratios(period({ ni: 95, nopat: 100, noa: 1000, netDebt: 2, equity: 998, afterTaxInterest: 5 }));
    expect(nmText(s.alternative.netInterestCost)).toContain("close to zero");
    expect(s.alternative.spread.ok).toBe(false);
    expect(v(s.roeTerms.spreadTimesLeverage)).toBeCloseTo((0.1 * 2 - 5) / 998, 12);
    expect(v(s.roeTerms.residual)).toBeCloseTo(0, 12);
  });

  it("negative NOA: ROIC, turnover and economic ratios n/m with the reason", () => {
    const s = ratios(period({ ni: 50, nopat: 60, noa: -200, netDebt: -700, equity: 500, afterTaxInterest: -2 }));
    expect(nmText(s.alternative.roic)).toContain("Net operating assets are zero or negative");
    expect(s.alternative.operatingAssetTurnover.ok).toBe(false);
    expect(s.alternative.spread.ok).toBe(false);
    expect(s.roeTerms.roe.ok).toBe(false);
    // ROE on equity is still meaningful.
    expect(v(s.traditional.roe)).toBeCloseTo(0.1, 12);
  });

  it("negative equity: ROE, leverage and net financial leverage n/m with the reason; ROIC and spread kept", () => {
    const s = ratios(period({ ni: 80, nopat: 100, noa: 1000, netDebt: 1200, equity: -200, afterTaxInterest: 20 }));
    for (const r of [s.traditional.roe, s.traditional.leverage, s.alternative.netFinancialLeverage, s.roeTerms.roe]) expect(nmText(r)).toContain("Equity is zero or negative (share buybacks");
    expect(s.roeTerms.residual.ok).toBe(false);
    expect(v(s.alternative.roic)).toBeCloseTo(0.1, 12);
    expect(v(s.alternative.spread)).toBeCloseTo(0.1 - 20 / 1200, 12);
  });

  it("no interest line reported: the rate on net debt is n/m (not 0%)", () => {
    const s = ratios(period({ ni: 100, nopat: 110, noa: 500, netDebt: -300, equity: 800, interestLine: false }));
    expect(nmText(s.alternative.netInterestCost)).toContain("No interest income or expense");
    expect(v(s.roeTerms.residual)).toBeCloseTo(0, 12);
  });

  it("no revenue or no total assets: margins and turnover n/m", () => {
    const s = computeRatios(period({ sales: 0, ni: 1, nopat: 1, noa: 10, netDebt: 0, equity: 10 }), balancesFor(period({ ni: 1, nopat: 1, noa: 10, netDebt: 0, equity: 10 }), null, null, null, "ending"));
    expect(s.alternative.nopatMargin.ok).toBe(false);
    expect(nmText(s.traditional.roa)).toContain("Total assets");
  });
});

describe("traditional DuPont", () => {
  it("net margin × asset turnover = ROA; × leverage = ROE", () => {
    const s = ratios(period({ ni: 90, nopat: 120, noa: 800, netDebt: 300, equity: 500 }), 1500);
    const t = s.traditional;
    expect(v(t.netMargin)! * v(t.assetTurnover)!).toBeCloseTo(v(t.roa)!, 12);
    expect(v(t.roa)! * v(t.leverage)!).toBeCloseTo(v(t.roe)!, 12);
  });
});

describe("balance basis", () => {
  const cur = period({ ni: 90, nopat: 120, noa: 800, netDebt: 300, equity: 500 });
  const pri = period({ ni: 80, nopat: 100, noa: 600, netDebt: 100, equity: 500 });

  it("average: the mean of the two year-ends, on every balance", () => {
    const b = balancesFor(cur, pri, 1500, 1300, "average");
    expect(b).toMatchObject({ basis: "average", fallback: null, noaM: 700, netDebtM: 200, equityM: 500, totalAssetsM: 1400 });
    expect(v(computeRatios(cur, b).alternative.roic)).toBeCloseTo(120 / 700, 12);
  });

  it("average without the year-end before: ending balances, said so", () => {
    const b = balancesFor(cur, null, 1500, null, "average");
    expect(b.basis).toBe("ending");
    expect(b.fallback).toContain("ending balances are shown");
  });

  it("on a run: the prior year falls back to ending; the current year averages the two step-4 years", () => {
    const run = analystRun(nvdaRun);
    const st = reformulateState(run.journal, REFERENCE_ASSUMPTIONS);
    const r = computeReformulation(nvda as unknown as FactSet, settledRowsFrom(run), st.assumptions, st.choices);
    const avg = computeRoicRatios(r, nvda as unknown as FactSet, "average");
    expect(avg.economic.current.balances.noaM).toBeCloseTo((r.current.bs.noaM + r.prior!.bs.noaM) / 2, 9);
    expect(avg.economic.prior!.balances.fallback).toContain("year-end before");
  });
});

describe("real filings", () => {
  it("Starbucks FY2024 (negative equity): ROE n/m with the buyback reason; ROIC and spread computed", () => {
    const r = computeReformulation(sbux as unknown as FactSet, [], REFERENCE_ASSUMPTIONS);
    const s = computeRoicRatios(r, sbux as unknown as FactSet).economic.current;
    expect(r.current.bs.equityM).toBeLessThan(0);
    expect(nmText(s.traditional.roe)).toContain("share buybacks");
    expect(s.alternative.roic.ok).toBe(true);
    expect(s.alternative.spread.ok).toBe(true);
  });

  it("Apple FY2024: interest is inside other income; financing is the ASC 842 lease interest only; the State Aid charge is one-off, not financing", () => {
    const run = analystRun(aaplRun);
    const st = reformulateState(run.journal, REFERENCE_ASSUMPTIONS);
    const ratiosAt = (leaseRate: number) => {
      const r = computeReformulation(aapl as unknown as FactSet, settledRowsFrom(run), { ...st.assumptions, leaseRate }, st.choices);
      return { r, s: computeRoicRatios(r, aapl as unknown as FactSet).economic.current };
    };
    const { r, s } = ratiosAt(0.0507);
    expect(s.nfe.financingM).toBeCloseTo(r.current.lease.interestM * (1 - r.current.nopat.taxRate), 9);
    // Net debt nets Apple's debt and securities, whose interest is inside other income: a rate would mislead.
    expect(s.alternative.netInterestCost.ok ? "" : s.alternative.netInterestCost.nm).toContain("only the lease interest is measured");
    expect(s.nfe.oneOffOtherM).toBeGreaterThan(9000);
    expect(v(s.roeTerms.residual)).toBeCloseTo(0, 6);
    expect(ratiosAt(0).s.nfe.financingM).toBe(0);
  });

  it("Starbucks FY2024 (ASC 842): the lease interest (3.4% × average liability) is financing; NOA unchanged", () => {
    const base = computeReformulation(sbux as unknown as FactSet, [], { ...REFERENCE_ASSUMPTIONS, leaseRate: 0 });
    const r = computeReformulation(sbux as unknown as FactSet, [], { ...REFERENCE_ASSUMPTIONS, leaseRate: 0.034 });
    expect(r.current.lease.interestM).toBeCloseTo(0.034 * 9717.4, 6);
    expect(r.current.bs.noaM).toBe(base.current.bs.noaM);
    const s = computeRoicRatios(r, sbux as unknown as FactSet).economic.current;
    expect(s.nfe.afterTaxLeaseInterestM).toBeCloseTo(0.034 * 9717.4 * (1 - r.current.nopat.taxRate), 6);
    expect(s.nfe.oneOffOtherM).toBeCloseTo(0, 6);
  });
});
