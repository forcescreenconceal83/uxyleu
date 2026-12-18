// NOPAT, top-down and bottom-up (CLAUDE.md §5, docs/decisions.md). Tax-shield
// form, so both agree for any tax rate t:
//   X = adjustments + implied lease interest + net interest expense − other non-operating income
//   operating taxes = reported tax − R + t × X        (R = tax items reclassified out of tax)
//   top-down  NOPAT = operating income + adjustments + lease interest − operating taxes
//   bottom-up NOPAT = net income − after-tax items + R + X × (1 − t)
// With t = the effective rate (tax − R) / pre-tax income, top-down equals
// (operating income + adjustments + lease interest) × (1 − t). Pure, unit-tested.

export type TaxMode = "effective" | "statutory";

export interface NopatInput {
  operatingIncomeM: number;
  /** Positive = expense. */
  interestExpenseM: number;
  interestIncomeM: number;
  /** Other non-operating income (negative = expense), as reported. */
  otherNonopM: number;
  pretaxM: number;
  taxM: number;
  netIncomeM: number;
  /** Net income − (pre-tax − tax): equity-method income, discontinued operations… */
  afterTaxItemsM: number;
  /** Pre-tax adjustments to operating income from the settled items (+ raises NOPAT). */
  adjustmentsM: number;
  /** Tax items taken out of income tax (+ a one-off charge, − a one-off benefit). */
  reclassifiedTaxM: number;
  leaseInterestM: number;
  /** Other non-operating income leaves NOPAT (false: kept in, the "basic" reformulation). */
  nonOperatingOut: boolean;
  taxMode: TaxMode;
  statutoryRate: number;
  /** The analyst's own rate, replacing the mode's. */
  taxRateOverride: number | null;
}

export interface NopatResult {
  effectiveRate: number;
  taxRate: number;
  netInterestM: number;
  afterTaxInterestM: number;
  /** Other non-operating income removed from NOPAT (0 when kept). */
  nonopRemovedM: number;
  /** X: everything between reported operating income and NOPAT's operating income, pre-tax. */
  nonOperatingTotalM: number;
  afterTaxNonOperatingM: number;
  adjustedOperatingIncomeM: number;
  operatingTaxesM: number;
  topDownM: number;
  bottomUpM: number;
  /** top-down − bottom-up (0 up to rounding). */
  checkM: number;
}

export const effectiveTaxRate = (taxM: number, reclassifiedTaxM: number, pretaxM: number) => (pretaxM === 0 ? 0 : (taxM - reclassifiedTaxM) / pretaxM);

export function computeNopat(i: NopatInput): NopatResult {
  const effectiveRate = effectiveTaxRate(i.taxM, i.reclassifiedTaxM, i.pretaxM);
  const t = i.taxRateOverride ?? (i.taxMode === "effective" ? effectiveRate : i.statutoryRate);
  const netInterestM = i.interestExpenseM - i.interestIncomeM;
  const nonopRemovedM = i.nonOperatingOut ? i.otherNonopM : 0;
  const X = i.adjustmentsM + i.leaseInterestM + netInterestM - nonopRemovedM;
  const adjustedOperatingIncomeM = i.operatingIncomeM + (i.nonOperatingOut ? 0 : i.otherNonopM) + i.adjustmentsM + i.leaseInterestM;
  const operatingTaxesM = i.taxM - i.reclassifiedTaxM + t * X;
  const topDownM = adjustedOperatingIncomeM - operatingTaxesM;
  const bottomUpM = i.netIncomeM - i.afterTaxItemsM + i.reclassifiedTaxM + X * (1 - t);
  return {
    effectiveRate,
    taxRate: t,
    netInterestM,
    afterTaxInterestM: netInterestM * (1 - t),
    nonopRemovedM,
    nonOperatingTotalM: X,
    afterTaxNonOperatingM: X * (1 - t),
    adjustedOperatingIncomeM,
    operatingTaxesM,
    topDownM,
    bottomUpM,
    checkM: topDownM - bottomUpM,
  };
}
