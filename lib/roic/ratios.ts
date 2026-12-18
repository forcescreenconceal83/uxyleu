// free signals: https://194-242-56-10.sslip.io/m/gh
// Step 5 ratios from the step-4 result (CLAUDE.md §5, docs/decisions.md "Step 5"), for the
// run's year and the year before, on the reported ("basic") and economic reformulations.
// Traditional DuPont: net margin × asset turnover = ROA; × leverage = ROE.
// Alternative DuPont: NOPAT margin × operating asset turnover = ROIC (NOPAT / NOA).
// NOPAT − net income is split into two named parts:
//   financing = after-tax net interest + after-tax implied lease interest;
//   one-off and other non-operating items (after tax) = the rest (never a financing cost).
// Net interest cost = financing / net debt ("return on net financial assets" when net debt < 0);
// spread = ROIC − net interest cost; net financial leverage = net debt / equity;
//   ROE = ROIC + spread × leverage − one-off and other items / equity,
// exact when NOA = net debt + equity; the residual is shown, never plugged.
// A ratio that would mislead is "n/m" with its reason. Pure, unit-tested.

import { findFact, type FactSet, type Period } from "../finance/facts";
import type { PeriodResult, Reformulation } from "../finance/reformulation";

export type Ratio = { ok: true; value: number } | { ok: false; nm: string };
export const val = (value: number): Ratio => ({ ok: true, value });
export const nm = (reason: string): Ratio => ({ ok: false, nm: reason });
export const valueOf = (r: Ratio): number | null => (r.ok ? r.value : null);

export type BalanceBasis = "ending" | "average";

/** |net debt| below this share of NOA: net interest cost and spread are not meaningful. */
export const NEAR_ZERO_NET_DEBT = 0.01;

export interface Balances {
  basis: BalanceBasis;
  /** Average asked for but not possible (no year-end before): ending balances, said so. */
  fallback: string | null;
  noaM: number;
  netDebtM: number;
  equityM: number;
  totalAssetsM: number | null;
}

export interface NetFinancialExpense {
  /** After-tax net interest + after-tax implied lease interest. */
  financingM: number;
  afterTaxNetInterestM: number;
  afterTaxLeaseInterestM: number;
  /** One-off and other non-operating items, after tax: (NOPAT − net income) − financing. */
  oneOffOtherM: number;
  /** NOPAT − net income. */
  totalM: number;
}

export interface RatioSet {
  period: Period;
  end: string;
  balances: Balances;
  salesM: number;
  netIncomeM: number;
  nopatM: number;
  nfe: NetFinancialExpense;
  traditional: { netMargin: Ratio; assetTurnover: Ratio; roa: Ratio; leverage: Ratio; roe: Ratio };
  alternative: {
    nopatMargin: Ratio;
    operatingAssetTurnover: Ratio;
    roic: Ratio;
    /** Financing / net debt; with net cash, the after-tax return on the net financial assets. */
    netInterestCost: Ratio;
    netCash: boolean;
    spread: Ratio;
    netFinancialLeverage: Ratio;
  };
  /** ROE = roic + spreadTimesLeverage − oneOffOtherOverEquity, each term shown. */
  roeTerms: { roic: Ratio; spreadTimesLeverage: Ratio; oneOffOtherOverEquity: Ratio; roe: Ratio; residual: Ratio };
}

const NOA_NM = "Net operating assets are zero or negative (suppliers and customers fund the business): a return on them is not meaningful.";
const SALES_NM = "No revenue reported: margins are not meaningful.";
const TA_NM = "Total assets not found in the XBRL facts.";
const NO_INTEREST_NM = "No interest income or expense is reported on its own line (it is inside other income): only the lease interest is measured, so a rate on net debt would mislead.";
const INTEREST_KEYS = new Set(["interestExpense", "interestIncome", "netInterest"]);

/**
 * Interest the statements report on its own line. Without it (interest inside other income), the
 * financing part holds the lease interest at most, while net debt also nets debt and securities.
 */
export const reportsInterest = (p: PeriodResult) => p.statements.nonop.some((l) => INTEREST_KEYS.has(l.key) && l.valueM !== 0);

function equityNm(p: PeriodResult): string {
  const why = p.statements.equityReason === "buybacks" ? "share buybacks above accumulated earnings" : p.statements.equityReason === "temporaryEquity" ? "redeemable shares are classified outside equity" : "liabilities exceed assets";
  return `Equity is zero or negative (${why}): ratios on equity are not meaningful.`;
}

/** The balances a ratio divides by: ending, or the average of the two year-ends. */
export function balancesFor(p: PeriodResult, opening: PeriodResult | null, totalAssetsM: number | null, openingTotalAssetsM: number | null, basis: BalanceBasis): Balances {
  const ending: Balances = { basis: "ending", fallback: null, noaM: p.bs.noaM, netDebtM: p.bs.netDebtM, equityM: p.bs.equityM, totalAssetsM };
  if (basis === "ending") return ending;
  if (!opening) return { ...ending, fallback: "Average balances need the year-end before: ending balances are shown." };
  const avg = (a: number, b: number) => (a + b) / 2;
  return {
    basis: "average",
    fallback: null,
    noaM: avg(p.bs.noaM, opening.bs.noaM),
    netDebtM: avg(p.bs.netDebtM, opening.bs.netDebtM),
    equityM: avg(p.bs.equityM, opening.bs.equityM),
    totalAssetsM: totalAssetsM !== null && openingTotalAssetsM !== null ? avg(totalAssetsM, openingTotalAssetsM) : null,
  };
}

export function netFinancialExpense(p: PeriodResult): NetFinancialExpense {
  const t = p.nopat.taxRate;
  const afterTaxNetInterestM = p.nopat.afterTaxInterestM;
  const afterTaxLeaseInterestM = p.lease.interestM * (1 - t);
  const financingM = afterTaxNetInterestM + afterTaxLeaseInterestM;
  const totalM = p.nopat.topDownM - p.statements.netIncome.valueM;
  return { financingM, afterTaxNetInterestM, afterTaxLeaseInterestM, oneOffOtherM: totalM - financingM, totalM };
}

export function computeRatios(p: PeriodResult, b: Balances): RatioSet {
  const salesM = p.statements.revenue.valueM;
  const netIncomeM = p.statements.netIncome.valueM;
  const nopatM = p.nopat.topDownM;
  const nfe = netFinancialExpense(p);
  const { noaM, netDebtM, equityM, totalAssetsM } = b;

  const sales = (x: number) => (salesM > 0 ? val(x / salesM) : nm(SALES_NM));
  const eqOk = equityM > 0;
  const noaOk = noaM > 0;
  const taOk = totalAssetsM !== null && totalAssetsM > 0;

  const traditional = {
    netMargin: sales(netIncomeM),
    assetTurnover: taOk ? val(salesM / totalAssetsM!) : nm(TA_NM),
    roa: taOk ? val(netIncomeM / totalAssetsM!) : nm(TA_NM),
    leverage: !taOk ? nm(TA_NM) : eqOk ? val(totalAssetsM! / equityM) : nm(equityNm(p)),
    roe: eqOk ? val(netIncomeM / equityM) : nm(equityNm(p)),
  };

  const roic = noaOk ? val(nopatM / noaM) : nm(NOA_NM);
  const nearZero = Math.abs(netDebtM) < NEAR_ZERO_NET_DEBT * Math.abs(noaM || equityM || 1);
  const ndNm = `Net debt is close to zero (${netDebtM.toFixed(1)} M$): a rate on it is not meaningful.`;
  const netInterestCost = !reportsInterest(p) ? nm(NO_INTEREST_NM) : nearZero ? nm(ndNm) : val(nfe.financingM / netDebtM);
  const spread = !roic.ok ? roic : !netInterestCost.ok ? netInterestCost : val(roic.value - netInterestCost.value);
  const netFinancialLeverage = eqOk ? val(netDebtM / equityM) : nm(equityNm(p));

  // spread × leverage = (ROIC × net debt − financing) / equity: defined even when net debt is near zero.
  const spreadTimesLeverage = !roic.ok ? roic : !eqOk ? nm(equityNm(p)) : val((roic.value * netDebtM - nfe.financingM) / equityM);
  const oneOffOtherOverEquity = eqOk ? val(nfe.oneOffOtherM / equityM) : nm(equityNm(p));
  const roe = roic.ok && spreadTimesLeverage.ok && oneOffOtherOverEquity.ok ? val(roic.value + spreadTimesLeverage.value - oneOffOtherOverEquity.value) : !eqOk ? nm(equityNm(p)) : roic;
  const residual = roe.ok && traditional.roe.ok ? val(roe.value - traditional.roe.value) : nm("The identity is not checked: a term is not meaningful.");

  return {
    period: p.period,
    end: p.end,
    balances: b,
    salesM,
    netIncomeM,
    nopatM,
    nfe,
    traditional,
    alternative: { nopatMargin: sales(nopatM), operatingAssetTurnover: noaOk ? val(salesM / noaM) : nm(NOA_NM), roic, netInterestCost, netCash: netDebtM < 0, spread, netFinancialLeverage },
    roeTerms: { roic, spreadTimesLeverage, oneOffOtherOverEquity, roe, residual },
  };
}

export interface RoicRatios {
  basis: BalanceBasis;
  economic: { current: RatioSet; prior: RatioSet | null };
  reported: { current: RatioSet; prior: RatioSet | null };
}

const totalAssets = (facts: FactSet, period: Period) => findFact(facts, "Assets", period, "instant")?.valueM ?? null;

/** Both reformulations, both years. The prior year has no year-end before it: with average balances it falls back to ending. */
export function computeRoicRatios(r: Reformulation, facts: FactSet, basis: BalanceBasis = "ending"): RoicRatios {
  const taCur = totalAssets(facts, "current");
  const taPri = totalAssets(facts, "prior");
  const set = (cur: PeriodResult, pri: PeriodResult | null) => ({
    current: computeRatios(cur, balancesFor(cur, pri, taCur, taPri, basis)),
    prior: pri ? computeRatios(pri, balancesFor(pri, null, taPri, null, basis)) : null,
  });
  return { basis, economic: set(r.current, r.prior), reported: set(r.basic.current, r.basic.prior) };
}
