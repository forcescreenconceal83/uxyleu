// Which present tags make up a statement section: the combination that adds
// up to the section's reported subtotal (docs/decisions.md). companyfacts
// mixes face-statement lines with their note breakdowns, so summing every tag
// would double count; the fit finds the face lines. Fits that include every
// present face-line anchor are preferred, then the fewest tags (a face line
// over its breakdown). Two different fits of the same size are ambiguous: the
// analyst picks one. Pure, unit-tested.

export interface FitOption {
  /** The line (LineDef key) this tag stands for. */
  line: string;
  tag: string;
  valueM: number;
  /** Sign of the line in the subtotal (+1 assets; −1 e.g. interest expense in pre-tax income). */
  sign?: 1 | -1;
  anchor?: boolean;
  /** The tag can also stand for a line of another section: never picked by the no-fit fallback. */
  shared?: boolean;
}

export type FitStatus = "fit" | "ambiguous" | "none";

export interface FitResult {
  status: FitStatus;
  /** The fit in use: the only one, or the first of the ambiguous ones (until the analyst picks). */
  chosen: FitOption[];
  /** Every fit of the winning size (one when status is "fit"). */
  fits: FitOption[][];
  /** subtotal − Σ chosen (0 for a fit within tolerance). */
  residualM: number;
}

/**
 * The rounding allowed by the coarsest print scale all values share: millions → 0.5 M$ (half a unit);
 * thousands → 0.0015 M$ (1.5 units: XBRL facts of a sum can differ from its parts by one thousand).
 */
export function toleranceFor(valuesM: number[]): number {
  const millions = valuesM.every((v) => Math.abs(v - Math.round(v)) < 1e-9);
  return millions ? 0.5 : 0.0015;
}

const key = (fit: FitOption[]) =>
  fit
    .map((o) => `${o.line}:${o.tag}`)
    .sort()
    .join("|");

/**
 * Every exact combination (at most one tag per line) of `options` that adds
 * up to `totalM` within `tolerance`, starting from `baseM` (e.g. operating income).
 */
export function fitSection(totalM: number, options: FitOption[], tolerance = toleranceFor([totalM, ...options.map((o) => o.valueM)]), baseM = 0): FitResult {
  // Per line, one option per distinct value (two tags with the same value are the same line).
  const lines = new Map<string, FitOption[]>();
  for (const o of options) {
    const list = lines.get(o.line) ?? [];
    if (!list.some((x) => Math.abs(x.valueM - o.valueM) < 1e-9)) list.push(o);
    lines.set(o.line, list);
  }
  const groups = [...lines.values()];
  const solutions: FitOption[][] = [];
  const pick: FitOption[] = [];
  const walk = (i: number, sum: number) => {
    if (i === groups.length) {
      if (Math.abs(totalM - sum) <= tolerance) solutions.push([...pick]);
      return;
    }
    walk(i + 1, sum);
    for (const o of groups[i]) {
      pick.push(o);
      walk(i + 1, sum + (o.sign ?? 1) * o.valueM);
      pick.pop();
    }
  };
  walk(0, baseM);

  const anchors = new Set(options.filter((o) => o.anchor).map((o) => o.line));
  const anchored = solutions.filter((s) => [...anchors].every((a) => s.some((o) => o.line === a)));
  const pool = anchored.length ? anchored : solutions;
  if (!pool.length) {
    // No exact fit: the anchors, then each other line's first tag while it brings the sum closer;
    // the remainder is left unclassified for the analyst.
    const chosen = groups.filter((g) => g[0].anchor).map((g) => g[0]);
    let sum = chosen.reduce((s, o) => s + (o.sign ?? 1) * o.valueM, baseM);
    for (const g of groups) {
      if (g[0].anchor || g[0].shared) continue;
      const next = sum + (g[0].sign ?? 1) * g[0].valueM;
      if (Math.abs(totalM - next) < Math.abs(totalM - sum)) {
        chosen.push(g[0]);
        sum = next;
      }
    }
    return { status: "none", chosen, fits: [], residualM: totalM - sum };
  }
  const size = Math.min(...pool.map((s) => s.length));
  const best = pool.filter((s) => s.length === size);
  const unique = [...new Map(best.map((s) => [key(s), s])).values()];
  const chosen = unique[0];
  return {
    status: unique.length === 1 ? "fit" : "ambiguous",
    chosen,
    fits: unique,
    residualM: totalM - chosen.reduce((s, o) => s + (o.sign ?? 1) * o.valueM, baseM),
  };
}

/** The fit the analyst picked (by its tags), if it is one of the fits. */
export function pickFit(result: FitResult, tags: string[]): FitOption[] | null {
  const want = [...tags].sort().join("|");
  return result.fits.find((f) => f.map((o) => o.tag).sort().join("|") === want) ?? null;
}
