// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it } from "vitest";
import { analystRun } from "../../test/demoRuns";
import aaplRun from "../../test/fixtures/demo-runs-v4/aapl-fy2024.json";
import nvdaRun from "../../test/fixtures/demo-runs-v4/nvda-fy2015.json";
import symcRun from "../../test/fixtures/demo-runs-v4/symc-fy2015.json";
import aapl from "../../test/fixtures/xbrl/aapl-fy2024.json";
import nvda from "../../test/fixtures/xbrl/nvda-fy2015.json";
import sbux from "../../test/fixtures/xbrl/sbux-fy2024.json";
import symc from "../../test/fixtures/xbrl/symc-fy2015.json";
import { settledRowsFrom } from "../finance/adjustments";
import type { FactSet } from "../finance/facts";
import { mapStatements } from "../finance/mapping";
import { computeReformulation } from "../finance/reformulation";
import type { StoredRun } from "../runFile";
import { REFERENCE_ASSUMPTIONS, assumptionEntry, reformulateState } from "./decisions";
import { dataDefaults, impliedCostOfDebt, previewAssumption, thereafterYears, totalDebtM, type FredRate } from "./defaults";

// The demo runs with the items outside the reference set decided as an analyst would (test/demoRuns.ts).
const runOf = analystRun;
function defaultsOf(facts: unknown, run: StoredRun | null, fred: FredRate | null = null) {
  const set = facts as FactSet;
  const rows = run ? settledRowsFrom(run) : [];
  const r = computeReformulation(set, rows, REFERENCE_ASSUMPTIONS);
  return dataDefaults({ facts: set, current: mapStatements(set, "current")!, prior: mapStatements(set, "prior"), regime: r.current.lease.regime.regime, capitalise: !!r.items.capitalise, fred });
}

describe("data-driven defaults", () => {
  it("NVIDIA FY2015: lease rate = implied cost of debt (interest expense / average debt incl. capital leases); thereafter 3 years", () => {
    const cur = mapStatements(nvda as FactSet, "current")!;
    const pri = mapStatements(nvda as FactSet, "prior")!;
    expect(totalDebtM(cur)).toBeCloseTo(1384.342 + 3.414 + 14.086, 6);
    expect(totalDebtM(pri)).toBeCloseTo(1356.375 + 2.917 + 17.5, 6);
    const d = defaultsOf(nvda, runOf(nvdaRun));
    expect(d.assumptions.leaseRate).toBeCloseTo(46.133 / ((1401.842 + 1376.792) / 2), 9);
    expect(d.meta.leaseRate).toMatchObject({ pill: "from the 10-K · pre-tax cost of debt (Damodaran)", calc: "interest expense / average debt: 46.1 / avg(1,401.8; 1,376.8) = 3.32%", sourceId: "damodaranLeases" });
    expect(d.assumptions.thereafterYears).toBe(3);
    expect(d.meta.thereafterYears!.calc).toBe("27.5 / 10.0 = 2.75 → 3 years");
    expect(d.meta.taxMode).toMatchObject({ pill: "from the 10-K", calc: "124.2 / 754.8 = 16.5%" });
    expect(d.assumptions.operatingCashPct).toBe(0.02);
    expect(d.meta.operatingCashPct).toMatchObject({ pill: "Mauboussin & Callahan, 2022", sourceId: "mauboussin2022" });
    expect(d.meta.nonOperatingOut).toMatchObject({ pill: "Mauboussin & Callahan, 2022", sourceId: "mauboussin2022" });
    expect(d.meta.thereafterYears!.sourceId).toBe("damodaranSession7");
    expect(d.leaseRateNeeded).toBe(false);
    expect(d.wantsFred).toBe(false);
  });

  it("Symantec FY2015: 79 / avg(2,096; 2,095) ≈ 3.77%; thereafter ceil(85 / 42) = 3", () => {
    const d = defaultsOf(symc, runOf(symcRun));
    expect(d.assumptions.leaseRate).toBeCloseTo(79 / ((2096 + 2095) / 2), 9);
    expect(d.assumptions.thereafterYears).toBe(3);
  });

  it("Apple FY2024 (ASC 842): no disclosed lease rate, no interest expense → the 10-year Treasury (FRED, else the stored value)", () => {
    const d = defaultsOf(aapl, runOf(aaplRun));
    expect(d.meta.thereafterYears).toBeUndefined();
    expect(d.disclosedLeaseRate).toBeNull();
    expect(d).toMatchObject({ leaseRateNeeded: false, wantsFred: true, assumptions: { leaseRate: 0.0375 } });
    expect(d.meta.leaseRate).toMatchObject({ pill: "Mauboussin & Callahan, 2022", sourceId: "mauboussin2022" });
    expect(d.meta.leaseRate!.calc).toContain("(stored value, retrieved 2026-10-27)");
    const f = defaultsOf(aapl, runOf(aaplRun), { rate: 0.0375, date: "2024-09-27" });
    expect(f).toMatchObject({ leaseRateNeeded: false, wantsFred: false, assumptions: { leaseRate: 0.0375 } });
    expect(f.meta.leaseRate).toMatchObject({ pill: "Mauboussin & Callahan, 2022" });
    expect(f.meta.leaseRate!.calc).toBe("10-year Treasury (DGS10) on 2024-09-27: 3.75%; average operating-lease liability avg(11,534.0; 11,818.0) = 11,676.0; 3.75% × 11,676.0 = 437.8 M$");
  });

  it("Starbucks FY2024 (ASC 842): the disclosed weighted-average discount rate × the average operating-lease liability", () => {
    const d = defaultsOf(sbux, null);
    expect(d.disclosedLeaseRate).toBeCloseTo(0.034, 9);
    expect(d.assumptions.leaseRate).toBeCloseTo(0.034, 9);
    expect(d.meta.leaseRate).toMatchObject({ pill: "Mauboussin & Callahan, 2022", sourceId: "mauboussin2022" });
    expect(d.meta.leaseRate!.calc).toBe("OperatingLeaseWeightedAverageDiscountRatePercent (2024-09-29) 3.40%; average operating-lease liability avg(10,234.7; 9,200.1) = 9,717.4; 3.40% × 9,717.4 = 330.4 M$");
    expect(d.leaseRateNeeded).toBe(false);
  });

  it("no interest expense or no debt → FRED 10-year Treasury; without FRED → rate needed", () => {
    const set = { ...(nvda as FactSet), facts: (nvda as FactSet).facts.filter((f) => f.tag !== "InterestExpense" && f.tag !== "InterestExpenseDebt") };
    // The fixture keeps the leases capitalised (NVIDIA's lease item); only the interest line is gone.
    const withFred = defaultsOf(set, runOf(nvdaRun), { rate: 0.018, date: "2015-01-23" });
    expect(withFred.assumptions.leaseRate).toBe(0.018);
    expect(withFred.meta.leaseRate).toMatchObject({ pill: "market rate (FRED DGS10)", calc: "10-year Treasury (DGS10) on 2015-01-23: 1.80%" });
    // Without the FRED route: the stored DGS10 value (data/market/dgs10.json), and the route is still asked.
    const offline = defaultsOf(set, runOf(nvdaRun), null);
    expect(offline).toMatchObject({ leaseRateNeeded: false, wantsFred: true, assumptions: { leaseRate: 0.0181 } });
    expect(offline.meta.leaseRate!.calc).toBe("10-year Treasury (DGS10) on 2015-01-23: 1.81% (stored value, retrieved 2026-10-27)");
  });

  it("impliedCostOfDebt and thereafterYears edge cases", () => {
    const cur = mapStatements(nvda as FactSet, "current")!;
    expect(impliedCostOfDebt(cur, null)!.calc).toBe("46.1 / 1,401.8 = 3.29%");
    expect(thereafterYears(null)).toBeNull();
    expect(thereafterYears([10, 10, 10, 10, 10, 0])).toBeNull();
    expect(thereafterYears([10, 10, 10, 8, 0, 20])).toEqual({ years: 3, calc: "20.0 / 8.0 = 2.50 → 3 years" });
    expect(thereafterYears([0, 0, 0, 0, 0, 20])!.years).toBe(1);
    expect(thereafterYears([10, 10, 10, 10, 10, 10])!.years).toBe(1);
  });
});

describe("the defaults on the desk", () => {
  it("NVIDIA: the defaults move NOPAT and NOA against the reference assumptions; the journal still overrides them", () => {
    const run = runOf(nvdaRun);
    const d = defaultsOf(nvda, run);
    const rows = settledRowsFrom(run);
    const withDefaults = computeReformulation(nvda as FactSet, rows, reformulateState(run.journal, d.assumptions).assumptions);
    const withReference = computeReformulation(nvda as FactSet, rows, reformulateState(run.journal, REFERENCE_ASSUMPTIONS).assumptions);
    expect(withDefaults.current.lease.pv!.pvM).toBeGreaterThan(withReference.current.lease.pv!.pvM);
    expect(withDefaults.current.lease.interestM).toBeLessThan(withReference.current.lease.interestM);
    const e = assumptionEntry(run.journal, "leaseRate", 0.0507, { reason: "Compare with the reference", base: d.assumptions });
    expect(e.assumption).toMatchObject({ from: d.assumptions.leaseRate, to: 0.0507 });
    expect(reformulateState([...run.journal, e], d.assumptions).assumptions.leaseRate).toBe(0.0507);
  });

  it("the preview equals computeReformulation with the candidate value, nothing saved", () => {
    const run = runOf(nvdaRun);
    const rows = settledRowsFrom(run);
    const st = reformulateState(run.journal, REFERENCE_ASSUMPTIONS);
    const p = previewAssumption(nvda as FactSet, rows, st.assumptions, st.choices, "leaseRate", 0.06);
    const direct = computeReformulation(nvda as FactSet, rows, { ...st.assumptions, leaseRate: 0.06 }, st.choices);
    expect(p.current.nopat.topDownM).toBe(direct.current.nopat.topDownM);
    expect(p.current.bs.noaM).toBe(direct.current.bs.noaM);
    expect(reformulateState(run.journal, REFERENCE_ASSUMPTIONS).assumptions.leaseRate).toBe(0.0507);
  });
});
