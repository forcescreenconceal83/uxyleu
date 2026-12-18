import { describe, expect, it } from "vitest";
import { analystRun } from "../../test/demoRuns";
import nvdaRun from "../../test/fixtures/demo-runs-v4/nvda-fy2015.json";
import symcRun from "../../test/fixtures/demo-runs-v4/symc-fy2015.json";
import nvda from "../../test/fixtures/xbrl/nvda-fy2015.json";
import symc from "../../test/fixtures/xbrl/symc-fy2015.json";
import { changeEntry } from "../classify/decisions";
import type { ClassValue } from "../classify/rules";
import { settledRowsFrom } from "../finance/adjustments";
import type { FactSet } from "../finance/facts";
import { computeReformulation } from "../finance/reformulation";
import { STEP4_REFERENCE } from "../reference/step4-reference";
import { referenceAssumptionsFor, reformulateState } from "../reformulate/decisions";
import type { StoredRun } from "../runFile";
import { computeRoicRatios, valueOf, type Ratio, type RatioSet } from "./ratios";

// Step 5 ratios on the demo runs against the figures the group computed outside the app
// (lib/reference/step4-reference.ts), with the reference assumptions pinned. The reference
// reports net interest cost and spread for the basic reformulation only; for the adjusted one
// it reports the gain from leverage, compared here with spread × leverage − one-off and other
// items / equity.

/** The presenter settles NVIDIA's open item (inventory provisions, 59.4 M$) as an add-back (as in lib/finance/reference.test.ts). */
function settleInventory(run: StoredRun): StoredRun {
  const item = run.items.find((i) => i.label.includes("inventory provisions"))!;
  const value: ClassValue = { operating: "operating", recurring: "non-recurring", treatment: "add back to operating income" };
  run.journal.push(changeEntry({ ...item, status: "validated" }, run.classifications![item.id], run.journal, value, { reason: "Distorts gross margin: added back, as the group decided" }));
  return run;
}

function ratiosOf(refKey: "NVDA2015" | "SYMC2015") {
  const run = refKey === "NVDA2015" ? settleInventory(analystRun(nvdaRun)) : analystRun(symcRun);
  const facts = (refKey === "NVDA2015" ? nvda : symc) as unknown as FactSet;
  const base = referenceAssumptionsFor(refKey);
  const st = reformulateState(run.journal, base);
  const r = computeReformulation(facts, settledRowsFrom(run), st.assumptions, st.choices);
  // The basic reference keeps all cash financial and other income in NOPAT (lib/finance/reference.test.ts).
  const basic = computeReformulation(facts, settledRowsFrom(run), { ...st.assumptions, operatingCashPct: 0, nonOperatingOut: false }, st.choices);
  return { economic: computeRoicRatios(r, facts).economic.current, reported: computeRoicRatios(basic, facts).reported.current };
}

const v = (r: Ratio) => {
  expect(r.ok, r.ok ? "" : r.nm).toBe(true);
  return valueOf(r)!;
};

/** Within 0.5% of the reference, or 0.0005 absolute for small rates (the reference rounds to 4 decimals). */
function near(ours: number, ref: number, what: string) {
  const tol = Math.max(Math.abs(ref) * 0.005, 0.0005);
  expect(Math.abs(ours - ref), `${what}: ${ours.toFixed(4)} vs ${ref}`).toBeLessThanOrEqual(tol);
}

function checkBasic(s: RatioSet, ref: Readonly<Record<string, number>>, key: string) {
  near(v(s.alternative.nopatMargin), ref.NOPAT_margin, `${key} NOPAT margin`);
  near(v(s.alternative.operatingAssetTurnover), ref.op_asset_turnover, `${key} turnover`);
  near(v(s.alternative.roic), ref.ROIC, `${key} ROIC`);
  near(v(s.alternative.netInterestCost), ref.net_interest_cost, `${key} net interest cost`);
  near(v(s.alternative.spread), ref.spread, `${key} spread`);
  near(v(s.alternative.netFinancialLeverage), ref.net_fin_leverage, `${key} net financial leverage`);
  near(v(s.traditional.roe), ref.ROE, `${key} ROE`);
  near(v(s.roeTerms.roe), ref.ROE, `${key} ROE (DuPont)`);
}

function checkAdjusted(s: RatioSet, ref: Readonly<Record<string, number>>, key: string) {
  near(v(s.alternative.nopatMargin), ref.NOPAT_margin, `${key} NOPAT margin`);
  near(v(s.alternative.operatingAssetTurnover), ref.op_asset_turnover, `${key} turnover`);
  near(v(s.alternative.roic), ref.ROIC, `${key} ROIC`);
  near(v(s.traditional.roe), ref.ROE, `${key} ROE`);
  near(v(s.roeTerms.roe), ref.ROE, `${key} ROE (DuPont)`);
  near(v(s.roeTerms.spreadTimesLeverage) - v(s.roeTerms.oneOffOtherOverEquity), ref.gain_from_leverage, `${key} gain from leverage`);
}

describe("step 5 ratios against the reference (FY2015)", () => {
  for (const key of ["NVDA2015", "SYMC2015"] as const) {
    it(`${key}: basic and adjusted ratios, ROE identity`, () => {
      const { economic, reported } = ratiosOf(key);
      checkBasic(reported, STEP4_REFERENCE[key].basic, `${key} basic`);
      checkAdjusted(economic, STEP4_REFERENCE[key].adjusted, `${key} adjusted`);
      for (const s of [economic, reported]) expect(Math.abs(v(s.roeTerms.residual))).toBeLessThan(1e-4);
      // The basic NOPAT is net income + after-tax interest: nothing is one-off.
      expect(reported.nfe.oneOffOtherM).toBeCloseTo(0, 6);
      expect(reported.nfe.financingM).toBeCloseTo(STEP4_REFERENCE[key].basic.after_tax_interest, 1);
      // Adjusted: NOPAT − net income is the reference's after-tax non-operating total, split in two named parts.
      expect(economic.nfe.totalM).toBeCloseTo(STEP4_REFERENCE[key].adjusted.after_tax_nonop, 0);
      expect(economic.nfe.financingM + economic.nfe.oneOffOtherM).toBeCloseTo(economic.nfe.totalM, 9);
    });
  }

  it("NVIDIA FY2015 holds net cash: the financing part is net interest and lease interest only; the one-off items are reported apart", () => {
    const { economic } = ratiosOf("NVDA2015");
    expect(economic.alternative.netCash).toBe(true);
    const t = 0.1646;
    expect(economic.nfe.financingM).toBeCloseTo((18.01 + 10.73) * (1 - t), 0);
    expect(economic.nfe.oneOffOtherM).toBeGreaterThan(0);
    expect(economic.nfe.oneOffOtherM).toBeCloseTo(economic.nfe.totalM - economic.nfe.financingM, 9);
  });
});
