// free signals: https://194-242-56-10.sslip.io/m/gh
// One-off tax items proposed by code from the income-taxes Note's XBRL rate
// reconciliation (docs/decisions.md): the USD amount when the company tags it,
// else the reconciling percentage × pre-tax income. Only material items are
// proposed (|amount| ≥ 10% of pre-tax income). A proposal has no quote from
// the 10-K, so it becomes an "unverified" step-3 item that the analyst can
// accept only with a note (CLAUDE.md rule 3). Pure, unit-tested.

import { findFact, type FactSet, type Period } from "./facts";
import { TAX_ITEM_TAGS } from "./tags";

export interface TaxItemProposal {
  key: string;
  label: string;
  /** Effect on income tax: − a benefit (lowers the tax), + a charge. */
  amountM: number;
  /** The tag the amount comes from. */
  tag: string;
  /** "−136.6% × 2,102.0 = −2,871.3" or "IncomeTaxReconciliation… = −2,871.3". */
  calc: string;
  derived: boolean;
  /** A related balance-sheet movement, shown for comparison only (not the income-statement effect). */
  crossCheck: { tag: string; valueM: number } | null;
}

/** Proposals below this share of pre-tax income are not material enough to propose. */
export const MATERIAL_SHARE = 0.1;

const num = (n: number) => `${n < 0 ? "−" : ""}${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`;

export function taxItemProposals(set: FactSet, period: Period, pretaxM: number): TaxItemProposal[] {
  const out: TaxItemProposal[] = [];
  for (const d of TAX_ITEM_TAGS) {
    const usd = findFact(set, d.usd, period, "duration");
    const pct = usd ? null : findFact(set, d.pct, period, "duration", "pure");
    const amountM = usd ? usd.valueM : pct ? pct.valueM * pretaxM : null;
    if (amountM === null || Math.abs(amountM) < MATERIAL_SHARE * Math.abs(pretaxM) || amountM === 0) continue;
    const cc = d.crossCheck ? findFact(set, d.crossCheck, period, "duration") : null;
    out.push({
      key: d.key,
      label: d.label,
      amountM,
      tag: usd ? d.usd : d.pct,
      calc: usd ? `${d.usd} = ${num(amountM)}` : `${num(pct!.valueM * 100)}% × ${num(pretaxM)} = ${num(amountM)}`,
      derived: !usd,
      crossCheck: cc ? { tag: d.crossCheck!, valueM: cc.valueM } : null,
    });
  }
  return out;
}
