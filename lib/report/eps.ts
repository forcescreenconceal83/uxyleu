// Step 8 — reported diluted EPS for the quality-of-earnings criterion (lib/report/rating.ts):
// us-gaap EarningsPerShareDiluted from EDGAR's companyfacts, 10-K, annual duration, both years
// read from the run's own filing (the prior year as restated there, so that a stock split
// keeps the two comparable), else the prior year's own 10-K, said so. When either year is
// missing, the criterion falls back to net income for both years, labelled. Pure, unit-tested.

import { isAnnual, type CompanyFactsJson } from "../finance/facts";

export const EPS_TAG = "EarningsPerShareDiluted";
export const EPS_UNIT = "USD/shares";

export interface EpsPoint {
  value: number;
  end: string;
  accession: string;
}

export interface RunEps {
  current: EpsPoint | null;
  prior: EpsPoint | null;
  /** The prior year was not in the run's filing: it comes from another 10-K. */
  priorFromOtherFiling: boolean;
}

/** The reported basis the criterion compares: diluted EPS (in $) or, as a fallback, net income (in M$). */
export interface ReportedBasis {
  kind: "eps" | "netIncome";
  current: number;
  prior: number | null;
  /** Shown next to the figures ("fallback: net income (EPS not in XBRL)"); null for EPS. */
  note: string | null;
}

type Row = CompanyFactsJson["facts"][string][string]["units"][string][number];

/** The two years' diluted EPS of the run's filing; nulls when not reported. */
export function epsFrom(json: Pick<CompanyFactsJson, "facts">, accession: string, periodEnd: string, priorEnd: string | null): RunEps {
  const rows: Row[] = (json.facts["us-gaap"]?.[EPS_TAG]?.units[EPS_UNIT] ?? []).filter((r) => /^10-K/.test(r.form) && !!r.start && isAnnual(r.start, r.end));
  const pick = (end: string | null, accn: string | null) => {
    if (!end) return null;
    const r = rows.find((x) => x.end === end && (accn === null || x.accn === accn));
    return r ? { value: r.val, end: r.end, accession: r.accn } : null;
  };
  const current = pick(periodEnd, accession);
  const own = pick(priorEnd, accession);
  // The earliest other 10-K reporting the prior year, when the run's filing does not.
  const other = own || !priorEnd ? null : (rows.filter((r) => r.end === priorEnd && r.accn !== accession).sort((a, b) => a.filed.localeCompare(b.filed))[0] ?? null);
  const prior = own ?? (other ? { value: other.val, end: other.end, accession: other.accn } : null);
  return { current, prior, priorFromOtherFiling: !own && !!other };
}

/** EPS when both years are there (or the run has no prior year); otherwise net income for both years. */
export function reportedBasis(eps: RunEps | null, netIncomeM: { current: number; prior: number | null }, hasPrior: boolean): ReportedBasis {
  if (eps?.current && (!hasPrior || eps.prior)) {
    return { kind: "eps", current: eps.current.value, prior: hasPrior ? eps.prior!.value : null, note: eps.priorFromOtherFiling ? "prior year from the prior year's own 10-K" : null };
  }
  const why = !eps ? "EPS could not be read from SEC EDGAR" : "EPS not in XBRL";
  return { kind: "netIncome", current: netIncomeM.current, prior: hasPrior ? netIncomeM.prior : null, note: `fallback: net income (${why})` };
}
