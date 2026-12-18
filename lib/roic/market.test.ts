// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it } from "vitest";
import { industryForSic, SIC_RULES } from "./industryMap";
import { BETA_FILES, betaFileFor, ERP_SNAPSHOT, erpFor, industryBeta, industryNames, LATEST_BETA_FILE } from "./market";

describe("equity risk premium by date", () => {
  it("the latest year-end value strictly before the fiscal-year end", () => {
    expect(erpFor("2015-01-25")).toMatchObject({ year: 2014, asOf: "2014-12-31", erpFcfe: 0.0578 });
    expect(erpFor("2015-04-03")!.year).toBe(2014);
    expect(erpFor("2024-09-28")).toMatchObject({ year: 2023, erpFcfe: 0.046 });
    expect(erpFor("2024-09-28")!.calc).toBe("Damodaran implied ERP (FCFE) at 31 Dec 2023, the latest before the fiscal-year end (28 Sept 2024): 4.60%");
  });

  it("a fiscal year ending on 31 December takes the previous year end, not its own (published only in January)", () => {
    expect(erpFor("2023-12-31")!.year).toBe(2022);
    expect(erpFor("2024-01-01")!.year).toBe(2023);
  });

  it("before the series starts: none", () => {
    expect(erpFor("1960-06-30")).toBeNull();
  });

  it("the snapshot is dated and sourced", () => {
    expect(ERP_SNAPSHOT.url).toBe("https://pages.stern.nyu.edu/~adamodar/New_Home_Page/datafile/histimpl.html");
    expect(ERP_SNAPSHOT.retrieved).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("industry beta files", () => {
  it("the January file closest before the fiscal-year end", () => {
    expect(betaFileFor("2015-01-25")).toMatchObject({ file: { dataDate: "2015-01-05" }, fallback: null });
    expect(betaFileFor("2015-04-03").file.dataDate).toBe("2015-01-05");
    expect(betaFileFor("2024-09-28").file.dataDate).toBe("2024-01-05");
    expect(betaFileFor("2026-06-30").file.dataDate).toBe("2026-01-05");
  });

  it("no archive near the fiscal year: the January 2026 file, labelled as such", () => {
    const pick = betaFileFor("2019-12-31");
    expect(pick.file).toBe(LATEST_BETA_FILE);
    expect(pick.fallback).toBe("No archived Damodaran file near 31 Dec 2019: the January 2026 file is used");
    expect(betaFileFor("2014-01-26").fallback).not.toBeNull();
  });

  it("each file is dated by Damodaran's own “Date updated” and carries the cash-corrected unlevered beta", () => {
    for (const f of BETA_FILES) {
      expect(f.label).toBe(`January ${f.dataDate.slice(0, 4)} data`);
      expect(industryBeta(f, "Semiconductor")!.unleveredBetaCash).toBeGreaterThan(0.5);
    }
    expect(industryBeta(BETA_FILES[0], "Semiconductor")!.unleveredBetaCash).toBeCloseTo(1.168, 3);
  });

  it("names Damodaran spelled differently in an earlier file still resolve", () => {
    expect(industryBeta(BETA_FILES[0], "Publishing & Newspapers")).not.toBeNull();
  });

  it("the analyst's list leaves out the market totals", () => {
    expect(industryNames(LATEST_BETA_FILE)).not.toContain("Total Market");
    expect(industryNames(LATEST_BETA_FILE).length).toBeGreaterThan(90);
  });
});

describe("SIC → Damodaran industry", () => {
  it("the reference and demo companies map to one industry", () => {
    expect(industryForSic("3674")).toMatchObject({ status: "mapped", industry: "Semiconductor" });
    expect(industryForSic("7372")).toMatchObject({ status: "mapped", industry: "Software (System & Application)" });
    expect(industryForSic("3571")).toMatchObject({ status: "mapped", industry: "Computers/Peripherals" });
    expect(industryForSic("5810")).toMatchObject({ status: "mapped", industry: "Restaurant/Dining" });
    expect(industryForSic(5812)).toMatchObject({ status: "mapped", industry: "Restaurant/Dining" });
  });

  it("a specific code wins over the range that contains it", () => {
    expect(industryForSic("3714")).toMatchObject({ status: "mapped", industry: "Auto Parts" });
    expect(industryForSic("1531")).toMatchObject({ status: "mapped", industry: "Homebuilding" });
  });

  it("unclear: “Needs choice” with the candidates", () => {
    const m = industryForSic("7370");
    expect(m.status).toBe("needs_choice");
    expect(m.status === "needs_choice" && m.candidates).toContain("Computer Services");
    expect(industryForSic("9999")).toMatchObject({ status: "needs_choice", candidates: [] });
    expect(industryForSic(null)).toMatchObject({ status: "needs_choice", rationale: expect.stringContaining("No SIC") });
  });

  it("every industry in the table exists in the January 2026 file", () => {
    const names = new Set(industryNames(LATEST_BETA_FILE));
    for (const r of SIC_RULES) for (const i of r.industries) expect(names.has(i), i).toBe(true);
  });
});
