// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it } from "vitest";
import { companyRoics, sicClass, statutoryRateFor, universeFile, universeTags, type FrameRow } from "./universeBuild";

const row = (cik: number, val: number, loc = "US-CA"): FrameRow => ({ cik, entityName: `Co ${cik}`, loc, val, accn: "a", end: "2024-12-31" });
const M = 1e6;

describe("the reported-basis ROIC of the universe", () => {
  it("operating income × (1 − statutory rate) ÷ (equity + debt − cash − securities)", () => {
    const frames = {
      OperatingIncomeLoss: [row(1, 100 * M)],
      StockholdersEquity: [row(1, 300 * M)],
      LongTermDebt: [row(1, 200 * M)],
      LongTermDebtNoncurrent: [row(1, 999 * M)],
      ShortTermBorrowings: [row(1, 50 * M)],
      CashAndCashEquivalentsAtCarryingValue: [row(1, 40 * M)],
      MarketableSecuritiesCurrent: [row(1, 10 * M)],
      ShortTermInvestments: [row(1, 10 * M)],
    };
    // 2014: 35%. IC = 300 + 200 + 50 − 40 − 10 = 500 (LongTermDebt wins over its parts; securities counted once).
    expect(companyRoics(2014, frames).numeric).toEqual([{ cik: 1, name: "Co 1", roic: (100 * 0.65) / 500, icM: 500 }]);
    // Without LongTermDebt, its two parts add up.
    const parts = { ...frames, LongTermDebt: [], LongTermDebtNoncurrent: [row(1, 150 * M)], LongTermDebtCurrent: [row(1, 50 * M)] };
    expect(companyRoics(2014, parts).numeric[0].icM).toBe(500);
  });

  it("from 2019 (ASC 842) operating lease liabilities count as debt; 21% from 2018", () => {
    expect(statutoryRateFor(2017)).toBe(0.35);
    expect(statutoryRateFor(2018)).toBe(0.21);
    expect(universeTags(2018).leases).toBeUndefined();
    expect(universeTags(2019).leases).toEqual(["OperatingLeaseLiability"]);
    const frames = { OperatingIncomeLoss: [row(1, 100 * M)], StockholdersEquity: [row(1, 400 * M)], CashAndCashEquivalentsAtCarryingValue: [row(1, 0)], OperatingLeaseLiabilityCurrent: [row(1, 20 * M)], OperatingLeaseLiabilityNoncurrent: [row(1, 80 * M)] };
    expect(companyRoics(2024, frames).numeric[0]).toMatchObject({ icM: 500, roic: (100 * 0.79) / 500 });
    expect(companyRoics(2018, frames).numeric[0].icM).toBe(400);
  });

  it("counts every exclusion: non-US, missing data, invested capital ≤ 0 or under 10 M$", () => {
    const frames = {
      OperatingIncomeLoss: [row(1, M, "CA-ON"), row(2, M), row(3, M), row(4, M), row(5, M), { cik: 6, entityName: "Co 6", val: M, accn: "a", end: "2014-12-31" }],
      StockholdersEquity: [row(3, -5 * M), row(4, 5 * M), row(5, 50 * M)],
      CashAndCashEquivalentsAtCarryingValue: [row(3, 0), row(4, 0), row(5, 0)],
    };
    const b = companyRoics(2014, frames);
    expect(b.exclusions).toEqual({ nonUS: 2, missingData: 1, icNonPositive: 1, icBelowFloor: 1, nonFinite: 0 });
    expect(b.numeric.map((c) => c.cik)).toEqual([5]);
    expect(b.candidates).toBe(6);
  });
});

describe("the snapshot", () => {
  it("excludes banks, insurers, real estate, REITs, blank checks and companies without a SIC; cut-offs of the rest", () => {
    expect(["6021", "6311", "6798", "6500", "6770", "3674", "", null].map(sicClass)).toEqual(["financial", "financial", "realEstate", "realEstate", "spac", "operating", "none", "none"]);
    const numeric = [0.01, 0.05, 0.1, 0.2, 0.3, 2].map((roic, i) => ({ cik: i + 1, name: "", roic, icM: 100 }));
    const sic: Record<number, string | null> = { 1: "3674", 2: "6021", 3: "6798", 4: "6770", 5: null, 6: "7372" };
    const f = universeFile(2014, { candidates: 9, numeric, exclusions: { nonUS: 3 } }, (c) => sic[c], "2026-11-01");
    expect(f.exclusions).toMatchObject({ nonUS: 3, financial: 1, realEstate: 1, spac: 1, noSic: 1 });
    expect(f.universe).toEqual({ candidates: 9, kept: 2 });
    expect(f.extremeAbs100).toBe(1);
    expect(f.cutoffs.map((c) => +c.toFixed(4))).toEqual([0.408, 0.806, 1.204, 1.602]);
    expect(f).toMatchObject({ frame: "CY2014", year: 2014, taxRate: 0.35, retrieved: "2026-11-01" });
    expect(f.method).toContain("approximation for fiscal years not ending in December");
  });
});
