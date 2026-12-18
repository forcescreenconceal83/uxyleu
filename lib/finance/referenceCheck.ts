// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
// Step-4 figures against the group's reference (lib/reference/step4-reference.ts,
// computed outside the app). Only NVIDIA and Symantec FY2014–FY2015 have one;
// other runs show nothing. The variant compared is the one the current
// settings match. Within 0.5% → ✓; otherwise the gap and the causes code
// finds most likely: an assumption, an item's classification, a tag choice, a
// carved-out or unclassified line. Pure, unit-tested.

import { STEP4_REFERENCE } from "../reference/step4-reference";
import type { Adjustment, ItemAdjustments } from "./adjustments";
import type { PeriodResult } from "./reformulation";

export type RefKey = keyof typeof STEP4_REFERENCE;
export type Variant = "basic" | "adjusted";

/** Step-4 figures (ratios are step 5). */
export type FigureKey =
  | "NOWC"
  | "NOLTA"
  | "NOA"
  | "net_debt"
  | "equity"
  | "total_capital"
  | "tax_rate"
  | "net_interest_expense"
  | "after_tax_interest"
  | "NOPAT"
  | "lease_PV"
  | "lease_implied_interest"
  | "nonop_on_IS"
  | "footnote_items"
  | "after_tax_nonop"
  | "operating_cash"
  | "financial_cash";

export const FIGURE_LABEL: Record<FigureKey, string> = {
  NOWC: "Net operating working capital",
  NOLTA: "Net operating long-term assets",
  NOA: "Net operating assets",
  net_debt: "Net debt",
  equity: "Equity",
  total_capital: "Total capital",
  tax_rate: "Tax rate",
  net_interest_expense: "Net interest expense",
  after_tax_interest: "After-tax net interest",
  NOPAT: "NOPAT",
  lease_PV: "Capitalised operating leases",
  lease_implied_interest: "Implied lease interest",
  nonop_on_IS: "Non-operating income statement items",
  footnote_items: "Footnote items",
  after_tax_nonop: "After-tax non-operating items",
  operating_cash: "Operating cash",
  financial_cash: "Financial cash",
};

export const REFERENCE_TOLERANCE = 0.005;

const BY_ACCESSION: Record<string, { current: RefKey; prior: RefKey }> = {
  "0001045810-15-000036": { current: "NVDA2015", prior: "NVDA2014" },
  "0000849399-15-000007": { current: "SYMC2015", prior: "SYMC2014" },
};

export const referenceKeysFor = (accession: string) => BY_ACCESSION[accession] ?? null;

/** The settings a result was computed with match the "basic" variant: nothing adjusted. */
export function variantOf(r: PeriodResult, operatingCashPct: number, nonOperatingOut: boolean): Variant {
  const nothing = r.adjustmentsM === 0 && r.reclassifiedTaxM === 0 && !r.lease.capitalised && r.bs.operatingCashM === 0 && (operatingCashPct === 0 || r.bs.cashAndStiM === 0) && (!nonOperatingOut || r.nopat.nonopRemovedM === 0);
  return nothing ? "basic" : "adjusted";
}

/** Our value of each figure, in the reference's units (M$, rates as fractions). */
export function figuresOf(r: PeriodResult): Record<FigureKey, number> {
  return {
    NOWC: r.bs.nowcM,
    NOLTA: r.bs.noltaM,
    NOA: r.bs.noaM,
    net_debt: r.bs.netDebtM,
    equity: r.bs.equityM,
    total_capital: r.bs.totalCapitalM,
    tax_rate: r.nopat.taxRate,
    net_interest_expense: r.nopat.netInterestM,
    after_tax_interest: r.nopat.afterTaxInterestM,
    NOPAT: r.nopat.topDownM,
    lease_PV: r.lease.pv?.pvM ?? 0,
    lease_implied_interest: r.lease.interestM,
    nonop_on_IS: -r.nopat.nonopRemovedM,
    footnote_items: r.adjustmentsM,
    after_tax_nonop: r.nopat.afterTaxNonOperatingM,
    operating_cash: r.bs.operatingCashM,
    financial_cash: r.bs.financialCashM,
  };
}

export interface Badge {
  key: FigureKey;
  ours: number;
  reference: number;
  /** ours − reference. */
  gap: number;
  /** gap / |reference| (null when the reference is 0). */
  relative: number | null;
  ok: boolean;
  /** Most likely causes, best first (empty when ok). */
  causes: string[];
  note?: string;
}

export interface ReferenceCheck {
  refKey: RefKey;
  label: string;
  variant: Variant;
  badges: Partial<Record<FigureKey, Badge>>;
  /** Figures left out on purpose (prior year: items not extracted). */
  skipped: { key: FigureKey; why: string }[];
}

const within = (ours: number, ref: number) => (ref === 0 ? Math.abs(ours) <= 0.05 : Math.abs(ours - ref) / Math.abs(ref) <= REFERENCE_TOLERANCE);

/** The reference values of a variant; the basic block's tax and interest apply to both. */
function referenceValues(refKey: RefKey, variant: Variant): Partial<Record<FigureKey, number>> {
  const ref = STEP4_REFERENCE[refKey];
  const basic = ref.basic as Record<string, number>;
  const shared = { tax_rate: basic.tax_rate, net_interest_expense: basic.net_interest_expense, after_tax_interest: basic.after_tax_interest };
  const pick = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).filter(([k]) => k in FIGURE_LABEL)) as Partial<Record<FigureKey, number>>;
  return variant === "basic" ? pick(basic) : { ...shared, ...pick(ref.adjusted as Record<string, number>) };
}

const pct = (x: number) => `${(x * 100).toFixed(2).replace(/\.?0+$/, "")}%`;
const m = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(x).toFixed(1)} M$`;

export interface CauseContext {
  result: PeriodResult;
  items: ItemAdjustments;
  refValues: Partial<Record<FigureKey, number>>;
  assumptions: { operatingCashPct: number; leaseRate: number; thereafterYears: number; taxMode: string; taxRate: number | null };
}

/** The smallest set of item changes (apply one not applied or still open, drop one applied) whose pre-tax effect ≈ the gap. */
export function itemsExplaining(gapM: number, items: ItemAdjustments): string[] | null {
  type Move = { text: string; m: number };
  const moves: Move[] = [];
  for (const a of items.applied as Adjustment[]) {
    if (a.kind === "operating" && a.signedM !== 0) moves.push({ text: `${a.label} ${m(a.signedM)} applied (${a.treatment})`, m: -a.signedM });
    if (a.kind === "none" && a.effectIfAdjustedM) moves.push({ text: `${a.label} ${m(a.effectIfAdjustedM)} not applied (${a.treatment})`, m: a.effectIfAdjustedM });
    if (a.kind === "excluded" && a.effectIfInsideM) moves.push({ text: `${a.label} ${m(a.effectIfInsideM)} not applied (reported below operating income)`, m: a.effectIfInsideM });
  }
  for (const n of items.notApplied) if (n.effectIfAppliedM) moves.push({ text: `${n.label} ${m(n.effectIfAppliedM)} not applied (${n.reason})`, m: n.effectIfAppliedM });
  if (!moves.length || Math.abs(gapM) < 0.05) return null;
  const tol = Math.max(0.15, Math.abs(gapM) * 0.01);
  for (let size = 1; size <= Math.min(4, moves.length); size++) {
    const pick: Move[] = [];
    const found: Move[][] = [];
    const walk = (start: number) => {
      if (pick.length === size) {
        if (Math.abs(pick.reduce((s, x) => s + x.m, 0) - gapM) <= tol) found.push([...pick]);
        return;
      }
      for (let i = start; i < moves.length; i++) {
        pick.push(moves[i]);
        walk(i + 1);
        pick.pop();
      }
    };
    walk(0);
    if (found.length) return found[0].map((x) => x.text);
  }
  return null;
}

export function causesFor(key: FigureKey, gap: number, ctx: CauseContext): string[] {
  const { result: r, refValues: ref, assumptions: a } = ctx;
  const out: string[] = [];
  const cashKeys: FigureKey[] = ["operating_cash", "financial_cash", "NOWC", "NOA", "net_debt", "total_capital"];
  if (cashKeys.includes(key) && ref.operating_cash !== undefined && !within(r.bs.operatingCashM, ref.operating_cash)) {
    const implied = r.statements.revenue.valueM ? ref.operating_cash / r.statements.revenue.valueM : 0;
    out.push(`Assumption: operating cash at ${pct(a.operatingCashPct)} of sales; the reference uses ${pct(implied)}`);
  }
  const leaseKeys: FigureKey[] = ["lease_PV", "lease_implied_interest", "NOLTA", "NOA", "net_debt", "total_capital", "NOPAT", "after_tax_nonop"];
  if (leaseKeys.includes(key) && ref.lease_PV !== undefined && !within(r.lease.pv?.pvM ?? 0, ref.lease_PV)) {
    out.push(
      r.lease.capitalised
        ? `Assumption: lease rate ${pct(a.leaseRate)} and “thereafter” over ${a.thereafterYears} years; the reference uses 5.07% over 3 years`
        : `Classification: the operating-lease item is not capitalised (${r.lease.note})`,
    );
  }
  const itemKeys: FigureKey[] = ["footnote_items", "NOPAT", "after_tax_nonop"];
  if (itemKeys.includes(key) && ref.footnote_items !== undefined) {
    const sumRef = ref.footnote_items + (ref.nonop_on_IS ?? 0);
    const sumOurs = r.adjustmentsM - r.nopat.nonopRemovedM;
    const gapItems = sumRef - sumOurs;
    if (!within(sumOurs, sumRef) || key === "footnote_items") {
      const moves = itemsExplaining(gapItems, ctx.items);
      if (moves) out.push(`Classification of items (pre-tax ${m(-gapItems)} vs the reference): ${moves.join("; ")}`);
      else if (Math.abs(gapItems) > 0.05) out.push(`Classification of items: applied items differ from the reference's by ${m(-gapItems)} pre-tax`);
    }
  }
  if ((key === "tax_rate" || key === "NOPAT" || key === "after_tax_interest" || key === "after_tax_nonop") && ref.tax_rate !== undefined && !within(r.nopat.taxRate, ref.tax_rate)) {
    out.push(a.taxRate !== null ? `Assumption: tax rate set by the analyst at ${pct(a.taxRate)}; the reference uses the effective rate ${pct(ref.tax_rate)}` : a.taxMode === "statutory" ? `Assumption: statutory rate ${pct(r.nopat.taxRate)}; the reference uses the effective rate ${pct(ref.tax_rate)}` : `Tax: a reclassified tax item changes the effective rate to ${pct(r.nopat.taxRate)}`);
  }
  // Balance-sheet lines: a tag alternative, a carve-out or an unclassified line about the size of the gap.
  const bsKeys: FigureKey[] = ["NOWC", "NOLTA", "NOA", "net_debt", "total_capital", "equity"];
  if (bsKeys.includes(key) && Math.abs(gap) > 0.1) {
    const close = (x: number) => Math.abs(Math.abs(x) - Math.abs(gap)) <= Math.max(0.05, Math.abs(gap) * 0.05);
    for (const s of r.statements.sections) {
      for (const l of s.lines) {
        for (const c of l.candidates ?? []) if (close(c.valueM - l.valueM)) out.push(`XBRL tag choice: ${l.label} uses ${l.source?.tag}; ${c.tag} (${c.valueM.toFixed(3)} M$) would close the gap`);
        if (l.status === "carved" && close(l.valueM)) out.push(`Classification of a balance-sheet line: ${l.label} (${l.valueM.toFixed(3)} M$) ${l.note?.toLowerCase() ?? "carved out"}`);
      }
      if (s.residual && close(s.residual.valueM)) out.push(`Classification of a balance-sheet line: ${s.residual.label} (${s.residual.valueM.toFixed(3)} M$)`);
    }
  }
  if (Math.abs(gap) <= 0.1 || ((key === "net_interest_expense" || key === "after_tax_interest" || key === "nonop_on_IS") && Math.abs(gap) <= 0.15)) out.push("Rounding: the reference rounds some inputs to 0.1 M$");
  return out.length ? out : ["No single cause found: compare the mapped lines with the 10-K"];
}

export function checkReference(accession: string, period: "current" | "prior", result: PeriodResult, items: ItemAdjustments, assumptions: CauseContext["assumptions"] & { nonOperatingOut: boolean }): ReferenceCheck | null {
  const keys = referenceKeysFor(accession);
  if (!keys) return null;
  const refKey = keys[period];
  const variant = variantOf(result, assumptions.operatingCashPct, assumptions.nonOperatingOut);
  const refValues = referenceValues(refKey, variant);
  const ours = figuresOf(result);
  const skipped: ReferenceCheck["skipped"] = [];
  const badges: ReferenceCheck["badges"] = {};
  const ctx: CauseContext = { result, items, refValues, assumptions };
  // The reference may book prior-year items on the income statement too (Symantec FY2014 restructuring).
  const itemDependent: FigureKey[] = ["footnote_items", "nonop_on_IS", "NOPAT", "after_tax_nonop"];

  // The reference may book an item on the income statement rather than as a footnote item
  // (Symantec's restructuring line): the two are compared on their sum.
  const sumSplit = refValues.footnote_items !== undefined && refValues.nonop_on_IS !== undefined;
  const sumOk = sumSplit && within(ours.footnote_items + ours.nonop_on_IS, refValues.footnote_items! + refValues.nonop_on_IS!);

  for (const [k, ref] of Object.entries(refValues) as [FigureKey, number][]) {
    if (period === "prior" && variant === "adjusted" && itemDependent.includes(k)) {
      skipped.push({ key: k, why: "Prior-year items are not extracted in this run" });
      continue;
    }
    const v = ours[k];
    let ok = within(v, ref);
    let note: string | undefined;
    if ((k === "footnote_items" || k === "nonop_on_IS") && !ok && sumOk) {
      ok = true;
      note = `Compared on footnote items + non-operating items (${(ours.footnote_items + ours.nonop_on_IS).toFixed(2)} vs ${(refValues.footnote_items! + refValues.nonop_on_IS!).toFixed(2)} M$): the reference books some items on the income statement`;
    }
    const gap = v - ref;
    badges[k] = { key: k, ours: v, reference: ref, gap, relative: ref === 0 ? null : gap / Math.abs(ref), ok, causes: ok ? [] : causesFor(k, gap, ctx), ...(note ? { note } : {}) };
  }
  return { refKey, label: STEP4_REFERENCE[refKey].label, variant, badges, skipped };
}
