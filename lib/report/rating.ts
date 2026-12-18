// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
// Step 8 — the business strength rating (CLAUDE.md §3, tool 8), methodology rating.v2: two
// criteria from the business-strength half of economic-earnings rating practice, graded 1–5 by
// transparent rules on the confirmed step-4 and step-5 figures, no AI.
//   1. Quality of earnings: ordered rules on economic earnings (EE), its trend and reported EPS.
//   2. ROIC by quintile: the adjusted ROIC against US companies of the same calendar year
//      (lib/report/quintiles.ts, reported basis).
// The rating is the mean of the two grades rounded DOWN; either criterion n/m → "Not rated".
// It measures the company, not the analysis (that is lib/report/confidence.ts). Diagnostics are
// shown beside it and never scored. No valuation, no market data. Pure, unit-tested.

import { num } from "../reformulate/story";
import type { Statements } from "../finance/mapping";
import { economicEarnings } from "../roic/economic";
import { nm, val, type Ratio, type RoicRatios } from "../roic/ratios";
import type { ToolId } from "../workflow";
import { EPS_TAG, reportedBasis, type ReportedBasis, type RunEps } from "./eps";
import { frameYearFor, QUINTILE_WORD, quintileFileFor, quintileGrade, universeLabel, type Grade, type QuintileFile } from "./quintiles";
import { QUINTILE_FILES } from "./universes";

export const RATING_VERSION = "rating.v2";
export type Level = Grade;

export const LEVEL_WORD: Record<Level, string> = {
  5: "Very Attractive",
  4: "Attractive",
  3: "Neutral",
  2: "Unattractive",
  1: "Very Unattractive",
};

/** u: |ROIC − WACC| within it reads as neutral economic earnings. */
export const DEFAULT_NEUTRAL_BAND = 0.02;
export const NEUTRAL_BAND_MAX = 0.1;
export const neutralBandOk = (u: number) => Number.isFinite(u) && u >= 0 && u <= NEUTRAL_BAND_MAX;

export const PILL = { practice: "economic-earnings rating practice", frames: "SEC XBRL frames", tenK: "from the 10-K" } as const;

const MINUS = "−";
/** A rate or a difference as the rule reads it: 0.08 pts → "8 pts", 0.25 % → "25%", 0.5 x → "0.5×". */
export function unitText(x: number, unit: "pts" | "%" | "x", withUnit = true): string {
  const s = x < 0 ? MINUS : "";
  const clean = (n: number, d: number) => String(+Math.abs(n).toFixed(d));
  if (unit === "x") return `${s}${clean(x, 2)}${withUnit ? "×" : ""}`;
  return `${s}${clean(x * 100, 1)}${withUnit ? (unit === "pts" ? " pts" : "%") : ""}`;
}
const pct = (x: number) => `${x < 0 ? MINUS : ""}${Math.abs(x * 100).toFixed(1)}%`;
const signedPts = (x: number) => `${x > 0 ? "+" : ""}${unitText(x, "pts")}`;
const money = (m: number) => `${num(m)} M$`;
const eps = (x: number) => `${x < 0 ? MINUS : ""}$${Math.abs(x).toFixed(2)}`;

// ——— Input ———

export type FigSource = { kind: "step"; step: ToolId } | { kind: "xbrl"; tag: string } | { kind: "frames"; frame: string } | { kind: "rule" };

export interface RatingInput {
  fyEnd: string;
  roic: Ratio;
  wacc: Ratio;
  /** ROIC − WACC. */
  spread: Ratio;
  /** Economic earnings this year (M$). */
  ee: Ratio;
  /** The prior year's, at this year's WACC; null when the run has no prior year. */
  eePrior: Ratio | null;
  /** Diluted EPS, or net income as a labelled fallback. */
  reported: ReportedBasis;
  diagnostics: Record<DiagnosticKey, Ratio>;
}

export type DiagnosticKey = "spread" | "roicChange" | "nopatGap" | "leverage" | "coverage";

/** Reported operating income ÷ interest expense (both from the 10-K statements). */
export function interestCoverage(st: Pick<Statements, "operatingIncome" | "nonop">): Ratio {
  const ie = st.nonop.find((l) => l.key === "interestExpense");
  if (!ie || ie.valueM <= 0) return nm("No interest expense is reported on its own line: coverage is not meaningful.");
  return val(st.operatingIncome.valueM / ie.valueM);
}

/** The rating's inputs from step 5's ratios, the WACC in force, the reported statements and the EPS read from EDGAR (null: not available). */
export function ratingInput(ratios: RoicRatios, wacc: Ratio, args: { eps: RunEps | null; statements: Pick<Statements, "operatingIncome" | "nonop"> }): RatingInput {
  const cur = ratios.economic.current;
  const pri = ratios.economic.prior;
  const ee = economicEarnings(cur, wacc);
  const eePrior = pri ? economicEarnings(pri, wacc).value : null;
  const roic = cur.alternative.roic;
  const roicPrior = pri ? pri.alternative.roic : null;
  const roicChange: Ratio = !pri ? nm("There is no prior year in this run.") : !roic.ok ? nm(`ROIC this year: ${roic.nm}`) : !roicPrior!.ok ? nm(`ROIC the year before: ${roicPrior!.nm}`) : val(roic.value - roicPrior!.value);
  const rep = ratios.reported.current.nopatM;
  const nopatGap: Ratio = Math.abs(rep) < 1e-9 ? nm("Reported NOPAT is zero: the gap cannot be measured against it.") : val(Math.abs(cur.nopatM - rep) / Math.abs(rep));
  const leverage: Ratio = cur.balances.equityM <= 0 ? nm("Equity is zero or negative: net debt ÷ equity is not meaningful.") : cur.alternative.netFinancialLeverage;
  const ni = { current: ratios.reported.current.netIncomeM, prior: ratios.reported.prior?.netIncomeM ?? null };
  return {
    fyEnd: cur.end,
    roic,
    wacc,
    spread: ee.spreadOverWacc,
    ee: ee.value,
    eePrior,
    reported: reportedBasis(args.eps, ni, !!pri),
    diagnostics: { spread: ee.spreadOverWacc, roicChange, nopatGap, leverage, coverage: interestCoverage(args.statements) },
  };
}

// ——— Criteria ———

export type CriterionKey = "quality" | "quintile";

export interface CriterionFigure {
  label: string;
  display: string;
  source: FigSource;
  note?: string;
}

export interface LadderRow {
  id: string;
  grade: Grade;
  label: string;
  condition: string;
  hit: boolean;
}

export interface Criterion {
  key: CriterionKey;
  name: string;
  what: string;
  grade: Grade | null;
  /** The rule or band that fired, in words. */
  hit: { id: string; label: string; text: string } | null;
  /** "Trend not assessed: …", the EPS fallback, the universe. */
  notes: string[];
  nm: string | null;
  figures: CriterionFigure[];
  /** (grade − 3) / 2, from −1 to +1. */
  contribution: number | null;
  ladder: LadderRow[];
}

export interface Diagnostic {
  key: DiagnosticKey;
  label: string;
  formula: string;
  display: string;
  nm: string | null;
  source: FigSource;
}

export interface Rating {
  version: typeof RATING_VERSION;
  level: Level | null;
  word: string;
  /** Mean of the two grades, before rounding down. */
  score: number | null;
  criteria: [Criterion, Criterion];
  diagnostics: Diagnostic[];
  /** One line per n/m criterion, with its reason. */
  excluded: string[];
}

export const CRITERIA: { key: CriterionKey; name: string; what: string }[] = [
  { key: "quality", name: "Quality of earnings", what: "Does the business earn more than its capital costs, is that improving, and do reported earnings tell the same story?" },
  { key: "quintile", name: "ROIC by quintile", what: "How does the return on invested capital rank among US companies the same year?" },
];

/** The quality-of-earnings rules, in the order they are evaluated (the first that holds fires). */
export const QUALITY_RULES: { id: string; grade: Grade; label: string; condition: string }[] = [
  { id: "a", grade: 3, label: "Neutral EE", condition: "|ROIC − WACC| ≤ u: economic earnings are within the margin of the WACC estimate" },
  { id: "b", grade: 5, label: "Rising EE", condition: "Economic earnings positive and above the prior year's" },
  { id: "c", grade: 4, label: "Positive EE", condition: "Economic earnings positive, but not above the prior year (or no prior year to compare)" },
  { id: "d", grade: 1, label: "Misleading Trend", condition: "Economic earnings negative and below the prior year's, while reported EPS is positive and above the prior year's" },
  { id: "e", grade: 2, label: "False Positive", condition: "Economic earnings negative, in any other case (“Negative EE” when reported EPS is zero or negative)" },
];

export const QUINTILE_BANDS: { grade: Grade; condition: string }[] = [
  { grade: 5, condition: "ROIC ≥ 80th percentile (top 20%)" },
  { grade: 4, condition: "60th ≤ ROIC < 80th percentile" },
  { grade: 3, condition: "40th ≤ ROIC < 60th percentile" },
  { grade: 2, condition: "20th ≤ ROIC < 40th percentile" },
  { grade: 1, condition: "ROIC < 20th percentile (bottom 20%)" },
];

const contribution = (g: Grade | null) => (g === null ? null : (g - 3) / 2);
const ratioDisplay = (r: Ratio, f: (x: number) => string) => (r.ok ? f(r.value) : "n/m");

export function qualityOfEarnings(i: RatingInput, u: number = DEFAULT_NEUTRAL_BAND): Criterion {
  const base = CRITERIA[0];
  const rb = i.reported;
  const repLabel = rb.kind === "eps" ? "Reported diluted EPS" : "Reported net income (fallback)";
  const repShow = (x: number) => (rb.kind === "eps" ? eps(x) : money(x));
  const repSource: FigSource = rb.kind === "eps" ? { kind: "xbrl", tag: `us-gaap:${EPS_TAG}` } : { kind: "step", step: "4" };
  const figures: CriterionFigure[] = [
    { label: "ROIC", display: ratioDisplay(i.roic, pct), source: { kind: "step", step: "5" } },
    { label: "WACC", display: ratioDisplay(i.wacc, (x) => `${(x * 100).toFixed(2)}%`), source: { kind: "step", step: "5" } },
    { label: "ROIC − WACC", display: ratioDisplay(i.spread, signedPts), source: { kind: "step", step: "5" } },
    { label: "Neutral band u", display: `± ${unitText(u, "pts")}`, source: { kind: "rule" } },
    { label: "Economic earnings", display: ratioDisplay(i.ee, money), source: { kind: "step", step: "5" } },
    { label: "Economic earnings, prior year (this year's WACC)", display: i.eePrior === null ? "no prior year" : ratioDisplay(i.eePrior, money), source: { kind: "step", step: "5" } },
    { label: repLabel, display: repShow(rb.current), source: repSource, ...(rb.note ? { note: rb.note } : {}) },
    { label: `${repLabel}, prior year`, display: rb.prior === null ? "no prior year" : repShow(rb.prior), source: repSource },
  ];
  const result = (id: string | null, nmText: string | null, notes: string[], labelOverride?: string): Criterion => {
    const rule = id ? QUALITY_RULES.find((r) => r.id === id)! : null;
    const label = labelOverride ?? rule?.label ?? "";
    return {
      ...base,
      grade: rule?.grade ?? null,
      hit: rule ? { id: rule.id, label, text: `Rule ${rule.id} — ${label}: ${rule.condition}.` } : null,
      notes: [...notes, ...(rb.note ? [`${repLabel}: ${rb.note}.`] : [])],
      nm: nmText,
      figures,
      contribution: contribution(rule?.grade ?? null),
      ladder: QUALITY_RULES.map((r) => ({ ...r, label: r.id === id ? label : r.label, hit: r.id === id })),
    };
  };
  if (!i.spread.ok) return result(null, `ROIC − WACC: ${i.spread.nm}`, []);
  if (!i.ee.ok) return result(null, `Economic earnings: ${i.ee.nm}`, []);
  if (Math.abs(i.spread.value) <= u + 1e-9) return result("a", null, []);
  const ee = i.ee.value;
  // The trend: the prior year's EE (at this WACC) and the prior reported figure.
  const trendNm = i.eePrior === null ? "there is no prior year in this run" : !i.eePrior.ok ? `the prior year's economic earnings are not meaningful (${i.eePrior.nm})` : null;
  const notes = trendNm ? [`Trend not assessed: ${trendNm}.`] : [];
  const prior = trendNm ? null : (i.eePrior as { ok: true; value: number }).value;
  if (ee > 0) return result(prior !== null && ee > prior ? "b" : "c", null, notes);
  const repPositive = rb.current > 0;
  const misleading = prior !== null && ee < prior && repPositive && rb.prior !== null && rb.current > rb.prior;
  if (misleading) return result("d", null, notes);
  return result("e", null, notes, repPositive ? "False Positive" : "Negative EE");
}

export function roicQuintile(i: RatingInput, files: QuintileFile[] = QUINTILE_FILES): Criterion {
  const base = CRITERIA[1];
  const file = quintileFileFor(i.fyEnd, files);
  const figures: CriterionFigure[] = [{ label: "ROIC (adjusted, this run)", display: ratioDisplay(i.roic, pct), source: { kind: "step", step: "5" } }];
  if (file) figures.push(...file.cutoffs.map((c, k) => ({ label: `${(k + 1) * 20}th percentile, ${file.frame}`, display: pct(c), source: { kind: "frames" as const, frame: file.frame } })));
  const notes = file ? [`Universe: ${universeLabel(file)}, retrieved ${file.retrieved}.`] : [];
  const ladder = (g: Grade | null): LadderRow[] => QUINTILE_BANDS.map((b) => ({ id: `q${b.grade}`, grade: b.grade, label: QUINTILE_WORD[b.grade], condition: b.condition, hit: b.grade === g }));
  const out = (g: Grade | null, nmText: string | null): Criterion => ({
    ...base,
    grade: g,
    hit: g === null ? null : { id: `q${g}`, label: QUINTILE_WORD[g], text: `${QUINTILE_BANDS.find((b) => b.grade === g)!.condition} of ${file!.frame}.` },
    notes,
    nm: nmText,
    figures,
    contribution: contribution(g),
    ladder: ladder(g),
  });
  if (!i.roic.ok) return out(null, `ROIC: ${i.roic.nm}`);
  if (!file) return out(null, `No universe snapshot for CY${frameYearFor(i.fyEnd)} (the calendar year of this fiscal year).`);
  return out(quintileGrade(i.roic.value, file.cutoffs), null);
}

// ——— Diagnostics ———

export const DIAGNOSTICS: { key: DiagnosticKey; label: string; formula: string; unit: "pts" | "%" | "x"; source: FigSource }[] = [
  { key: "spread", label: "ROIC − WACC", formula: "return on net operating assets minus the cost of capital", unit: "pts", source: { kind: "step", step: "5" } },
  { key: "roicChange", label: "Change in ROIC", formula: "ROIC this year minus ROIC the year before, same method", unit: "pts", source: { kind: "step", step: "5" } },
  { key: "nopatGap", label: "Hidden-items gap", formula: "|economic NOPAT − reported NOPAT| ÷ |reported NOPAT|", unit: "%", source: { kind: "step", step: "4" } },
  { key: "leverage", label: "Net debt ÷ equity", formula: "net financial leverage; negative is net cash", unit: "x", source: { kind: "step", step: "5" } },
  { key: "coverage", label: "Interest coverage", formula: "reported operating income ÷ interest expense", unit: "x", source: { kind: "step", step: "4" } },
];

function diagnosticsOf(i: RatingInput): Diagnostic[] {
  return DIAGNOSTICS.map((d) => {
    const r = i.diagnostics[d.key];
    return { key: d.key, label: d.label, formula: d.formula, source: d.source, display: r.ok ? (d.unit === "pts" ? signedPts(r.value) : unitText(r.value, d.unit)) : "n/m", nm: r.ok ? null : r.nm };
  });
}

// ——— The rating ———

/** Rounds down; the float noise of a mean is cleared first (4.5 → 4, 5 → 5). */
export const roundDown = (x: number) => Math.floor(Math.round(x * 1e9) / 1e9);

export function ratingFor(input: RatingInput, opts: { neutralBand?: number; files?: QuintileFile[] } = {}): Rating {
  const criteria: [Criterion, Criterion] = [qualityOfEarnings(input, opts.neutralBand ?? DEFAULT_NEUTRAL_BAND), roicQuintile(input, opts.files)];
  const diagnostics = diagnosticsOf(input);
  const excluded = criteria.filter((c) => c.nm).map((c) => `${c.name}: n/m — ${c.nm}`);
  if (excluded.length) return { version: RATING_VERSION, level: null, word: "Not rated", score: null, criteria, diagnostics, excluded };
  const score = (criteria[0].grade! + criteria[1].grade!) / 2;
  const level = Math.min(5, Math.max(1, roundDown(score))) as Level;
  return { version: RATING_VERSION, level, word: LEVEL_WORD[level], score, criteria, diagnostics, excluded };
}

export const DISCLAIMER = "For educational purposes only; not investment advice. Business-strength rating only: no market data, no valuation, no price target.";

const scoreText = (x: number) => (Number.isInteger(x) ? String(x) : x.toFixed(1));

/** The scene's caption, from the grades: each criterion, its rule or quintile, the mean and the level. */
export function ratingCaption(company: string, r: Rating): string {
  if (r.level === null) return `${company} is not rated: ${r.excluded.join("; ")}.`;
  const [q, k] = r.criteria;
  return `${company} rates ${r.word}: quality of earnings ${q.grade} (rule ${q.hit!.id}, ${q.hit!.label}) and ROIC ${q.figures[0].display} in the ${k.hit!.label} of US companies (${k.grade}); the mean ${scoreText(r.score!)} rounds down to ${r.level}.`;
}

/** The method as the Methodology page and the report print it. */
export const RATING_METHOD = {
  version: RATING_VERSION,
  criteria: CRITERIA,
  quality: QUALITY_RULES,
  quintile: QUINTILE_BANDS,
  levels: ([5, 4, 3, 2, 1] as const).map((l) => ({ level: l, word: LEVEL_WORD[l], means: l === 5 ? "5" : `${l}–${l}.5` })),
  diagnostics: DIAGNOSTICS,
};
