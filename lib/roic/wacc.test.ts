import { describe, expect, it } from "vitest";
import nvdaRun from "../../test/fixtures/demo-runs-v4/nvda-fy2015.json";
import nvda from "../../test/fixtures/xbrl/nvda-fy2015.json";
import sbux from "../../test/fixtures/xbrl/sbux-fy2024.json";
import floats from "../../test/fixtures/roic/public-float.json";
import { analystRun } from "../../test/demoRuns";
import { settledRowsFrom } from "../finance/adjustments";
import type { FactSet } from "../finance/facts";
import { computeReformulation } from "../finance/reformulation";
import { REFERENCE_ASSUMPTIONS, reformulateState } from "../reformulate/decisions";
import { economicEarnings } from "./economic";
import { publicFloatFrom } from "./publicFloat";
import { computeRoicRatios, valueOf } from "./ratios";
import { computeWacc, debtForWacc, releverBeta, roicDefaults } from "./wacc";

const floatOf = (accession: string) => publicFloatFrom((floats as { accession: string }[]).find((f) => f.accession === accession) as never, accession);

function nvidia() {
  const run = analystRun(nvdaRun);
  const st = reformulateState(run.journal, REFERENCE_ASSUMPTIONS);
  const facts = nvda as unknown as FactSet;
  const r = computeReformulation(facts, settledRowsFrom(run), st.assumptions, st.choices);
  return { facts, r, pf: floatOf(facts.accession) };
}

describe("relevering", () => {
  it("βL = βU × (1 + (1 − t) × D/E)", () => {
    expect(releverBeta(1, 0.21, 0)).toBe(1);
    expect(releverBeta(1.2, 0.25, 0.5)).toBeCloseTo(1.2 * (1 + 0.75 * 0.5), 12);
    expect(releverBeta(0.8, 0.35, 1)).toBeCloseTo(1.32, 12);
  });
});

describe("public float", () => {
  it("NVIDIA FY2015: the float of its own 10-K, dated at the end of Q2, with the conversion shown", () => {
    expect(floatOf("0001045810-15-000036")).toEqual({ valueM: 9375.465755, date: "2014-07-27", accession: "0001045810-15-000036", conversion: "9,375,465,755 USD → 9,375.5 M$" });
  });

  it("another accession's float is not used", () => {
    const json = (floats as { accession: string }[]).find((f) => f.accession === "0001045810-15-000036") as never;
    expect(publicFloatFrom(json, "0001045810-14-000019")).toBeNull();
  });

  it("several share classes on the same date add up", () => {
    const json = { facts: { dei: { EntityPublicFloat: { units: { USD: [{ end: "2024-06-30", val: 1e9, accn: "A" }, { end: "2024-06-30", val: 5e8, accn: "A" }] } } } } };
    expect(publicFloatFrom(json, "A")!.valueM).toBe(1500);
  });
});

describe("cost of capital defaults (NVIDIA FY2015)", () => {
  it("every input carries its source, date and calculation", () => {
    const { facts, r, pf } = nvidia();
    const d = roicDefaults({ fyEnd: facts.periodEnd, sic: "3674", current: r.current, priorStatements: r.prior!.statements, publicFloat: pf, fred: { rate: 0.0182, date: "2015-01-23" } });
    expect(d.assumptions).toMatchObject({ riskFree: 0.0182, erp: 0.0578, industry: "Semiconductor", unleveredBeta: null, marginalTaxRate: 0.35, equityBasis: "public float", balanceBasis: "ending" });
    expect(d.assumptions.costOfDebt).toBeCloseTo(46.133 / ((1401.842 + 1376.792) / 2), 9);
    expect(d.meta.riskFree).toMatchObject({ pill: "FRED", date: "2015-01-23", sourceId: "fredDgs10" });
    expect(d.meta.erp).toMatchObject({ pill: "Damodaran", date: "2014-12-31", sourceId: "damodaranErp" });
    expect(d.meta.industry).toMatchObject({ pill: "Damodaran", date: "2015-01-05", sourceId: "damodaranBetas" });
    expect(d.meta.industry.calc).toContain("SIC 3674 (Semiconductors & related devices) → Semiconductor");
    expect(d.meta.costOfDebt).toMatchObject({ pill: "from the 10-K · implied", calc: "46.1 / avg(1,401.8; 1,376.8) = 3.32%" });
    expect(d.meta.equityBasis).toMatchObject({ pill: "approximation: public float", date: "2014-07-27" });
    // NVIDIA tags its federal statutory rate in the income-taxes Note.
    expect(d.meta.marginalTaxRate).toMatchObject({ pill: "from the 10-K", calc: expect.stringContaining("35%") });
  });

  it("no FRED answer: the stored DGS10 snapshot at the fiscal-year end (data/market/dgs10.json)", () => {
    const { facts, r, pf } = nvidia();
    const d = roicDefaults({ fyEnd: facts.periodEnd, sic: "3674", current: r.current, priorStatements: r.prior!.statements, publicFloat: pf, fred: null });
    expect(d.assumptions.riskFree).toBeCloseTo(0.0181, 6);
    expect(d.meta.riskFree).toMatchObject({ pill: "FRED · snapshot", date: "2015-01-23" });
  });

  it("no FRED answer and no stored value: “rate needed”, the WACC is n/m and says why", () => {
    const { r, pf } = nvidia();
    // A fiscal-year end the snapshot does not hold (one day off NVIDIA's; same ERP and beta file).
    const d = roicDefaults({ fyEnd: "2015-01-24", sic: "3674", current: r.current, priorStatements: r.prior!.statements, publicFloat: pf, fred: null });
    expect(d.assumptions.riskFree).toBeNull();
    expect(d.meta.riskFree.pill).toBe("rate needed");
    const w = computeWacc(d.assumptions, { current: r.current, publicFloat: pf, betaFile: d.betaFile });
    expect(w.wacc).toEqual({ ok: false, nm: "Risk-free rate needed" });
  });

  it("an unclear SIC: “Needs choice”, no beta until the analyst picks", () => {
    const { facts, r, pf } = nvidia();
    const d = roicDefaults({ fyEnd: facts.periodEnd, sic: "7370", current: r.current, priorStatements: r.prior!.statements, publicFloat: pf, fred: null });
    expect(d.assumptions.industry).toBeNull();
    expect(d.meta.industry.pill).toBe("Needs choice");
    const w = computeWacc({ ...d.assumptions, riskFree: 0.02 }, { current: r.current, publicFloat: pf, betaFile: d.betaFile });
    expect(w.unleveredBeta).toEqual({ ok: false, nm: "Needs choice: industry" });
    expect(computeWacc({ ...d.assumptions, riskFree: 0.02, industry: "Computer Services" }, { current: r.current, publicFloat: pf, betaFile: d.betaFile }).wacc.ok).toBe(true);
  });
});

describe("WACC", () => {
  it("NVIDIA FY2015 with Rf pinned: the build-up adds up", () => {
    const { facts, r, pf } = nvidia();
    const d = roicDefaults({ fyEnd: facts.periodEnd, sic: "3674", current: r.current, priorStatements: r.prior!.statements, publicFloat: pf, fred: { rate: 0.02, date: "2015-01-23" } });
    const w = computeWacc(d.assumptions, { current: r.current, publicFloat: pf, betaFile: d.betaFile });
    // D = debt incl. the capitalised operating leases (pre-ASC 842).
    expect(w.debtM).toBeCloseTo(r.current.bs.debtM + r.current.lease.pv!.pvM, 9);
    expect(debtForWacc(r.current)).toBe(w.debtM);
    const de = w.debtM / pf!.valueM;
    const bl = w.industryBeta!.unleveredBetaCash * (1 + 0.65 * de);
    expect(w.industryBeta!.unleveredBetaCash).toBeCloseTo(1.168, 3);
    expect(valueOf(w.leveredBeta)).toBeCloseTo(bl, 12);
    const ke = 0.02 + valueOf(w.leveredBeta)! * 0.0578;
    expect(valueOf(w.costOfEquity)).toBeCloseTo(ke, 12);
    const we = pf!.valueM / (pf!.valueM + w.debtM);
    expect(valueOf(w.wacc)).toBeCloseTo(we * ke + (1 - we) * d.assumptions.costOfDebt! * 0.65, 12);
    expect(w.calc.wacc).toMatch(/^85\.\d% × .* = \d+\.\d\d%$/);
  });

  it("book equity basis: weights at book; a negative book equity makes the weights n/m (Starbucks)", () => {
    const facts = sbux as unknown as FactSet;
    const r = computeReformulation(facts, [], REFERENCE_ASSUMPTIONS);
    const pf = floatOf(facts.accession);
    const d = roicDefaults({ fyEnd: facts.periodEnd, sic: "5810", current: r.current, priorStatements: r.prior!.statements, publicFloat: pf, fred: { rate: 0.0375, date: "2024-09-27" } });
    expect(d.assumptions.equityBasis).toBe("public float");
    expect(computeWacc(d.assumptions, { current: r.current, publicFloat: pf, betaFile: d.betaFile }).wacc.ok).toBe(true);
    const book = computeWacc({ ...d.assumptions, equityBasis: "book" }, { current: r.current, publicFloat: pf, betaFile: d.betaFile });
    expect(book.wacc.ok).toBe(false);
    expect(book.weightEquity.ok ? "" : book.weightEquity.nm).toContain("zero or negative");
    // No float in the filing: book equity by default, labelled.
    const noFloat = roicDefaults({ fyEnd: facts.periodEnd, sic: "5810", current: r.current, priorStatements: r.prior!.statements, publicFloat: null, fred: null });
    expect(noFloat.assumptions.equityBasis).toBe("book");
    expect(noFloat.meta.equityBasis.pill).toBe("book equity");
  });

  it("the analyst's own unlevered beta replaces the industry's", () => {
    const { facts, r, pf } = nvidia();
    const d = roicDefaults({ fyEnd: facts.periodEnd, sic: "3674", current: r.current, priorStatements: r.prior!.statements, publicFloat: pf, fred: { rate: 0.02, date: "2015-01-23" } });
    const w = computeWacc({ ...d.assumptions, unleveredBeta: 1.5 }, { current: r.current, publicFloat: pf, betaFile: d.betaFile });
    expect(valueOf(w.unleveredBeta)).toBe(1.5);
  });
});

describe("economic earnings", () => {
  it("(ROIC − WACC) × NOA on the same balances, with the basis recorded", () => {
    const { facts, r } = nvidia();
    const s = computeRoicRatios(r, facts).economic.current;
    const ee = economicEarnings(s, { ok: true, value: 0.09 });
    expect(valueOf(ee.value)).toBeCloseTo((valueOf(s.alternative.roic)! - 0.09) * r.current.bs.noaM, 9);
    expect(ee).toMatchObject({ basis: "ending", noaM: r.current.bs.noaM, end: "2015-01-25", fallback: null });
    const avg = economicEarnings(computeRoicRatios(r, facts, "average").economic.current, { ok: true, value: 0.09 });
    expect(avg.basis).toBe("average");
    expect(avg.noaM).toBeCloseTo((r.current.bs.noaM + r.prior!.bs.noaM) / 2, 9);
  });

  it("n/m when the WACC or the ROIC is", () => {
    const { facts, r } = nvidia();
    const s = computeRoicRatios(r, facts).economic.current;
    expect(economicEarnings(s, { ok: false, nm: "Risk-free rate needed" }).value).toEqual({ ok: false, nm: "WACC is not available: Risk-free rate needed" });
  });
});
