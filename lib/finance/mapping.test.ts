// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it } from "vitest";
import aapl from "../../test/fixtures/xbrl/aapl-fy2024.json";
import nvda from "../../test/fixtures/xbrl/nvda-fy2015.json";
import symc from "../../test/fixtures/xbrl/symc-fy2015.json";
import type { FactSet } from "./facts";
import { findFact, trimFacts, type CompanyFactsJson } from "./facts";
import { fitSection } from "./fit";
import { conversionText, mapStatements, type MappingChoice } from "./mapping";

// Fixtures: EDGAR companyfacts trimmed by trimFacts to the tags step 4 reads
// (public SEC data; NVIDIA 0001045810-15-000036, Symantec 0000849399-15-000007,
// Apple 0000320193-24-000123).
const NVDA = nvda as FactSet;
const SYMC = symc as FactSet;
const AAPL = aapl as FactSet;
const sec = (s: ReturnType<typeof mapStatements>, k: string) => s!.sections.find((x) => x.key === k)!;
const lineOf = (s: ReturnType<typeof mapStatements>, k: string, key: string) => sec(s, k).lines.find((l) => l.key === key);

describe("fit", () => {
  it("prefers the fewest tags (face line over its breakdown) among fits with every anchor", () => {
    const r = fitSection(100, [
      { line: "cash", tag: "Cash", valueM: 40, anchor: true },
      { line: "other", tag: "OtherAssets", valueM: 60 },
      { line: "misc", tag: "Misc", valueM: 45 },
      { line: "dta", tag: "Dta", valueM: 15 },
    ]);
    expect(r.status).toBe("fit");
    expect(r.chosen.map((o) => o.tag)).toEqual(["Cash", "OtherAssets"]);
  });

  it("two different fits of the same size are ambiguous; no fit leaves a residual", () => {
    const amb = fitSection(100, [
      { line: "a", tag: "A", valueM: 60 },
      { line: "b", tag: "B", valueM: 40 },
      { line: "c", tag: "C", valueM: 40 },
    ]);
    expect(amb.status).toBe("ambiguous");
    expect(amb.fits).toHaveLength(2);
    const none = fitSection(100, [{ line: "a", tag: "A", valueM: 60, anchor: true }]);
    expect(none.status).toBe("none");
    expect(none.residualM).toBe(40);
  });

  it("two tags with the same value on one line are the same line", () => {
    const r = fitSection(10, [
      { line: "intangibles", tag: "IntangibleAssetsNetExcludingGoodwill", valueM: 10 },
      { line: "intangibles", tag: "FiniteLivedIntangibleAssetsNet", valueM: 10 },
    ]);
    expect(r.status).toBe("fit");
    expect(r.chosen[0].tag).toBe("IntangibleAssetsNetExcludingGoodwill");
  });
});

describe("statement mapping", () => {
  it("keeps tag, period, unit, accession and shows the conversion", () => {
    const s = mapStatements(NVDA, "current")!;
    expect(s.revenue.valueM).toBeCloseTo(4681.507, 6);
    expect(s.revenue.source).toMatchObject({ tag: "Revenues", start: "2014-01-27", end: "2015-01-25", unit: "USD", accession: "0001045810-15-000036", fromPriorFiling: false });
    expect(s.revenue.source!.conversion).toBe("4,681,507,000 USD → 4,681.5 M$");
    expect(conversionText(6508e6)).toBe("6,508,000,000 USD → 6,508.0 M$");
  });

  it("NVIDIA FY2015: every section fits; the current capital lease is carved out of accrued liabilities", () => {
    const s = mapStatements(NVDA, "current")!;
    expect(s.issues).toEqual([]);
    expect(s.sections.map((x) => x.fit?.status)).toEqual(["fit", "fit", "fit", "fit"]);
    const cap = lineOf(s, "cl", "capLeaseCurrent")!;
    expect(cap).toMatchObject({ status: "carved", carvedFrom: "accrued", side: "financial" });
    expect(cap.valueM).toBeCloseTo(3.414, 6);
    expect(lineOf(s, "cl", "accrued")!.valueM).toBeCloseTo(602.807 - 3.414, 6);
    // No Liabilities tag: the non-current liabilities subtotal is derived, and says so.
    expect(sec(s, "ncl").totalNote).toBe("LiabilitiesAndStockholdersEquity − equity − LiabilitiesCurrent");
    expect(s.nonop.map((l) => l.source?.tag)).toEqual(["InterestExpense", "InvestmentIncomeInterest", "OtherNonoperatingIncomeExpense"]);
    expect(s.statutoryRate.value).toBe(0.35);
    expect(s.leaseSchedule!.payments.map((p) => p.valueM)).toEqual([76.741, 66.242, 34.07, 26.793, 9.988, 27.477]);
  });

  it("NVIDIA FY2014: a fact the FY2015 filing does not repeat comes from the FY2014 10-K", () => {
    const s = mapStatements(NVDA, "prior")!;
    const cap = lineOf(s, "cl", "capLeaseCurrent")!;
    expect(cap.source).toMatchObject({ accession: "0001045810-14-000030", fromPriorFiling: true });
    expect(findFact(NVDA, "CapitalLeaseObligationsCurrent", "current", "instant")?.fact.accn).toBe("0001045810-15-000036");
  });

  it("Symantec FY2015: other tags (SalesRevenueNet, InterestAndDebtExpense, equity incl. NCI) and deferred commissions placed by the fit", () => {
    const s = mapStatements(SYMC, "current")!;
    expect(s.issues).toEqual([]);
    expect(s.revenue.source!.tag).toBe("SalesRevenueNet");
    expect(s.nonop[0].source!.tag).toBe("InterestAndDebtExpense");
    expect(s.equity.source!.tag).toBe("StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest");
    expect(lineOf(s, "ca", "deferredCosts")!.source!.tag).toBe("OtherDeferredCostsNet");
    expect(lineOf(s, "nca", "deferredCostsNoncurrent")!.source!.tag).toBe("DeferredSalesCommission");
  });

  it("Apple FY2024 (ASC 842): lease liabilities carved out of the other liabilities; face line over its breakdown; no interest tag", () => {
    const s = mapStatements(AAPL, "current")!;
    expect(s.issues).toEqual([]);
    expect(lineOf(s, "cl", "opLeaseCurrent")).toMatchObject({ status: "carved", carvedFrom: "otherCl", valueM: 1488 });
    expect(lineOf(s, "ncl", "opLeaseNoncurrent")).toMatchObject({ status: "carved", carvedFrom: "otherNcl", valueM: 10046 });
    expect(lineOf(s, "cl", "commercialPaper")).toMatchObject({ side: "financial", valueM: 9967 });
    expect(lineOf(s, "nca", "otherNca")!.source!.tag).toBe("OtherAssetsNoncurrent");
    expect(s.nonop.find((l) => l.key === "interestExpense")).toMatchObject({ valueM: 0, status: "derived" });
    expect(s.nonop.find((l) => l.key === "otherNonop")!.source!.tag).toBe("NonoperatingIncomeExpense");
    expect(s.leaseSchedule).toBeNull();
  });

  it("a missing tag, or tags that disagree, need mapping; the analyst's choice settles them", () => {
    const drop = (set: FactSet, tag: string): FactSet => ({ ...set, facts: set.facts.filter((f) => f.tag !== tag) });
    const noRevenue = mapStatements(drop(NVDA, "Revenues"), "current")!;
    expect(noRevenue.revenue.status).toBe("needs_mapping");
    expect(noRevenue.issues.some((i) => i.key === "tag:current:revenue" && !i.settled)).toBe(true);

    const clash: FactSet = { ...NVDA, facts: [...NVDA.facts, { ...NVDA.facts.find((f) => f.tag === "Revenues" && f.end === NVDA.periodEnd)!, tag: "SalesRevenueNet", val: 4_600_000_000 }] };
    const amb = mapStatements(clash, "current")!;
    expect(amb.revenue.status).toBe("needs_mapping");
    expect(amb.revenue.candidates!.map((c) => c.tag)).toEqual(["Revenues", "SalesRevenueNet"]);
    const choice: MappingChoice = { kind: "tag", period: "current", line: "revenue", tag: "SalesRevenueNet" };
    const settled = mapStatements(clash, "current", [choice])!;
    expect(settled.revenue.valueM).toBe(4600);
    expect(settled.issues.find((i) => i.key === "tag:current:revenue")!.settled).toBe(true);
  });

  it("a remainder no tag explains is unclassified until the analyst classifies it", () => {
    const set: FactSet = { ...SYMC, facts: SYMC.facts.filter((f) => f.tag !== "OtherDeferredCostsNet") };
    const s = mapStatements(set, "current")!;
    expect(sec(s, "ca").residual).toMatchObject({ valueM: 131, status: "needs_mapping" });
    const fixed = mapStatements(set, "current", [{ kind: "residual", period: "current", section: "ca", side: "operating" }])!;
    expect(sec(fixed, "ca").residual).toMatchObject({ side: "operating", status: "derived" });
  });

  it("trimFacts keeps the run's two years and the prior 10-K", () => {
    const json: CompanyFactsJson = {
      cik: 1,
      facts: {
        "us-gaap": {
          Revenues: {
            units: {
              USD: [
                { start: "2014-01-27", end: "2015-01-25", val: 2e9, accn: "A2", form: "10-K", filed: "2015-03-01" },
                { start: "2013-01-28", end: "2014-01-26", val: 1e9, accn: "A2", form: "10-K", filed: "2015-03-01" },
                { start: "2013-01-28", end: "2014-01-26", val: 1e9, accn: "A1", form: "10-K", filed: "2014-03-01" },
                { start: "2014-10-27", end: "2015-01-25", val: 5e8, accn: "A2", form: "10-K", filed: "2015-03-01" },
              ],
            },
          },
        },
      },
    };
    const set = trimFacts(json, "A2", { url: "u", fetchedAt: "t" });
    expect(set).toMatchObject({ periodEnd: "2015-01-25", priorEnd: "2014-01-26", priorAccession: "A1" });
    expect(set.facts).toHaveLength(3); // the quarter is dropped
  });
});

describe("Starbucks FY2024 (0000829224-24-000057)", () => {
  it("every section fits; equity-method investments follow their income (inside operating income → operating)", async () => {
    const sbux = (await import("../../test/fixtures/xbrl/sbux-fy2024.json")).default as FactSet;
    const s = mapStatements(sbux, "current")!;
    expect(s.issues).toEqual([]);
    expect(s.sections.map((x) => x.fit?.status)).toEqual(["fit", "fit", "fit", "fit"]);
    expect(s.sections.every((x) => !x.residual)).toBe(true);
    expect(lineOf(s, "nca", "equityMethod")).toMatchObject({ side: "operating", valueM: 424.1, note: "operating: its income is reported inside operating income" });
    expect(lineOf(s, "nca", "otherInvestments")).toMatchObject({ side: "financial", valueM: 39.8 });
    expect(lineOf(s, "ncl", "otherNcl")!.source!.tag).toBe("DeferredTaxAndOtherLiabilitiesNoncurrent");
    expect(s.nonop.some((l) => l.key === "equityMethodIncome")).toBe(false);
    expect(s.afterTax).toEqual([]);
  });

  it("net income: ProfitLoss (consolidated) when it differs from NetIncomeLoss by the noncontrolling interest", async () => {
    const sbux = (await import("../../test/fixtures/xbrl/sbux-fy2024.json")).default as FactSet;
    const s = mapStatements(sbux, "current")!;
    expect(s.netIncome.source!.tag).toBe("ProfitLoss");
    expect(s.netIncome.valueM).toBeCloseTo(3762.3, 6);
    expect(s.netIncome.note).toMatch(/noncontrolling interest/);
    expect(s.netIncomeGapM).toBeCloseTo(0, 6);
    expect(s.equity.valueM).toBeCloseTo(-7441.6, 6);
  });

  it("equity-method income below operating income → financial; no income tag → needs mapping, settled by a side choice", async () => {
    const sbux = (await import("../../test/fixtures/xbrl/sbux-fy2024.json")).default as FactSet;
    const noIncome: FactSet = { ...sbux, facts: sbux.facts.filter((f) => f.tag !== "IncomeLossFromEquityMethodInvestments") };
    const s = mapStatements(noIncome, "current")!;
    expect(lineOf(s, "nca", "equityMethod")!.status).toBe("needs_mapping");
    const key = "side:current:nca:equityMethod";
    expect(s.issues.find((i) => i.key === key)!.settled).toBe(false);
    const fixed = mapStatements(noIncome, "current", [{ kind: "side", period: "current", section: "nca", line: "equityMethod", side: "financial" }])!;
    expect(lineOf(fixed, "nca", "equityMethod")).toMatchObject({ side: "financial" });
    expect(fixed.issues.find((i) => i.key === key)!.settled).toBe(true);
    // Move the income below operating income: operating income less the equity income, so it is needed to reach pre-tax.
    const oi = sbux.facts.find((f) => f.tag === "OperatingIncomeLoss" && f.end === sbux.periodEnd)!;
    const below: FactSet = { ...sbux, facts: sbux.facts.map((f) => (f === oi ? { ...f, val: f.val - 301.2e6 } : f)) };
    expect(lineOf(mapStatements(below, "current")!, "nca", "equityMethod")).toMatchObject({ side: "financial", note: "financial: its income is reported below operating income" });
  });
});
