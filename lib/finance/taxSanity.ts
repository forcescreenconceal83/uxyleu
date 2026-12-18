// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
// Tax sanity rule (docs/decisions.md, "Unusual tax rate"): a one-off tax item
// (a valuation-allowance release, a transition tax, a settlement) can make the
// effective rate meaningless, e.g. Airbnb FY2023: −2,690.0 on 2,102.0 = −128%.
// Such a rate is never the default. Until the item is taken out of tax, the
// statutory rate applies to operating income, and the part of the tax the
// statutory rate does not explain is a provisional line taken out of tax like
// a reclassified item (it joins R, so nopat.ts is unchanged and top-down still
// equals bottom-up). Pure, unit-tested.

/** As the desk shows amounts: one decimal, thousands separators, a true minus. */
const num = (n: number) => `${n < 0 ? "−" : ""}${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`;

/** A plausible effective rate lies within these bounds (inclusive). */
export const PLAUSIBLE_RATE = { min: 0, max: 0.5 } as const;

export interface TaxSanity {
  /** (tax − R) / pre-tax income; null when pre-tax income is zero. */
  rate: number | null;
  unusual: boolean;
  /** Why, in words ("The effective rate is −128.0%…"); empty when the rate is plausible. */
  reason: string;
}

const pct = (x: number) => `${x < 0 ? "−" : ""}${Math.abs(x * 100).toFixed(1)}%`;

/** Is the effective rate after the reclassified tax items plausible? */
export function taxSanity(taxM: number, reclassifiedTaxM: number, pretaxM: number): TaxSanity {
  const tax = taxM - reclassifiedTaxM;
  if (pretaxM === 0) return { rate: null, unusual: tax !== 0, reason: tax !== 0 ? "Pre-tax income is zero, so an effective rate cannot be computed." : "" };
  const rate = tax / pretaxM;
  const opposite = (tax < 0 && pretaxM > 0) || (tax > 0 && pretaxM < 0);
  if (pretaxM < 0) {
    // A loss with a tax benefit is normal; a loss with a tax charge is not.
    return opposite ? { rate, unusual: true, reason: `The company reports a tax charge of ${num(tax)} on a pre-tax loss of ${num(pretaxM)}, because of a one-off tax item in the 10-K.` } : { rate, unusual: false, reason: "" };
  }
  if (opposite || rate < PLAUSIBLE_RATE.min || rate > PLAUSIBLE_RATE.max) return { rate, unusual: true, reason: `The effective rate is ${pct(rate)} because of a one-off tax item in the 10-K.` };
  return { rate, unusual: false, reason: "" };
}

export interface ProvisionalTax {
  /** P: the tax the rate does not explain, taken out of tax (+ a charge, − a benefit, like R). */
  amountM: number;
  /** The rate operating income is taxed at instead. */
  rate: number;
  /** The effective rate it replaces. */
  effectiveRate: number | null;
  /** "−2,690.0 − 21% × 2,102.0 = −3,131.4". */
  calc: string;
  /** The analyst accepted it (journaled, reason required); otherwise it blocks the confirmation. */
  accepted: boolean;
}

/** P = (tax − R) − rate × pre-tax income. */
export function provisionalTax(taxM: number, reclassifiedTaxM: number, pretaxM: number, rate: number, accepted: boolean): ProvisionalTax {
  const tax = taxM - reclassifiedTaxM;
  const amountM = tax - rate * pretaxM;
  const ratePct = `${+(rate * 100).toFixed(2)}%`;
  const lhs = reclassifiedTaxM === 0 ? num(taxM) : `(${num(taxM)} − ${num(reclassifiedTaxM)})`;
  return { amountM, rate, effectiveRate: pretaxM === 0 ? null : tax / pretaxM, calc: `${lhs} − ${ratePct} × ${num(pretaxM)} = ${num(amountM)}`, accepted };
}

export const PROVISIONAL_TAX_LABEL = (rate: number) => `Provisional · tax normalised at ${+(rate * 100).toFixed(2)}% (effective rate unusual)`;
