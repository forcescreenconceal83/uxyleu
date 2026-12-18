// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
// XBRL company facts for one analysis run (CLAUDE.md §4): the us-gaap facts
// of the run's 10-K and of the prior year's 10-K, for the fiscal year and the
// year before, trimmed from EDGAR's ~4 MB companyfacts file. Every fact keeps
// its tag, period, unit and accession. Pure, unit-tested; the server fetches.

export interface Fact {
  tag: string;
  unit: string;
  /** As reported in XBRL (USD, not thousands). */
  val: number;
  /** Durations only. */
  start?: string;
  end: string;
  accn: string;
  form: string;
  filed: string;
}

export interface FactSet {
  cik: number;
  accession: string;
  /** The prior year's own 10-K, for prior-year facts the run's filing does not repeat. */
  priorAccession: string | null;
  periodEnd: string;
  priorEnd: string | null;
  facts: Fact[];
  url: string;
  fetchedAt: string;
}

/** The parts of EDGAR's companyfacts JSON that are read. */
export interface CompanyFactsJson {
  cik: number;
  facts: Record<string, Record<string, { units: Record<string, { start?: string; end: string; val: number; accn: string; form: string; filed: string; fy?: number; fp?: string }[]> }>>;
}

const DAY = 86_400_000;
const days = (start: string, end: string) => Math.round((Date.parse(end) - Date.parse(start)) / DAY);
/** A fiscal year: 52 or 53 weeks (364 / 371 days), or a calendar year. */
export const isAnnual = (start: string, end: string) => {
  const d = days(start, end);
  return d >= 350 && d <= 380;
};

const UNITS = new Set(["USD", "pure"]);

/** Every us-gaap fact as one flat row (only the given tags, when set). */
function flatten(json: CompanyFactsJson, tags?: Set<string>): Fact[] {
  const out: Fact[] = [];
  for (const [tag, concept] of Object.entries(json.facts["us-gaap"] ?? {})) {
    if (tags && !tags.has(tag)) continue;
    for (const [unit, rows] of Object.entries(concept.units)) {
      if (!UNITS.has(unit)) continue;
      for (const r of rows) {
        if (!/^10-K/.test(r.form)) continue;
        if (r.start && !isAnnual(r.start, r.end)) continue;
        out.push({ tag, unit, val: r.val, ...(r.start ? { start: r.start } : {}), end: r.end, accn: r.accn, form: r.form, filed: r.filed });
      }
    }
  }
  return out;
}

/**
 * The run's facts: its period end is the latest annual duration end in the
 * accession; the prior end the latest one before it (within ~13 months); the
 * prior accession the earliest 10-K reporting that prior year as its own.
 */
export function trimFacts(json: CompanyFactsJson, accession: string, meta: { url: string; fetchedAt: string }, tags?: Set<string>): FactSet {
  const all = flatten(json, tags);
  const mine = all.filter((f) => f.accn === accession);
  const ends = [...new Set(mine.filter((f) => f.start).map((f) => f.end))].sort();
  const periodEnd = ends.at(-1);
  if (!periodEnd) throw new Error(`No annual XBRL facts for ${accession}`);
  const priorEnd = ends.filter((e) => e < periodEnd && days(e, periodEnd) <= 400).at(-1) ?? null;
  const priorAccession = priorEnd
    ? (all
        .filter((f) => f.accn !== accession && f.end === priorEnd && f.start && f.filed < (mine[0]?.filed ?? "9999"))
        .sort((a, b) => a.filed.localeCompare(b.filed))[0]?.accn ?? null)
    : null;
  const keep = new Set([accession, priorAccession]);
  const ends2 = new Set([periodEnd, priorEnd]);
  const facts = all.filter((f) => keep.has(f.accn) && ends2.has(f.end) && (f.accn === accession || f.end === priorEnd));
  // One row per tag, period, unit and accession (companyfacts repeats facts under several frames).
  const seen = new Set<string>();
  const unique = facts.filter((f) => {
    const k = `${f.tag}|${f.unit}|${f.start ?? ""}|${f.end}|${f.accn}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return { cik: json.cik, accession, priorAccession, periodEnd, priorEnd, facts: unique, url: meta.url, fetchedAt: meta.fetchedAt };
}

export type Period = "current" | "prior";

export interface FoundFact {
  fact: Fact;
  valueM: number;
}

/**
 * A tag's value for a period: the run's own filing first; for the prior year,
 * the prior year's 10-K when the run's filing does not repeat the tag.
 */
export function findFact(set: FactSet, tag: string, period: Period, kind: "duration" | "instant", unit = "USD"): FoundFact | null {
  const end = period === "current" ? set.periodEnd : set.priorEnd;
  if (!end) return null;
  const match = (accn: string | null) => set.facts.find((f) => f.tag === tag && f.unit === unit && f.end === end && f.accn === accn && (kind === "duration") === !!f.start);
  const f = match(set.accession) ?? (period === "prior" ? match(set.priorAccession) : undefined);
  return f ? { fact: f, valueM: unit === "USD" ? f.val / 1e6 : f.val } : null;
}
