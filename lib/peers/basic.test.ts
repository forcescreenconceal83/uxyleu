import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { roicOf, type RoicKey } from "../../test/roicRuns";
import { fitFrom } from "../checks/applicability";
import type { FactSet } from "../finance/facts";
import { publicFloatFrom } from "../roic/publicFloat";
import type { Ratio } from "../roic/ratios";
import { BASIC_LABEL, basicRun, peerFigures, type BenchFigures, type Market } from "./basic";

// Steps 4 and 5 in "basic + rules" mode on real 10-Ks (fixtures recorded by `npm run fixture:peers`):
// face statements, line rules and sourced defaults, no footnote item; the run's risk-free rate and
// ERP for every column. Expected figures checked by hand against the 10-Ks (revenue, net income,
// operating income × (1 − tax rate)).
const j = (p: string) => JSON.parse(readFileSync(p, "utf8"));
const v = (r: Ratio) => (r.ok ? r.value : NaN);

/** NVIDIA FY2026's step-5 market inputs (10-K 0001045810-26-000021): the run the three FY2025 peers below belong to. */
const NVDA_FY2026_MARKET: Market = { riskFree: 0.0424, erp: 0.0423, source: "NVDA FY2026 step 5" };

function peer(name: string, sic: string, run: RoicKey | Market, market = true): BenchFigures {
  const facts = j(`test/fixtures/xbrl/${name}.json`) as FactSet;
  const m = typeof run === "string" ? { riskFree: roicOf(run).state.assumptions.riskFree!, erp: roicOf(run).state.assumptions.erp!, source: `${run} step 5` } : run;
  const pf = name.startsWith("nvda") || name.startsWith("sbux") ? null : publicFloatFrom(j(`test/fixtures/peers/${name}-float.json`), facts.accession);
  return peerFigures(
    { facts, printed: { ...j(`test/fixtures/statements/${name}.json`), face: j(`test/fixtures/face/${name}.json`) }, sic, publicFloat: pf, fred: null, fit: fitFrom(sic, facts), market: market ? m : null },
    { cik: facts.cik, name, ticker: null, filingUrl: null },
  );
}

/** Steps 4 and 5 of a peer in basic mode, for its balance-sheet lines. */
function lines(name: string, sic: string) {
  const facts = j(`test/fixtures/xbrl/${name}.json`) as FactSet;
  const run = basicRun({ facts, printed: { ...j(`test/fixtures/statements/${name}.json`), face: j(`test/fixtures/face/${name}.json`) }, sic, publicFloat: null, fred: null, market: NVDA_FY2026_MARKET });
  return (key: string, period: "current" | "prior" = "current") => (period === "current" ? run.r.current : run.r.prior!).statements.sections.flatMap((s) => s.lines).find((l) => l.key === key);
}

/** The identities every meaningful column satisfies. */
function identities(f: BenchFigures) {
  expect(f.nm).toBeNull();
  expect(Math.abs(f.tieOutM)).toBeLessThanOrEqual(0.5);
  expect(v(f.nopatMargin) * v(f.turnover)).toBeCloseTo(v(f.roic), 10);
  expect(v(f.spread)).toBeCloseTo(v(f.roic) - v(f.wacc), 10);
  expect(v(f.economicEarnings)).toBeCloseTo(v(f.spread) * f.noaM, 6);
  expect(f.mode).toBe("basic");
  expect(f.notes[0]).toBe("No footnote item is extracted for a peer: one-off gains and charges stay in its operating income.");
}

describe("basic + rules figures: two real peers of NVIDIA FY2015", () => {
  it("AMD FY2014 (10-K 0001193125-15-054362): operating loss, statutory tax, ROIC below WACC", () => {
    const f = peer("amd-fy2014", "3674", "NVDA");
    identities(f);
    expect(f.revenueM).toBe(5506);
    expect(f.netIncomeM).toBe(-403);
    // Operating loss −155 M$ × (1 − 35%): the effective rate (tax on a pre-tax loss) is unusual.
    expect(f.nopatM).toBeCloseTo(-100.75, 2);
    expect(f.notes.join(" ")).toContain("statutory rate · effective rate unusual");
    expect(f.notes.join(" ")).toContain("Pre-ASC 842: operating leases are not capitalised");
    expect(v(f.roic)).toBeCloseTo(-0.0686, 4);
    expect(v(f.wacc)).toBeCloseTo(0.1075, 4);
    expect(v(f.economicEarnings)).toBeCloseTo(-258.7, 1);
  });

  it("Marvell FY2015 (10-K 0001193125-15-107187): no debt, WACC = cost of equity", () => {
    const f = peer("mrvl-fy2015", "3674", "NVDA");
    identities(f);
    expect(f.revenueM).toBeCloseTo(3706.963, 3);
    expect(f.netIncomeM).toBeCloseTo(435.346, 3);
    expect(f.netDebtM).toBeLessThan(0); // net cash
    expect(f.calc.wacc).toMatch(/^100\.0% × 8\.56%/);
    expect(v(f.roic)).toBeCloseTo(0.0991, 4);
    expect(v(f.wacc)).toBeCloseTo(0.0856, 4);
    expect(v(f.economicEarnings)).toBeCloseTo(36.2, 1);
  });

  it("NVIDIA itself in basic mode: the like-for-like column", () => {
    const f = peer("nvda-fy2015", "3674", "NVDA");
    identities(f);
    expect(f.revenueM).toBeCloseTo(4681.507, 3);
  });
});

describe("basic + rules figures: two real peers of Starbucks FY2024", () => {
  it("Chipotle FY2024 (10-K 0001058090-25-000014): ASC 842 lease interest added back by rule", () => {
    const f = peer("cmg-fy2024", "5812", "SBUX");
    identities(f);
    expect(f.revenueM).toBeCloseTo(11313.853, 3);
    expect(f.netIncomeM).toBeCloseTo(1534.11, 2);
    expect(f.notes.join(" ")).toContain("ASC 842: lease assets and liabilities are on the balance sheet");
    expect(v(f.nopatMargin)).toBeCloseTo(0.1446, 4);
    expect(v(f.roic)).toBeCloseTo(0.2682, 4);
    expect(v(f.wacc)).toBeCloseTo(0.0836, 4);
    expect(v(f.economicEarnings)).toBeCloseTo(1126.3, 1);
  });

  it("Yum! Brands FY2024 (10-K 0001041061-25-000013): negative equity, NOA still ties out", () => {
    const f = peer("yum-fy2024", "5812", "SBUX");
    identities(f);
    expect(f.revenueM).toBe(7549);
    expect(f.netIncomeM).toBe(1486);
    expect(f.equityM).toBeLessThan(0);
    expect(v(f.roic)).toBeCloseTo(0.5837, 4);
    expect(v(f.economicEarnings)).toBeCloseTo(1614.0, 1);
  });

  it("the market inputs are shared: without them a peer falls back to its own (here missing) risk-free rate", () => {
    const f = peer("cmg-fy2024", "5812", "SBUX", false);
    expect(f.wacc).toEqual({ ok: false, nm: "Risk-free rate needed" });
    expect(f.notes.at(-1)).toMatch(/^Cost of capital: rate needed risk-free rate/);
  });
});

// Three peers of NVIDIA FY2026 that were n/m before the basic-mode placement rules (lib/peers/basicRules.ts):
// each gap was exactly the lines no rule placed. Where the lease liabilities sit comes from each 10-K's own
// XBRL (us-gaap:*LeaseLiability*StatementOfFinancialPositionExtensibleList).
describe("basic + rules figures: three peers of NVIDIA FY2026, placed by rule", () => {
  it("AMD FY2025 (10-K 0000002488-26-000018): the current operating lease liability comes out of Other current liabilities", () => {
    const f = peer("amd-fy2025", "3674", NVDA_FY2026_MARKET);
    identities(f);
    const l = lines("amd-fy2025", "3674");
    // The filing locates it in OtherLiabilitiesCurrent (402 printed); the prior year's column, untagged, follows it.
    expect(l("otherCl")?.valueM).toBe(243);
    expect(l("opLeaseCurrent")).toMatchObject({ valueM: 159, status: "carved", side: "financial", carvedFrom: "otherCl" });
    expect(l("opLeaseCurrent", "prior")).toMatchObject({ valueM: 109, status: "carved", carvedFrom: "otherCl" });
    expect(f.notes).toContain("Placed by the code rules: Operating lease liabilities (current, ASC 842) 159.0 M$ carved out of Other current liabilities into net debt: the filing's XBRL locates it there.");
    expect(f.revenueM).toBe(34639);
    expect(v(f.nopatMargin)).toBeCloseTo(0.085, 4);
    expect(v(f.turnover)).toBeCloseTo(0.6062, 4);
    expect(v(f.roic)).toBeCloseTo(0.0515, 4);
    expect(v(f.wacc)).toBeCloseTo(0.1039, 4);
    expect(v(f.economicEarnings)).toBeCloseTo(-2994.9, 1);
  });

  it("Micron FY2025 (10-K 0000723125-25-000028): finance leases already in its debt are not counted twice", () => {
    const f = peer("mu-fy2025", "3674", NVDA_FY2026_MARKET);
    identities(f);
    const l = lines("mu-fy2025", "3674");
    // Current debt (560) is the current finance lease liability; the operating one (74) is in payables and accrued.
    expect(l("currentDebt")?.valueM).toBe(0);
    expect(l("finLeaseCurrent")).toMatchObject({ valueM: 560, side: "financial", carvedFrom: "currentDebt" });
    expect(l("payablesAndAccrued")?.valueM).toBe(9575);
    expect(l("opLeaseCurrent")).toMatchObject({ valueM: 74, carvedFrom: "payablesAndAccrued" });
    // The non-current finance lease (2,484) is inside Long-term debt, not Other noncurrent liabilities (printed 1,443).
    expect(l("otherNcl")?.valueM).toBe(1443);
    expect(l("finLeaseNoncurrent")?.carvedFrom).toBe("face_LongTermDebtAndCapitalLeaseObligat");
    expect(f.netDebtM).toBeCloseTo(4163.56, 2);
    expect(v(f.nopatMargin)).toBeCloseTo(0.2317, 4);
    expect(v(f.turnover)).toBeCloseTo(0.6408, 4);
    expect(v(f.roic)).toBeCloseTo(0.1485, 4);
    expect(v(f.wacc)).toBeCloseTo(0.0998, 4);
    expect(v(f.economicEarnings)).toBeCloseTo(2836.4, 1);
  });

  it("Qualcomm FY2025 (10-K 0000804328-25-000085): generic Other liabilities operating, its lease liability carved out", () => {
    const f = peer("qcom-fy2025", "3663", NVDA_FY2026_MARKET);
    identities(f);
    const l = lines("qcom-fy2025", "3663");
    // us-gaap:OtherLiabilities 4,911 holds the non-current operating lease liability (730), located there by the filing.
    expect(l("face_OtherLiabilities")).toMatchObject({ valueM: 4181, side: "operating" });
    expect(l("opLeaseNoncurrent")).toMatchObject({ valueM: 730, side: "financial", carvedFrom: "face_OtherLiabilities" });
    expect(f.notes).toContain("Placed by the code rules: Other liabilities 4,911.0 M$ → operating (a generic “other liabilities” line, Mauboussin & Callahan, 2022).");
    expect(v(f.nopatMargin)).toBeCloseTo(0.2211, 4);
    expect(v(f.turnover)).toBeCloseTo(1.7534, 4);
    expect(v(f.roic)).toBeCloseTo(0.3876, 4);
    expect(v(f.wacc)).toBeCloseTo(0.0813, 4);
    expect(v(f.economicEarnings)).toBeCloseTo(7736.5, 1);
  });
});

describe("n/m: a peer whose balance sheet does not tie out", () => {
  it("First Solar FY2014 (an NVIDIA SIC peer): project assets no code rule places → no ratios, the reason shown", () => {
    const f = peer("fslr-fy2014", "3674", "NVDA");
    expect(f.nm).toMatch(/^does not tie out: NOA and net debt \+ equity differ by −649\.3 M\$; 8 lines no code rule places \(Deferred project costs 29\.4 M\$, Assets held for sale 20\.7 M\$…\)$/);
    for (const k of ["nopatMargin", "turnover", "roic", "wacc", "spread", "economicEarnings"] as const) expect(f[k]).toEqual({ ok: false, nm: f.nm });
    // Reported earnings are still shown (net income as filed).
    expect(f.netIncomeM).toBeCloseTo(396.918, 3);
  });

  it("McDonald's FY2024 (a Starbucks group peer): its own element mcd:TotalOtherAssets needs mapping", () => {
    const f = peer("mcd-fy2024", "5812", "SBUX");
    expect(f.nm).toContain("Total other assets 11,950.0 M$");
    expect(f.roic.ok).toBe(false);
  });

  it("every peer figure is labelled basic", () => {
    expect(BASIC_LABEL).toBe("basic: no footnote adjustments");
  });
});
