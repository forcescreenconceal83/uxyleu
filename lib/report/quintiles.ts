// Step 8 — ROIC by quintile (lib/report/rating.ts, criterion 2): the run's adjusted ROIC against
// the quintile cut-offs of US companies for the same calendar year, from dated snapshots in
// data/market/roic-quintiles-<year>.json (written once by scripts/roic-quintiles.script.ts from
// the SEC XBRL frames API; never fetched at runtime). The universe is measured on a reported
// basis, so the comparison is labelled as such. Pure, unit-tested.

export interface QuintileFile {
  source: string;
  url: string;
  /** The frames period of the operating income ("CY2014"); balances at `${frame}Q4I`. */
  frame: string;
  year: number;
  retrieved: string;
  method: string;
  taxRate: number;
  tags: Record<string, string[]>;
  universe: { candidates: number; kept: number };
  exclusions: Record<string, number>;
  /** Companies of the kept universe with |ROIC| above 100% (kept, counted for transparency). */
  extremeAbs100: number;
  /** p20, p40, p60, p80 of the kept universe's ROIC. */
  cutoffs: [number, number, number, number];
}

export type Grade = 1 | 2 | 3 | 4 | 5;

const DAY = 86_400_000;

/**
 * The calendar year a fiscal year is compared with: the one holding most of it (the frames API
 * files an annual fact under the calendar year it fits best). A year ending 25 Jan 2015 → 2014.
 */
export function frameYearFor(fyEnd: string): number {
  return new Date(Date.parse(`${fyEnd}T00:00:00Z`) - 182 * DAY).getUTCFullYear();
}

/** The snapshot for the run's calendar year; null when there is none (never the nearest year). */
export function quintileFileFor(fyEnd: string, files: QuintileFile[]): QuintileFile | null {
  const y = frameYearFor(fyEnd);
  return files.find((f) => f.year === y) ?? null;
}

/** ROIC ≥ p80 → 5, ≥ p60 → 4, ≥ p40 → 3, ≥ p20 → 2, else 1 (an edge belongs to the better band). */
export function quintileGrade(roic: number, cutoffs: QuintileFile["cutoffs"]): Grade {
  const e = 1e-9;
  const [p20, p40, p60, p80] = cutoffs;
  return roic >= p80 - e ? 5 : roic >= p60 - e ? 4 : roic >= p40 - e ? 3 : roic >= p20 - e ? 2 : 1;
}

export const QUINTILE_WORD: Record<Grade, string> = { 5: "top 20%", 4: "60–80th percentile", 3: "40–60th percentile", 2: "20–40th percentile", 1: "bottom 20%" };

/** Linear-interpolation percentile (the common "type 7"): p in [0, 1] over sorted values. */
export function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return Number.NaN;
  const h = (sorted.length - 1) * p;
  const lo = Math.floor(h);
  const hi = Math.ceil(h);
  return sorted[lo] + (h - lo) * (sorted[hi] - sorted[lo]);
}

/** The four cut-offs of a list of ROICs (non-finite values dropped). */
export function cutoffsOf(values: number[]): QuintileFile["cutoffs"] {
  const s = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  return [percentile(s, 0.2), percentile(s, 0.4), percentile(s, 0.6), percentile(s, 0.8)];
}

/** "US companies, reported basis (SEC XBRL frames, CY2014, n = 2,871)". */
export const universeLabel = (f: QuintileFile) => `US companies, reported basis (SEC XBRL frames, ${f.frame}, n = ${f.universe.kept.toLocaleString("en-US")})`;
