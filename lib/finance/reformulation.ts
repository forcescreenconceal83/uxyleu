// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
// Step 4 in one call: the mapped statements, the settled items and the
// assumptions in force → NOPAT and NOA for the run's year and the year before,
// plus the "basic" reformulation (no footnote adjustments, NOPAT = net income
// + after-tax net interest) used for the reference check. Pure, unit-tested.

import { regimeByDate } from "../filing/leaseRegime";
import type { Assumptions } from "../reformulate/decisions";
import { itemAdjustments, type ItemAdjustments, type Locate, type SettledRow } from "./adjustments";
import { locateItem, locationIndex, type ItemLocation } from "./itemLocation";
import type { FactSet, Period } from "./facts";
import { impliedLeaseInterest, leasePV, leaseRegimeFor, type LeasePv, type LeaseRegimeInfo } from "./leases";
import { mapStatements, type Issue, type MappingChoice, type Statements } from "./mapping";
import type { PrintedInput } from "./printedLines";
import { computeNopat, type NopatResult } from "./nopat";
import { reformulateBalanceSheet, type BalanceSheet } from "./reformulate";
import { provisionalTax, taxSanity, type ProvisionalTax, type TaxSanity } from "./taxSanity";

export interface LeaseResult {
  regime: LeaseRegimeInfo;
  capitalised: boolean;
  /** Why not, when the regime would allow it. */
  note: string;
  schedule: number[] | null;
  /** "XBRL" (tags with their accession) or "analyst" (entered, journaled). */
  scheduleSource: "XBRL" | "analyst" | null;
  pv: LeasePv | null;
  interestM: number;
  /** Σ schedule vs the step-3 lease item's amount (current year). */
  totalCheck: { scheduleM: number; itemM: number; ok: boolean } | null;
  /**
   * ASC 842: the interest inside operating lease cost, rate × average operating-lease liability
   * (Mauboussin & Callahan, 2022). Added back to operating income like the implied interest of
   * capitalised leases; the right-of-use asset and the liability stay where they are.
   */
  embedded: EmbeddedLeaseInterest | null;
}

export interface EmbeddedLeaseInterest {
  rate: number;
  /** Operating-lease liabilities (current + non-current) at the year-end. */
  currentM: number;
  /** At the year-end before; null when the run has no earlier year-end. */
  priorM: number | null;
  averageM: number;
  basis: "average" | "ending";
}

export interface PeriodResult {
  period: Period;
  end: string;
  statements: Statements;
  lease: LeaseResult;
  bs: BalanceSheet;
  nopat: NopatResult;
  /** Pre-tax item adjustments applied in this year (prior year: none, its items are not extracted). */
  adjustmentsM: number;
  /** R: the one-off tax items taken out of tax (step 3). */
  reclassifiedTaxM: number;
  /** The effective rate after R, and whether it is plausible. */
  taxSanity: TaxSanity;
  /** An unusual rate normalised at the statutory rate (P joins R in the NOPAT calculation). */
  provisionalTax: ProvisionalTax | null;
  itemsApplied: boolean;
}

export interface Reformulation {
  current: PeriodResult;
  prior: PeriodResult | null;
  basic: { current: PeriodResult; prior: PeriodResult | null };
  items: ItemAdjustments;
  assumptions: Assumptions;
  /** Every mapping question, current year first. */
  issues: Issue[];
  /** What keeps step 4 from being confirmed (current year only; the prior year is shown for comparison). */
  blocking: string[];
}

/** The footer's line while an unusual rate is normalised and neither the tax item nor the provisional line is accepted. */
export const UNUSUAL_TAX_BLOCK = "Needs review: unusual tax rate";

/** Amounts in messages: one decimal (the desk never shows more). */
const m1 = (n: number) => `${n < 0 ? "−" : ""}${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`;

const ASC842_TAGS = ["rou", "opLeaseCurrent", "opLeaseNoncurrent"];
const OP_LEASE_LIABILITIES = ["opLeaseCurrent", "opLeaseNoncurrent"];

/** Operating-lease liabilities (ASC 842) counted in net debt: current + non-current, as mapped. */
export function operatingLeaseLiabilityM(st: Statements | null): number | null {
  if (!st) return null;
  const lines = st.sections.flatMap((s) => s.lines).filter((l) => OP_LEASE_LIABILITIES.includes(l.key) && l.side === "financial" && l.status !== "needs_mapping");
  return lines.length ? lines.reduce((s, l) => s + l.valueM, 0) : null;
}

const INTEREST_KEYS = new Set(["interestExpense", "interestIncome", "netInterest"]);

/**
 * Other non-operating income: every line between operating and pre-tax income that is not interest —
 * other income, equity-method income, printed rows with no standard tag, the company's own face lines
 * (Intel's "Gains (losses) on equity investments, net") and an unexplained residual. With the interest
 * lines, they take operating income to pre-tax income, so top-down and bottom-up NOPAT agree.
 */
export const otherNonopOf = (st: Pick<Statements, "nonop">) => st.nonop.filter((l) => !INTEREST_KEYS.has(l.key)).reduce((s, l) => s + l.valueM, 0);

function leaseFor(st: Statements, regime: LeaseRegimeInfo, items: ItemAdjustments, a: Assumptions, period: Period, adjusted: boolean, priorLiabilityM: number | null): LeaseResult {
  const base = { regime, interestM: 0, pv: null, totalCheck: null, embedded: null };
  if (regime.regime === "asc842") {
    const currentM = operatingLeaseLiabilityM(st);
    if (!adjusted || !currentM || currentM <= 0) return { ...base, capitalised: false, note: adjusted ? regime.text : "Basic reformulation: no lease interest added back", schedule: null, scheduleSource: null };
    const averageM = priorLiabilityM !== null ? (currentM + priorLiabilityM) / 2 : currentM;
    const embedded: EmbeddedLeaseInterest = { rate: a.leaseRate, currentM, priorM: priorLiabilityM, averageM, basis: priorLiabilityM !== null ? "average" : "ending" };
    return { ...base, capitalised: false, note: "ASC 842: leases are on the balance sheet; the interest inside lease cost is added back to operating income", schedule: null, scheduleSource: null, embedded, interestM: a.leaseRate * averageM };
  }
  if (!adjusted) return { ...base, capitalised: false, note: "Basic reformulation: leases not capitalised", schedule: null, scheduleSource: null };
  if (!items.capitalise) return { ...base, capitalised: false, note: "No accepted operating-lease item with the treatment “capitalise”", schedule: null, scheduleSource: null };
  const xbrl = st.leaseSchedule ? st.leaseSchedule.payments.map((p) => p.valueM) : null;
  const manual = period === "current" ? a.leaseSchedule : null;
  const schedule = manual ?? xbrl;
  if (!schedule) return { ...base, capitalised: false, note: "Future minimum lease payments not found in the XBRL facts: enter them", schedule: null, scheduleSource: null };
  const pv = leasePV(schedule, a.leaseRate, a.thereafterYears);
  const scheduleM = schedule.reduce((s, x) => s + x, 0);
  const itemM = items.capitalise.amountM;
  return {
    regime,
    capitalised: true,
    note: "Pre-ASC 842: lease PV added to NOA and to net debt; implied interest added back to operating income",
    schedule,
    scheduleSource: manual ? "analyst" : "XBRL",
    pv,
    interestM: impliedLeaseInterest(a.leaseRate, pv.pvM),
    totalCheck: period === "current" ? { scheduleM, itemM, ok: Math.abs(scheduleM - itemM) <= 0.5 } : null,
    embedded: null,
  };
}

function periodResult(st: Statements, regime: LeaseRegimeInfo, items: ItemAdjustments, a: Assumptions, adjusted: boolean, priorLiabilityM: number | null = null): PeriodResult {
  const lease = leaseFor(st, regime, items, a, st.period, adjusted, priorLiabilityM);
  const withItems = adjusted && st.period === "current";
  const adjustmentsM = withItems ? items.operatingM : 0;
  const reclassifiedTaxM = withItems ? items.reclassifiedTaxM : 0;
  const sanity = taxSanity(st.tax.valueM, reclassifiedTaxM, st.pretax.valueM);
  // The basic reformulation keeps the reported tax as filed.
  const provisional = adjusted && sanity.unusual && a.taxMode === "statutory" && !!st.pretax.source ? provisionalTax(st.tax.valueM, reclassifiedTaxM, st.pretax.valueM, a.taxRate ?? st.statutoryRate.value, a.provisionalTaxAccepted) : null;
  const pv = lease.pv?.pvM ?? 0;
  const bs = reformulateBalanceSheet({ sections: st.sections, equityM: st.equity.valueM, revenueM: st.revenue.valueM, operatingCashPct: adjusted ? a.operatingCashPct : 0, leasePvM: pv, temporaryEquityM: st.temporaryEquity?.valueM ?? 0 });
  const v = (k: string) => st.nonop.find((l) => l.key === k)?.valueM ?? 0;
  const nopat = computeNopat({
    operatingIncomeM: st.operatingIncome.valueM,
    // A net interest line (positive = net income) counts as interest expense when negative.
    interestExpenseM: v("interestExpense") - v("netInterest"),
    interestIncomeM: v("interestIncome"),
    otherNonopM: otherNonopOf(st),
    pretaxM: st.pretax.valueM,
    taxM: st.tax.valueM,
    netIncomeM: st.netIncome.valueM,
    afterTaxItemsM: st.netIncome.valueM - (st.pretax.valueM - st.tax.valueM),
    adjustmentsM,
    reclassifiedTaxM: reclassifiedTaxM + (provisional?.amountM ?? 0),
    leaseInterestM: lease.interestM,
    nonOperatingOut: adjusted ? a.nonOperatingOut : false,
    taxMode: a.taxMode,
    statutoryRate: st.statutoryRate.value,
    taxRateOverride: a.taxRate,
  });
  return { period: st.period, end: st.end, statements: st, lease, bs, nopat, adjustmentsM, reclassifiedTaxM, taxSanity: sanity, provisionalTax: provisional, itemsApplied: withItems };
}

/** The footer's line for an item whose place in the income statement is to decide. */
export const locationQuestion = (label: string) => `To decide: is “${label}” reported inside or below operating income?`;

/**
 * Where each item is reported (current year): the analyst's choice, else the filing's structure and wording
 * (lib/finance/itemLocation.ts). Without the face income statement nothing is looked up: items count as before.
 */
export function itemLocator(end: string, choices: MappingChoice[], printed?: PrintedInput): Locate {
  const chosen = new Map(choices.filter((c) => c.kind === "location" && c.period === "current").map((c) => [(c as { itemId: string }).itemId, (c as { where: "inside" | "below" }).where]));
  const index = printed?.face?.income ? locationIndex(printed.face, end, printed.text?.blocks ?? []) : null;
  const cache = new Map<string, ItemLocation | null>();
  return (r) => {
    const id = r.proposal.id;
    const where = chosen.get(id);
    if (where) return { where, evidence: { via: "analyst", line: null, text: `The analyst decided it is reported ${where} operating income.` } };
    // Step 3's below-operating-income rule found it (even if the analyst then chose an adjustment): kept out, with its evidence.
    const below = r.c?.rule?.id === "below-operating-income" ? r.c.rule.below : undefined;
    if (below) return { where: "below", evidence: { via: below.via === "xbrl" ? "structure" : "wording", line: below.via === "xbrl" ? null : below.line, tag: below.via === "xbrl" ? below.line : undefined, quote: below.via === "wording" ? below.text : undefined, text: `Step 3's rule: ${below.via === "xbrl" ? below.text : `the filing says it is recognized in “${below.line}”`}: below operating income.` } };
    if (!index?.lines.length) return null;
    if (!cache.has(id)) cache.set(id, locateItem(r.item, index));
    return cache.get(id)!;
  };
}

export function computeReformulation(facts: FactSet, rows: SettledRow[], assumptions: Assumptions, choices: MappingChoice[] = [], printed?: PrintedInput): Reformulation {
  const cur = mapStatements(facts, "current", choices, printed)!;
  const pri = mapStatements(facts, "prior", choices, printed);
  const locate = itemLocator(cur.end, choices, printed);
  const items = itemAdjustments(rows, locate);
  const ruleIds = rows.map((r) => r.c?.rule?.id);
  const has842 = cur.sections.some((s) => s.lines.some((l) => ASC842_TAGS.includes(l.key)));
  const regime = leaseRegimeFor(ruleIds, has842, regimeByDate(facts.periodEnd));
  const none: ItemAdjustments = { applied: [], notApplied: [], operatingM: 0, reclassifiedTaxM: 0, capitalise: null };

  // ASC 842 lease interest on the average liability of the two year-ends (the prior year: its ending liability).
  const current = periodResult(cur, regime, items, assumptions, true, operatingLeaseLiabilityM(pri));
  const prior = pri ? periodResult(pri, regime, items, assumptions, true) : null;
  const basic = { current: periodResult(cur, regime, none, assumptions, false), prior: pri ? periodResult(pri, regime, none, assumptions, false) : null };

  const issues = [...cur.issues, ...(pri?.issues ?? [])];
  const blocking = [
    ...cur.issues.filter((i) => !i.settled).map((i) => i.text),
    ...items.notApplied.filter((n) => n.reason === "location unclear").map((n) => locationQuestion(n.label)),
    ...(current.bs.tieOut.ok ? [] : [`NOA and net debt + equity differ by ${m1(current.bs.tieOut.differenceM)} M$`]),
    ...(Math.abs(current.nopat.checkM) > 0.05 ? [`Top-down and bottom-up NOPAT differ by ${m1(current.nopat.checkM)} M$`] : []),
    ...(current.provisionalTax && !current.provisionalTax.accepted ? [UNUSUAL_TAX_BLOCK] : []),
    ...(items.capitalise && regime.regime === "asc840" && !current.lease.capitalised ? [current.lease.note] : []),
  ];
  return { current, prior, basic, items, assumptions, issues, blocking };
}
