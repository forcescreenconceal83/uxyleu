// free signals: https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it } from "vitest";
import { nm, val, type Ratio } from "../roic/ratios";
import { epsFrom, reportedBasis } from "./eps";
import { cutoffsOf, frameYearFor, percentile, quintileFileFor, quintileGrade, type QuintileFile } from "./quintiles";
import { DEFAULT_NEUTRAL_BAND, LEVEL_WORD, QUALITY_RULES, qualityOfEarnings, ratingCaption, ratingFor, roicQuintile, roundDown, type RatingInput } from "./rating";

const file = (year: number, cutoffs: QuintileFile["cutoffs"] = [0.02, 0.06, 0.1, 0.16]): QuintileFile => ({
  source: "SEC XBRL frames",
  url: "https://data.sec.gov/api/xbrl/frames/",
  frame: `CY${year}`,
  year,
  retrieved: "2026-11-01",
  method: "test",
  taxRate: 0.35,
  tags: {},
  universe: { candidates: 100, kept: 80 },
  exclusions: {},
  extremeAbs100: 0,
  cutoffs,
});
const FILES = [file(2014), file(2024)];

/** A run ending 25 Jan 2015 (→ CY2014): ROIC 30%, WACC 9%, EE 100 rising from 80, EPS 1.12 from 0.74. */
const input = (over: Partial<RatingInput> = {}): RatingInput => ({
  fyEnd: "2015-01-25",
  roic: val(0.3),
  wacc: val(0.09),
  spread: val(0.21),
  ee: val(100),
  eePrior: val(80),
  reported: { kind: "eps", current: 1.12, prior: 0.74, note: null },
  diagnostics: { spread: val(0.21), roicChange: val(0.02), nopatGap: val(0.04), leverage: val(-0.2), coverage: val(12) },
  ...over,
});
const neg = (over: Partial<RatingInput> = {}) => input({ spread: val(-0.05), ee: val(-50), eePrior: val(-20), ...over });
const q = (i: RatingInput, u?: number) => qualityOfEarnings(i, u);

describe("quality of earnings: the rules in order", () => {
  it("b: EE positive and above the prior year → 5 Rising EE", () => {
    expect(q(input())).toMatchObject({ grade: 5, hit: { id: "b", label: "Rising EE" }, contribution: 1 });
  });
  it("c: EE positive, not above the prior year (equal counts as not rising) → 4 Positive EE", () => {
    expect(q(input({ eePrior: val(120) }))).toMatchObject({ grade: 4, hit: { id: "c", label: "Positive EE" }, contribution: 0.5 });
    expect(q(input({ eePrior: val(100) })).hit?.id).toBe("c");
  });
  it("d: EE negative and falling while EPS is positive and rising → 1 Misleading Trend", () => {
    expect(q(neg())).toMatchObject({ grade: 1, hit: { id: "d", label: "Misleading Trend" }, contribution: -1 });
  });
  it("e: EE negative in any other case → 2 False Positive; Negative EE when reported EPS ≤ 0", () => {
    // EE rising (less negative): not misleading.
    expect(q(neg({ eePrior: val(-80) }))).toMatchObject({ grade: 2, hit: { id: "e", label: "False Positive" }, contribution: -0.5 });
    // EE equal to the prior year: not falling.
    expect(q(neg({ eePrior: val(-50) })).hit?.id).toBe("e");
    // EPS falling, or equal: not misleading.
    expect(q(neg({ reported: { kind: "eps", current: 0.5, prior: 0.74, note: null } })).hit?.id).toBe("e");
    expect(q(neg({ reported: { kind: "eps", current: 0.74, prior: 0.74, note: null } })).hit?.id).toBe("e");
    // EPS zero or negative: Negative EE.
    expect(q(neg({ reported: { kind: "eps", current: 0, prior: -1, note: null } })).hit).toMatchObject({ id: "e", label: "Negative EE" });
    expect(q(neg({ reported: { kind: "eps", current: -0.2, prior: -1, note: null } })).hit?.label).toBe("Negative EE");
  });
  it("a fires first: |ROIC − WACC| ≤ u → 3 Neutral EE, even with EE positive and rising", () => {
    expect(q(input({ spread: val(0.015) }))).toMatchObject({ grade: 3, hit: { id: "a", label: "Neutral EE" }, contribution: 0 });
    expect(q(neg({ spread: val(-0.019) })).hit?.id).toBe("a");
  });
  it("a at the edge: exactly u is neutral, just past it is not", () => {
    expect(q(input({ spread: val(DEFAULT_NEUTRAL_BAND) })).hit?.id).toBe("a");
    expect(q(input({ spread: val(-DEFAULT_NEUTRAL_BAND) })).hit?.id).toBe("a");
    expect(q(input({ spread: val(DEFAULT_NEUTRAL_BAND + 1e-6) })).hit?.id).toBe("b");
    expect(q(neg({ spread: val(-DEFAULT_NEUTRAL_BAND - 1e-6) })).hit?.id).toBe("d");
  });
  it("u is the analyst's: a wider band makes more companies neutral, zero only an exact zero", () => {
    expect(q(input({ spread: val(0.04) }), 0.05).hit?.id).toBe("a");
    expect(q(input({ spread: val(0.001) }), 0).hit?.id).toBe("b");
    expect(q(input({ spread: val(0) }), 0).hit?.id).toBe("a");
  });
  it("the ladder lists every rule, in order, with the one that fired", () => {
    const c = q(neg());
    expect(c.ladder.map((r) => r.id)).toEqual(["a", "b", "c", "d", "e"]);
    expect(c.ladder.filter((r) => r.hit).map((r) => r.id)).toEqual(["d"]);
    expect(QUALITY_RULES.map((r) => r.grade)).toEqual([3, 5, 4, 1, 2]);
  });
  it("each rule reads on its own (no “otherwise”)", () => {
    expect(QUALITY_RULES.find((r) => r.id === "c")!.condition).toBe("Economic earnings positive, but not above the prior year (or no prior year to compare)");
    expect(QUALITY_RULES.find((r) => r.id === "e")!.condition).toBe("Economic earnings negative, in any other case (“Negative EE” when reported EPS is zero or negative)");
    expect(QUALITY_RULES.every((r) => !/otherwise/i.test(r.condition))).toBe(true);
    expect(q(input({ eePrior: val(120) })).hit?.text).toBe("Rule c — Positive EE: Economic earnings positive, but not above the prior year (or no prior year to compare).");
  });
  it("shows the figures behind the rule, each with its source", () => {
    const c = q(input());
    expect(c.figures.map((f) => f.label)).toEqual(["ROIC", "WACC", "ROIC − WACC", "Neutral band u", "Economic earnings", "Economic earnings, prior year (this year's WACC)", "Reported diluted EPS", "Reported diluted EPS, prior year"]);
    expect(c.figures.find((f) => f.label === "Reported diluted EPS")).toMatchObject({ display: "$1.12", source: { kind: "xbrl", tag: "us-gaap:EarningsPerShareDiluted" } });
    expect(c.figures.find((f) => f.label === "Neutral band u")).toMatchObject({ display: "± 2 pts", source: { kind: "rule" } });
  });
});

describe("quality of earnings: no trend", () => {
  it("no prior year: EE > 0 → 4, EE < 0 → 2, trend not assessed", () => {
    const up = q(input({ eePrior: null, reported: { kind: "eps", current: 1, prior: null, note: null } }));
    expect(up).toMatchObject({ grade: 4, hit: { id: "c" } });
    expect(up.notes[0]).toMatch(/^Trend not assessed: there is no prior year/);
    const down = q(neg({ eePrior: null, reported: { kind: "eps", current: 1, prior: null, note: null } }));
    expect(down).toMatchObject({ grade: 2, hit: { id: "e", label: "False Positive" } });
    expect(down.notes[0]).toMatch(/^Trend not assessed/);
  });
  it("a prior EE that is n/m: no trend either, with its reason", () => {
    const c = q(neg({ eePrior: nm("Net operating assets are zero or negative") }));
    expect(c).toMatchObject({ grade: 2, hit: { id: "e" } });
    expect(c.notes[0]).toContain("Net operating assets are zero or negative");
  });
  it("the neutral rule still fires without a prior year", () => {
    expect(q(input({ eePrior: null, spread: val(0.01) })).hit?.id).toBe("a");
  });
});

describe("quality of earnings: n/m", () => {
  it("spread or EE n/m → no grade, with the reason", () => {
    expect(q(input({ spread: nm("WACC is not available") }))).toMatchObject({ grade: null, contribution: null, nm: "ROIC − WACC: WACC is not available" });
    expect(q(input({ ee: nm("NOA ≤ 0") })).nm).toBe("Economic earnings: NOA ≤ 0");
  });
});

describe("reported EPS and its fallback", () => {
  const rows = [
    { start: "2014-01-27", end: "2015-01-25", val: 1.12, accn: "A15", form: "10-K", filed: "2015-03-12" },
    { start: "2013-01-28", end: "2014-01-26", val: 0.74, accn: "A15", form: "10-K", filed: "2015-03-12" },
    { start: "2013-01-28", end: "2014-01-26", val: 0.75, accn: "A14", form: "10-K", filed: "2014-03-13" },
    { start: "2014-10-27", end: "2015-01-25", val: 0.3, accn: "A15", form: "10-K", filed: "2015-03-12" },
  ];
  const json = (r: typeof rows) => ({ facts: { "us-gaap": { EarningsPerShareDiluted: { units: { "USD/shares": r } } } } });

  it("reads both years from the run's own filing (prior year as restated), annual only", () => {
    expect(epsFrom(json(rows), "A15", "2015-01-25", "2014-01-26")).toEqual({ current: { value: 1.12, end: "2015-01-25", accession: "A15" }, prior: { value: 0.74, end: "2014-01-26", accession: "A15" }, priorFromOtherFiling: false });
  });
  it("falls back to the prior year's own 10-K for the prior year, said so", () => {
    const e = epsFrom(json(rows.filter((r) => !(r.accn === "A15" && r.end === "2014-01-26"))), "A15", "2015-01-25", "2014-01-26");
    expect(e.prior?.accession).toBe("A14");
    expect(reportedBasis(e, { current: 630.6, prior: 440 }, true).note).toBe("prior year from the prior year's own 10-K");
  });
  it("either year missing → net income for both years, labelled as fallback", () => {
    const e = epsFrom(json(rows.filter((r) => r.end !== "2014-01-26")), "A15", "2015-01-25", "2014-01-26");
    const b = reportedBasis(e, { current: 630.6, prior: 440 }, true);
    expect(b).toEqual({ kind: "netIncome", current: 630.6, prior: 440, note: "fallback: net income (EPS not in XBRL)" });
    expect(reportedBasis(null, { current: 630.6, prior: 440 }, true).note).toBe("fallback: net income (EPS could not be read from SEC EDGAR)");
    expect(reportedBasis(epsFrom({ facts: {} }, "A15", "2015-01-25", null), { current: 1, prior: null }, false).kind).toBe("netIncome");
  });
  it("no prior year: the current EPS is enough", () => {
    expect(reportedBasis(epsFrom(json(rows), "A15", "2015-01-25", null), { current: 1, prior: null }, false)).toMatchObject({ kind: "eps", current: 1.12, prior: null });
  });
  it("the fallback is shown with the figures and the rules read net income", () => {
    const c = q(neg({ reported: { kind: "netIncome", current: 630.6, prior: 440, note: "fallback: net income (EPS not in XBRL)" } }));
    expect(c.hit?.id).toBe("d");
    expect(c.figures.find((f) => f.label.startsWith("Reported net income (fallback)"))).toMatchObject({ display: "630.6 M$", source: { kind: "step", step: "4" }, note: "fallback: net income (EPS not in XBRL)" });
    expect(c.notes.at(-1)).toContain("fallback: net income");
  });
});

describe("ROIC by quintile", () => {
  it("a fiscal year maps to the calendar year holding most of it", () => {
    expect(frameYearFor("2015-01-25")).toBe(2014);
    expect(frameYearFor("2015-04-03")).toBe(2014);
    expect(frameYearFor("2024-09-28")).toBe(2024);
    expect(frameYearFor("2023-12-31")).toBe(2023);
    expect(frameYearFor("2015-06-30")).toBe(2014);
    expect(frameYearFor("2015-07-31")).toBe(2015);
  });
  it("edges belong to the better band", () => {
    const c: QuintileFile["cutoffs"] = [0.02, 0.06, 0.1, 0.16];
    const e = 1e-6;
    expect([0.16, 0.16 - e, 0.1, 0.1 - e, 0.06, 0.06 - e, 0.02, 0.02 - e, -1, 3].map((x) => quintileGrade(x, c))).toEqual([5, 4, 4, 3, 3, 2, 2, 1, 1, 5]);
  });
  it("grades the run's ROIC against the year's snapshot, with the cut-offs and the universe shown", () => {
    const k = roicQuintile(input(), FILES);
    expect(k).toMatchObject({ grade: 5, hit: { id: "q5", label: "top 20%" }, contribution: 1 });
    expect(k.figures.map((f) => f.display)).toEqual(["30.0%", "2.0%", "6.0%", "10.0%", "16.0%"]);
    expect(k.figures[1].source).toEqual({ kind: "frames", frame: "CY2014" });
    expect(k.notes[0]).toContain("US companies, reported basis (SEC XBRL frames, CY2014, n = 80)");
    expect(roicQuintile(input({ roic: val(0.07) }), FILES).grade).toBe(3);
  });
  it("no snapshot for the year → n/m, never the nearest year", () => {
    expect(quintileFileFor("2019-12-31", FILES)).toBeNull();
    expect(roicQuintile(input({ fyEnd: "2019-12-31" }), FILES)).toMatchObject({ grade: null, nm: "No universe snapshot for CY2019 (the calendar year of this fiscal year)." });
  });
  it("ROIC n/m → n/m", () => {
    expect(roicQuintile(input({ roic: nm("NOA ≤ 0") }), FILES).nm).toBe("ROIC: NOA ≤ 0");
  });
  it("percentiles interpolate linearly; non-finite values are dropped", () => {
    expect(percentile([1, 2, 3, 4, 5], 0.2)).toBeCloseTo(1.8, 12);
    expect(cutoffsOf([5, 1, 4, 2, 3, Number.NaN, Infinity])).toEqual([1.8, 2.6, 3.4, 4.2].map((x) => expect.closeTo(x, 12)) as never);
  });
});

describe("the rating", () => {
  it("is the mean of the two grades rounded down", () => {
    expect(roundDown(4.5)).toBe(4);
    expect(roundDown(3.5)).toBe(3);
    expect(roundDown(5)).toBe(5);
    expect(roundDown(2.9999999999)).toBe(3);
    // 5 and 5 → Very Attractive.
    expect(ratingFor(input(), { files: FILES })).toMatchObject({ level: 5, word: "Very Attractive", score: 5 });
    // 5 and 4 → 4.5 → Attractive.
    expect(ratingFor(input({ roic: val(0.12) }), { files: FILES })).toMatchObject({ level: 4, word: "Attractive", score: 4.5 });
    // 3 and 4 → 3.5 → Neutral.
    expect(ratingFor(input({ roic: val(0.12), spread: val(0.01) }), { files: FILES })).toMatchObject({ level: 3, word: "Neutral", score: 3.5 });
    // 2 and 3 → 2.5 → Unattractive; 1 and 2 → 1.5 → Very Unattractive.
    expect(ratingFor(neg({ eePrior: val(-80), roic: val(0.07) }), { files: FILES }).word).toBe("Unattractive");
    expect(ratingFor(neg({ roic: val(0.03) }), { files: FILES })).toMatchObject({ level: 1, word: "Very Unattractive", score: 1.5 });
    expect(Object.values(LEVEL_WORD)).toEqual(["Very Unattractive", "Unattractive", "Neutral", "Attractive", "Very Attractive"]);
  });
  it("either criterion n/m → Not rated, with the reason", () => {
    const r = ratingFor(input({ fyEnd: "2019-12-31" }), { files: FILES });
    expect(r).toMatchObject({ level: null, word: "Not rated", score: null });
    expect(r.excluded).toEqual(["ROIC by quintile: n/m — No universe snapshot for CY2019 (the calendar year of this fiscal year)."]);
    expect(r.criteria[0].grade).toBe(5);
    expect(ratingFor(input({ spread: nm("WACC is not available"), ee: nm("WACC is not available") }), { files: FILES }).excluded).toHaveLength(1);
  });
  it("the neutral band is applied as given", () => {
    expect(ratingFor(input({ spread: val(0.04) }), { files: FILES, neutralBand: 0.05 }).criteria[0].grade).toBe(3);
  });
  it("diagnostics are shown, never scored", () => {
    const a = ratingFor(input(), { files: FILES });
    const b = ratingFor(input({ diagnostics: { spread: nm("x"), roicChange: nm("x"), nopatGap: val(0.9), leverage: val(5), coverage: nm("No interest expense") } }), { files: FILES });
    expect(b.level).toBe(a.level);
    expect(a.diagnostics.map((d) => [d.label, d.display])).toEqual([
      ["ROIC − WACC", "+21 pts"],
      ["Change in ROIC", "+2 pts"],
      ["Hidden-items gap", "4%"],
      ["Net debt ÷ equity", "−0.2×"],
      ["Interest coverage", "12×"],
    ]);
    expect(b.diagnostics[4]).toMatchObject({ display: "n/m", nm: "No interest expense" });
  });
  it("the caption says each criterion, the mean and the level, from the figures", () => {
    expect(ratingCaption("NVIDIA", ratingFor(input({ roic: val(0.12) }), { files: FILES }))).toBe(
      "NVIDIA rates Attractive: quality of earnings 5 (rule b, Rising EE) and ROIC 12.0% in the 60–80th percentile of US companies (4); the mean 4.5 rounds down to 4.",
    );
    expect(ratingCaption("X", ratingFor(input({ fyEnd: "2019-12-31" }), { files: FILES }))).toMatch(/^X is not rated: ROIC by quintile: n\/m/);
  });
});
