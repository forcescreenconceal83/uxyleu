// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it } from "vitest";
import { ratingOf, type RatingKey } from "../../test/ratingRuns";
import { quintileFileFor, quintileGrade } from "./quintiles";
import { LEVEL_WORD, QUALITY_RULES, roundDown } from "./rating";
import { QUINTILE_FILES } from "./universes";

// The demo runs end to end: step 5's figures → the two criteria → the level. The pins were
// computed once from the figures; each is also checked against the figures it comes from.
const PINS: Record<RatingKey, { frame: string; rule: string; quintile: number; word: string; eps: "eps" | "netIncome" }> = {
  NVDA: { frame: "CY2014", rule: "b", quintile: 5, word: "Very Attractive", eps: "eps" },
  SYMC: { frame: "CY2014", rule: "b", quintile: 5, word: "Very Attractive", eps: "eps" },
  AAPL: { frame: "CY2024", rule: "b", quintile: 5, word: "Very Attractive", eps: "eps" },
  ABNB: { frame: "CY2023", rule: "c", quintile: 5, word: "Attractive", eps: "netIncome" },
};

describe.each(Object.keys(PINS) as RatingKey[])("%s: the business strength rating end to end", (key) => {
  const x = ratingOf(key);
  const pin = PINS[key];
  const [q, k] = x.rating.criteria;

  it("reads the year's universe and the reported basis from EDGAR", () => {
    expect(quintileFileFor(x.input.fyEnd, QUINTILE_FILES)?.frame).toBe(pin.frame);
    expect(x.input.reported.kind).toBe(pin.eps);
  });

  it("quality of earnings: the rule that fires agrees with the figures", () => {
    expect(q.hit?.id).toBe(pin.rule);
    const i = x.input;
    expect(i.spread.ok && i.ee.ok).toBe(true);
    if (!i.spread.ok || !i.ee.ok) return;
    const prior = i.eePrior?.ok ? i.eePrior.value : null;
    const expected = Math.abs(i.spread.value) <= 0.02 ? "a" : i.ee.value > 0 ? (prior !== null && i.ee.value > prior ? "b" : "c") : prior !== null && i.ee.value < prior && i.reported.current > 0 && i.reported.prior !== null && i.reported.current > i.reported.prior ? "d" : "e";
    expect(q.hit?.id).toBe(expected);
    expect(q.grade).toBe(QUALITY_RULES.find((r) => r.id === expected)!.grade);
  });

  it("ROIC by quintile: the band agrees with the snapshot's cut-offs", () => {
    expect(k.grade).toBe(pin.quintile);
    const file = quintileFileFor(x.input.fyEnd, QUINTILE_FILES)!;
    expect(x.input.roic.ok && quintileGrade(x.input.roic.value, file.cutoffs)).toBe(pin.quintile);
  });

  it("the level is the mean of the two grades rounded down", () => {
    expect(x.rating.word).toBe(pin.word);
    expect(x.rating.level).toBe(roundDown((q.grade! + k.grade!) / 2));
    expect(x.rating.word).toBe(LEVEL_WORD[x.rating.level!]);
  });

  if (key === "ABNB")
    it("Airbnb: the prior year's NOA is negative, so the trend is not assessed; its EPS is not us-gaap, so net income stands in", () => {
      expect(q.notes[0]).toMatch(/^Trend not assessed: the prior year's economic earnings are not meaningful/);
      expect(x.input.reported.note).toBe("fallback: net income (EPS not in XBRL)");
    });

  it("without EPS from EDGAR, net income stands in, labelled", () => {
    const f = ratingOf(key, { noEps: true });
    expect(f.input.reported).toMatchObject({ kind: "netIncome", note: "fallback: net income (EPS could not be read from SEC EDGAR)" });
    expect(f.rating.criteria[0].notes.at(-1)).toContain("fallback: net income");
  });
});
