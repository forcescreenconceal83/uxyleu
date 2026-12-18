// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
// Default assumptions chosen from the filing itself (docs/decisions.md), not
// fixed case values. Only how a default is chosen lives here; the formulas
// that use the assumptions are unchanged (lib/finance). Every default says
// where it comes from (a "pill"), why, and how it was calculated.
// - Lease discount rate, pre-ASC 842: the implied cost of debt (interest
//   expense / average total debt), else the 10-year Treasury (FRED DGS10),
//   else "rate needed" (the analyst enters one).
// - Lease interest rate, ASC 842: nothing is capitalised again, but the interest
//   inside operating lease cost (rate × average operating-lease liability) is
//   added back to operating income (Mauboussin & Callahan, 2022). The rate: the
//   disclosed weighted-average discount rate, else the implied cost of debt,
//   else the 10-year Treasury, else "rate needed".
// - The 10-year Treasury: the FRED route, else the dated snapshot in
//   data/market/dgs10.json.
// - "Thereafter" years: ceil(thereafter / last yearly payment), minimum 1.
// - Tax: the effective rate; when it is unusual (below 0%, above 50%, or of
//   the opposite sign to pre-tax income, lib/finance/taxSanity.ts) the
//   statutory rate, until the one-off tax item is taken out.
// - Operating cash 2% of sales and other income removed, after Mauboussin &
//   Callahan (2022). Every pill names its source (lib/reformulate/sources.ts).
// Pure, unit-tested.

import { findFact, type FactSet } from "../finance/facts";
import type { Statements } from "../finance/mapping";
import { computeReformulation, type Reformulation } from "../finance/reformulation";
import type { SettledRow } from "../finance/adjustments";
import type { MappingChoice } from "../finance/mapping";
import { LEASE_DISCOUNT_RATE_TAG } from "../finance/tags";
import { taxSanity } from "../finance/taxSanity";
import type { LeaseRegime } from "../filing/leaseRegime";
import { operatingLeaseLiabilityM } from "../finance/reformulation";
import { dgs10Snapshot } from "../roic/market";
import { REFERENCE_ASSUMPTIONS, type AssumptionKey, type Assumptions } from "./decisions";
import { SOURCES, type SourceId } from "./sources";
import { num } from "./story";

export type Pill =
  | "from the 10-K"
  | "from the 10-K · implied"
  | "from the 10-K · pre-tax cost of debt (Damodaran)"
  | "market rate (FRED DGS10)"
  | "statutory rate · effective rate unusual"
  | typeof SOURCES.mauboussin2022.short
  | "rate needed";

export interface DefaultMeta {
  pill: Pill;
  why: string;
  /** How the value was obtained, with the figures ("46.1 / avg(1,401.8; 1,376.8) = 3.32%"). */
  calc: string;
  /** The published reference behind the default (shown with its link in the drawer). */
  sourceId?: SourceId;
}

export interface FredRate {
  /** As a fraction (1.80% → 0.018). */
  rate: number;
  date: string;
}

export interface DataDefaults {
  assumptions: Assumptions;
  meta: Partial<Record<AssumptionKey, DefaultMeta>>;
  /** Pre-ASC 842 without any rate: the analyst must enter one (blocks the confirmation). */
  leaseRateNeeded: boolean;
  /** ASC 842: the disclosed weighted-average discount rate of operating leases (the lease interest rate's default). */
  disclosedLeaseRate: number | null;
  /** The cost of debt could not be computed: the caller fetches the FRED rate. */
  wantsFred: boolean;
}

const pct = (x: number, d = 2) => `${(x * 100).toFixed(d)}%`;

/** Debt for the cost of debt: financial liability lines (debt, capital and finance leases), not ASC 842 operating-lease liabilities. */
export function totalDebtM(st: Statements | null): number | null {
  if (!st) return null;
  const lines = st.sections
    .filter((s) => s.key === "cl" || s.key === "ncl")
    .flatMap((s) => s.lines)
    .filter((l) => l.side === "financial" && l.status !== "needs_mapping" && l.key !== "opLeaseCurrent" && l.key !== "opLeaseNoncurrent");
  return lines.reduce((s, l) => s + l.valueM, 0);
}

/** Interest expense / average total debt of the two year ends (or the year end alone). Null when either is missing or zero. */
export function impliedCostOfDebt(current: Statements, prior: Statements | null): { rate: number; calc: string } | null {
  const ie = current.nonop.find((l) => l.key === "interestExpense");
  if (!ie?.source || ie.valueM <= 0) return null;
  const now = totalDebtM(current) ?? 0;
  const before = prior ? totalDebtM(prior) : null;
  const avg = before !== null ? (now + before) / 2 : now;
  if (avg <= 0) return null;
  const rate = ie.valueM / avg;
  const calc = before !== null ? `${num(ie.valueM)} / avg(${num(now)}; ${num(before)}) = ${pct(rate)}` : `${num(ie.valueM)} / ${num(now)} = ${pct(rate)}`;
  return { rate, calc };
}

/** ceil(thereafter / the last non-zero yearly payment), minimum 1; null without a schedule or a thereafter amount. */
export function thereafterYears(schedule: number[] | null): { years: number; calc: string } | null {
  if (!schedule || schedule.length < 6 || !(schedule[5] > 0)) return null;
  const last = [...schedule.slice(0, 5)].reverse().find((x) => x > 0);
  if (!last) return { years: 1, calc: `no yearly payment before “thereafter”: 1 year` };
  const ratio = schedule[5] / last;
  const years = Math.max(1, Math.ceil(ratio - 1e-9));
  return { years, calc: `${num(schedule[5])} / ${num(last)} = ${ratio.toFixed(2)} → ${years} year${years === 1 ? "" : "s"}` };
}

/** The US federal statutory rate as the pill words it. */
export const STATUTORY_WORDS = "US federal statutory rate (21% from 2018, 35% before)";

export function dataDefaults(input: { facts: FactSet; current: Statements; prior: Statements | null; regime: LeaseRegime; capitalise: boolean; fred: FredRate | null; reclassifiedTaxM?: number }): DataDefaults {
  const { current, prior, regime, capitalise } = input;
  // FRED first; offline, the dated snapshot (data/market/dgs10.json) when it holds this fiscal-year end.
  const snap = input.fred ? null : dgs10Snapshot(input.facts.periodEnd);
  const fred: (FredRate & { snapshot?: string }) | null = input.fred ?? (snap ? { rate: snap.rate, date: snap.date, snapshot: snap.retrieved } : null);
  const fredWords = (f: FredRate & { snapshot?: string }) => `10-year Treasury (DGS10) on ${f.date}: ${pct(f.rate)}${f.snapshot ? ` (stored value, retrieved ${f.snapshot})` : ""}`;
  const a: Assumptions = { ...REFERENCE_ASSUMPTIONS };
  const meta: DataDefaults["meta"] = {};

  const tax = current.tax.valueM;
  const pre = current.pretax.valueM;
  const R = input.reclassifiedTaxM ?? 0;
  const sanity = taxSanity(tax, R, pre);
  const effCalc = pre ? (R ? `(${num(tax)} − ${num(R)}) / ${num(pre)} = ${pct((tax - R) / pre, 1)}` : `${num(tax)} / ${num(pre)} = ${pct(tax / pre, 1)}`) : "pre-tax income not reported";
  a.taxRate = null;
  if (sanity.unusual && current.pretax.source) {
    const st = current.statutoryRate;
    a.taxMode = "statutory";
    meta.taxMode = {
      pill: "statutory rate · effective rate unusual",
      why: `${sanity.reason} Using it would make NOPAT meaningless, so the statutory rate is used until the one-off item is taken out.`,
      calc: `effective ${effCalc}; statutory ${pct(st.value, 0)}: ${st.source ? "from the income-taxes Note" : STATUTORY_WORDS}`,
    };
  } else {
    a.taxMode = "effective";
    meta.taxMode = { pill: "from the 10-K", why: R ? "Income tax less the one-off tax items taken out, divided by pre-tax income, from the 10-K." : "Income tax divided by pre-tax income, from the 10-K.", calc: effCalc };
  }
  a.operatingCashPct = 0.02;
  meta.operatingCashPct = {
    pill: SOURCES.mauboussin2022.short,
    why: "Steady-state companies need about 2% of revenue as operating cash; less predictable or fast-growing companies up to 5% (Mauboussin & Callahan, Return on Invested Capital, Morgan Stanley Counterpoint Global, 2022).",
    calc: `2% × sales ${num(current.revenue.valueM)} = ${num(0.02 * current.revenue.valueM)}`,
    sourceId: "mauboussin2022",
  };
  a.nonOperatingOut = true;
  meta.nonOperatingOut = { pill: SOURCES.mauboussin2022.short, why: "NOPAT is unaltered by interest income or expense, and non-operating assets such as investments are left out of invested capital.", calc: "removed from NOPAT", sourceId: "mauboussin2022" };

  const disclosed = findFact(input.facts, LEASE_DISCOUNT_RATE_TAG, "current", "instant", "pure");
  const disclosedLeaseRate = disclosed ? disclosed.valueM : null;

  let leaseRateNeeded = false;
  let wantsFred = false;
  if (regime === "asc840" && capitalise) {
    const cod = impliedCostOfDebt(current, prior);
    const why = "Operating lease commitments are discounted at the company's pre-tax cost of debt (Damodaran, NYU Stern).";
    if (cod) {
      a.leaseRate = cod.rate;
      meta.leaseRate = { pill: "from the 10-K · pre-tax cost of debt (Damodaran)", why, calc: `interest expense / average debt: ${cod.calc}`, sourceId: "damodaranLeases" };
    } else if (fred) {
      // The stored value stands in until the FRED route answers.
      wantsFred = !input.fred;
      a.leaseRate = fred.rate;
      meta.leaseRate = { pill: "market rate (FRED DGS10)", why: `${why} No debt or no interest expense is reported, so the 10-year Treasury yield is used.`, calc: fredWords(fred), sourceId: "damodaranLeases" };
    } else {
      wantsFred = true;
      leaseRateNeeded = true;
      a.leaseRate = 0;
      meta.leaseRate = { pill: "rate needed", why: `${why} No debt, no interest expense and no market rate are available: enter a rate.`, calc: "no rate available", sourceId: "damodaranLeases" };
    }
    const schedule = current.leaseSchedule ? current.leaseSchedule.payments.map((p) => p.valueM) : null;
    const t = thereafterYears(schedule);
    if (t) {
      a.thereafterYears = t.years;
      meta.thereafterYears = { pill: "from the 10-K · implied", why: "The amount after year 5 is spread evenly over the following years (Damodaran's approach); the number of years is our rule: thereafter ÷ year-5 payment, rounded up.", calc: t.calc, sourceId: "damodaranSession7" };
    }
  }
  const liabilityM = regime === "asc842" ? operatingLeaseLiabilityM(current) : null;
  if (liabilityM && liabilityM > 0) {
    const before = operatingLeaseLiabilityM(prior);
    const avg = before !== null ? (liabilityM + before) / 2 : liabilityM;
    const base = before !== null ? `avg(${num(liabilityM)}; ${num(before)}) = ${num(avg)}` : `${num(liabilityM)} (year-end; no earlier year-end in the run)`;
    const interest = (rate: number) => `average operating-lease liability ${base}; ${pct(rate)} × ${num(avg)} = ${num(rate * avg)} M$`;
    const why = "Under ASC 842 the lease liability is in net debt, so the interest inside operating lease cost is moved out of operating expenses: added back to operating income for NOPAT and counted as financing (Mauboussin & Callahan, 2022).";
    const cod = impliedCostOfDebt(current, prior);
    const src = { pill: SOURCES.mauboussin2022.short, sourceId: "mauboussin2022" as const };
    if (disclosedLeaseRate !== null && disclosedLeaseRate > 0) {
      a.leaseRate = disclosedLeaseRate;
      meta.leaseRate = { ...src, why: `${why} The rate is the weighted-average discount rate of operating leases disclosed in the 10-K.`, calc: `${LEASE_DISCOUNT_RATE_TAG} (${disclosed!.fact.end}) ${pct(disclosedLeaseRate)}; ${interest(disclosedLeaseRate)}` };
    } else if (cod) {
      a.leaseRate = cod.rate;
      meta.leaseRate = { ...src, why: `${why} No lease discount rate is disclosed: the implied cost of debt is used.`, calc: `interest expense / average debt ${cod.calc}; ${interest(cod.rate)}` };
    } else if (fred) {
      // The stored value stands in until the FRED route answers.
      wantsFred = !input.fred;
      a.leaseRate = fred.rate;
      meta.leaseRate = { ...src, why: `${why} No lease discount rate and no interest expense are disclosed: the 10-year Treasury yield is used.`, calc: `${fredWords(fred)}; ${interest(fred.rate)}` };
    } else {
      wantsFred = true;
      leaseRateNeeded = true;
      a.leaseRate = 0;
      meta.leaseRate = { pill: "rate needed", sourceId: "mauboussin2022", why: `${why} No lease discount rate, no interest expense and no market rate are available: enter a rate.`, calc: "no rate available" };
    }
  }
  return { assumptions: a, meta, leaseRateNeeded, disclosedLeaseRate, wantsFred };
}

/** What NOPAT and NOA would be with one assumption changed, nothing saved (the assumption drawer's preview). */
export function previewAssumption<K extends AssumptionKey>(facts: FactSet, rows: SettledRow[], assumptions: Assumptions, choices: MappingChoice[], key: K, value: Assumptions[K]): Reformulation {
  return computeReformulation(facts, rows, { ...assumptions, [key]: value }, choices);
}
