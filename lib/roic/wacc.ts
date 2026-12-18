// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
// Cost of capital for step 5 (docs/decisions.md, "Step 5"). Every input carries its source,
// date and calculation, like the step-4 defaults; every input is editable with a reason
// (lib/roic/decisions.ts).
//   Rf   = 10-year Treasury (FRED DGS10) at the fiscal-year end
//   ERP  = Damodaran's implied ERP (FCFE) at the last year end before the fiscal-year end
//   βL   = βU × (1 + (1 − t) × D/E), βU = the Damodaran industry's unlevered beta corrected for cash
//   Ke   = Rf + βL × ERP
//   Kd   = the pre-tax implied cost of debt from step 4; after tax Kd × (1 − t), t = statutory rate
//   WACC = E/(D+E) × Ke + D/(D+E) × Kd × (1 − t)
// D = book debt including lease liabilities; E = the public float (approximation of market
// value), else book equity. Pure, unit-tested.

import type { PeriodResult } from "../finance/reformulation";
import type { Statements } from "../finance/mapping";
import { impliedCostOfDebt, type FredRate } from "../reformulate/defaults";
import { industryForSic, type IndustryMapping } from "./industryMap";
import { betaFileFor, dateWords, dgs10Snapshot, erpFor, industryBeta, type BetaFilePick, type ErpPick, type IndustryBeta } from "./market";
import type { PublicFloat } from "./publicFloat";
import { nm, val, type BalanceBasis, type Ratio } from "./ratios";
import type { RoicSourceId } from "./sources";

export type EquityBasis = "public float" | "book";

export interface RoicAssumptions {
  /** Null: no rate yet (FRED did not answer, no snapshot): the analyst enters one. */
  riskFree: number | null;
  erp: number | null;
  /** The Damodaran industry; null: needs the analyst's choice. */
  industry: string | null;
  /** The analyst's own unlevered beta, replacing the industry's; null = the industry's. */
  unleveredBeta: number | null;
  /** Pre-tax cost of debt. */
  costOfDebt: number | null;
  /** Marginal tax rate: relevering the beta and the after-tax cost of debt. */
  marginalTaxRate: number;
  equityBasis: EquityBasis;
  balanceBasis: BalanceBasis;
}

export type RoicAssumptionKey = keyof RoicAssumptions;

export type RoicPill =
  | "FRED"
  | "FRED · snapshot"
  | "Damodaran"
  | "from the 10-K"
  | "from the 10-K · implied"
  | "statutory rate"
  | "approximation: public float"
  | "book equity"
  | "rate needed"
  | "Needs choice";

export interface InputMeta {
  pill: RoicPill;
  why: string;
  /** How the value was obtained, with the figures. */
  calc: string;
  /** The date the value is measured at. */
  date: string | null;
  sourceId?: RoicSourceId;
}

export interface RoicContext {
  fyEnd: string;
  sic: string | null;
  /** Step 4's economic reformulation, run year. */
  current: PeriodResult;
  priorStatements: Statements | null;
  publicFloat: PublicFloat | null;
  fred: FredRate | null;
}

export interface RoicDefaults {
  assumptions: RoicAssumptions;
  meta: Record<RoicAssumptionKey, InputMeta>;
  industry: IndustryMapping;
  betaFile: BetaFilePick;
  erp: ErpPick | null;
}

const pct = (x: number, d = 2) => `${(x * 100).toFixed(d)}%`;
const m1 = (n: number) => `${n < 0 ? "−" : ""}${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`;

/** Book debt for the weights and D/E: debt, finance and operating lease liabilities (ASC 842 lines, or the capitalised leases before it). */
export const debtForWacc = (p: PeriodResult) => p.bs.debtM + p.bs.leaseLiabilityM;

export function roicDefaults(ctx: RoicContext): RoicDefaults {
  const { fyEnd, current, fred } = ctx;
  const st = current.statements;
  const betaFile = betaFileFor(fyEnd);
  const erp = erpFor(fyEnd);
  const industry = industryForSic(ctx.sic);
  const snap = fred ? null : dgs10Snapshot(fyEnd);

  const riskFree: InputMeta = fred
    ? { pill: "FRED", sourceId: "fredDgs10", date: fred.date, why: "The yield on 10-year US Treasuries at the fiscal-year end: the return an investor gets without default risk over a long horizon.", calc: `10-year Treasury (DGS10) on ${dateWords(fred.date)}: ${pct(fred.rate)}` }
    : snap
      ? { pill: "FRED · snapshot", sourceId: "fredDgs10", date: snap.date, why: "The yield on 10-year US Treasuries at the fiscal-year end. FRED did not answer: the value stored in the repository is used.", calc: `10-year Treasury (DGS10) on ${dateWords(snap.date)}: ${pct(snap.rate)} (retrieved ${snap.retrieved})` }
      : { pill: "rate needed", date: null, why: "FRED did not answer and no stored value exists for this date: enter the 10-year Treasury yield at the fiscal-year end.", calc: "—" };
  const rf = fred?.rate ?? snap?.rate ?? null;

  const erpMeta: InputMeta = erp
    ? { pill: "Damodaran", sourceId: "damodaranErp", date: erp.asOf, why: "The extra return investors expected from US stocks over Treasuries, implied by the S&P 500's price and expected cash flows, as published before the fiscal-year end.", calc: erp.calc }
    : { pill: "rate needed", date: null, why: "The fiscal year ends before Damodaran's series starts: enter a premium.", calc: "—" };

  const industryName = industry.status === "mapped" ? industry.industry : null;
  const ib = industryName ? industryBeta(betaFile.file, industryName) : null;
  const industryMeta: InputMeta =
    industry.status === "mapped" && ib
      ? { pill: "Damodaran", sourceId: "damodaranBetas", date: betaFile.file.dataDate, why: "Betas of single companies are noisy; the industry average (Damodaran, US) is more reliable, then relevered with the company's own debt.", calc: `${industry.rationale}; unlevered beta corrected for cash ${ib.unleveredBetaCash.toFixed(2)} (${ib.firms} firms, ${betaFile.file.label}${betaFile.fallback ? `; ${betaFile.fallback}` : ""})` }
      : { pill: "Needs choice", date: betaFile.file.dataDate, why: "The SIC code does not point to one Damodaran industry: choose the closest.", calc: industry.status === "mapped" ? `${industry.industry} is not in the ${betaFile.file.label} file: choose the closest` : industry.rationale };

  const kd = impliedCostOfDebt(st, ctx.priorStatements);
  const costOfDebt: InputMeta = kd
    ? { pill: "from the 10-K · implied", date: current.end, why: "What the company actually pays on its debt: interest expense over average total debt, as in step 4.", calc: kd.calc }
    : rf !== null
      ? { pill: riskFree.pill, sourceId: "fredDgs10", date: riskFree.date, why: "No interest expense or no debt to imply a cost of debt from: the 10-year Treasury is used.", calc: riskFree.calc }
      : { pill: "rate needed", date: null, why: "No implied cost of debt and no market rate: enter one.", calc: "—" };

  const tax: InputMeta = { pill: st.statutoryRate.source ? "from the 10-K" : "statutory rate", date: current.end, why: "Interest is deductible at the marginal rate: it relevers the beta and gives the after-tax cost of debt (federal rate; state taxes not included).", calc: st.statutoryRate.source ? `${pct(st.statutoryRate.value, 0)}: ${st.statutoryRate.note}` : st.statutoryRate.note };

  const pf = ctx.publicFloat;
  const equity: InputMeta = pf
    ? { pill: "approximation: public float", date: pf.date, why: "Equity is weighted at market value. The 10-K's cover reports the market value of shares held by non-affiliates (the public float) at the end of the second quarter: an approximation.", calc: `dei:EntityPublicFloat on ${dateWords(pf.date)}: ${pf.conversion}` }
    : { pill: "book equity", date: current.end, why: "No public float in the filing: equity is weighted at book value, which usually understates its market value.", calc: `Book equity at ${dateWords(current.end)}: ${m1(current.bs.equityM)} M$` };

  const basis: InputMeta = { pill: "from the 10-K", date: current.end, why: "Ratios divide by the year-end balances, as in the reference method; average balances (two year-ends) are an option.", calc: `Year-end ${dateWords(current.end)}` };

  return {
    assumptions: { riskFree: rf, erp: erp?.erpFcfe ?? null, industry: ib ? industryName : null, unleveredBeta: null, costOfDebt: kd?.rate ?? rf, marginalTaxRate: st.statutoryRate.value, equityBasis: pf ? "public float" : "book", balanceBasis: "ending" },
    meta: { riskFree, erp: erpMeta, industry: industryMeta, unleveredBeta: industryMeta, costOfDebt, marginalTaxRate: tax, equityBasis: equity, balanceBasis: basis },
    industry,
    betaFile,
    erp,
  };
}

/** βL = βU × (1 + (1 − t) × D/E). */
export const releverBeta = (unlevered: number, taxRate: number, debtToEquity: number) => unlevered * (1 + (1 - taxRate) * debtToEquity);

export interface WaccResult {
  riskFree: Ratio;
  erp: Ratio;
  industryBeta: IndustryBeta | null;
  unleveredBeta: Ratio;
  debtM: number;
  equityValueM: number | null;
  equityBasis: EquityBasis;
  debtToEquity: Ratio;
  leveredBeta: Ratio;
  costOfEquity: Ratio;
  costOfDebtPreTax: Ratio;
  taxRate: number;
  costOfDebtAfterTax: Ratio;
  weightEquity: Ratio;
  weightDebt: Ratio;
  wacc: Ratio;
  /** Each derived figure's calculation, with the figures (captions on the desk). */
  calc: { leveredBeta: string; costOfEquity: string; costOfDebtAfterTax: string; weights: string; wacc: string };
}

const need = (x: number | null, what: string): Ratio => (x === null ? nm(`${what} needed`) : val(x));

export function computeWacc(a: RoicAssumptions, ctx: { current: PeriodResult; publicFloat: PublicFloat | null; betaFile: BetaFilePick }): WaccResult {
  const t = a.marginalTaxRate;
  const debtM = debtForWacc(ctx.current);
  const book = ctx.current.bs.equityM;
  const equityValueM = a.equityBasis === "public float" ? (ctx.publicFloat?.valueM ?? null) : book;
  const ib = a.industry ? industryBeta(ctx.betaFile.file, a.industry) : null;

  const riskFree = need(a.riskFree, "Risk-free rate");
  const erp = need(a.erp, "Equity risk premium");
  const unleveredBeta = a.unleveredBeta !== null ? val(a.unleveredBeta) : ib ? val(ib.unleveredBetaCash) : nm("Needs choice: industry");
  const equityNm =
    equityValueM === null ? "No public float in the filing: use book equity or enter a value" : `Equity at ${a.equityBasis === "book" ? "book value" : "market value"} is zero or negative (${m1(equityValueM)} M$): weights are not meaningful`;
  const eqOk = equityValueM !== null && equityValueM > 0;
  const debtToEquity = eqOk ? val(debtM / equityValueM!) : nm(equityNm);
  const leveredBeta = unleveredBeta.ok && debtToEquity.ok ? val(releverBeta(unleveredBeta.value, t, debtToEquity.value)) : !unleveredBeta.ok ? unleveredBeta : debtToEquity;
  const costOfEquity = !riskFree.ok ? riskFree : !erp.ok ? erp : !leveredBeta.ok ? leveredBeta : val(riskFree.value + leveredBeta.value * erp.value);
  const costOfDebtPreTax = need(a.costOfDebt, "Cost of debt");
  const costOfDebtAfterTax = costOfDebtPreTax.ok ? val(costOfDebtPreTax.value * (1 - t)) : costOfDebtPreTax;
  const weightEquity = eqOk ? val(equityValueM! / (equityValueM! + debtM)) : nm(equityNm);
  const weightDebt = eqOk ? val(debtM / (equityValueM! + debtM)) : nm(equityNm);
  // Without debt, the cost of debt does not enter the WACC.
  const kdPart: Ratio = weightDebt.ok && weightDebt.value === 0 ? val(0) : costOfDebtAfterTax.ok && weightDebt.ok ? val(weightDebt.value * costOfDebtAfterTax.value) : !weightDebt.ok ? weightDebt : costOfDebtAfterTax;
  const wacc = !costOfEquity.ok ? costOfEquity : !weightEquity.ok ? weightEquity : !kdPart.ok ? kdPart : val(weightEquity.value * costOfEquity.value + kdPart.value);

  const f = (r: Ratio, d = 2) => (r.ok ? pct(r.value, d) : "n/m");
  const b = (r: Ratio) => (r.ok ? r.value.toFixed(2) : "n/m");
  return {
    riskFree,
    erp,
    industryBeta: ib,
    unleveredBeta,
    debtM,
    equityValueM,
    equityBasis: a.equityBasis,
    debtToEquity,
    leveredBeta,
    costOfEquity,
    costOfDebtPreTax,
    taxRate: t,
    costOfDebtAfterTax,
    weightEquity,
    weightDebt,
    wacc,
    calc: {
      leveredBeta: `${b(unleveredBeta)} × (1 + (1 − ${pct(t, 0)}) × ${debtToEquity.ok ? debtToEquity.value.toFixed(3) : "n/m"}) = ${b(leveredBeta)}`,
      costOfEquity: `${f(riskFree)} + ${b(leveredBeta)} × ${f(erp)} = ${f(costOfEquity)}`,
      costOfDebtAfterTax: `${f(costOfDebtPreTax)} × (1 − ${pct(t, 0)}) = ${f(costOfDebtAfterTax)}`,
      weights: `E ${equityValueM === null ? "n/m" : m1(equityValueM)} M$, D ${m1(debtM)} M$ → ${f(weightEquity, 1)} / ${f(weightDebt, 1)}`,
      wacc: `${f(weightEquity, 1)} × ${f(costOfEquity)} + ${f(weightDebt, 1)} × ${f(costOfDebtAfterTax)} = ${f(wacc)}`,
    },
  };
}
