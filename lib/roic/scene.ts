// What the step-5 screen says and shows, in plain words: templates over the figures code
// computed (lib/roic/ratios.ts, wacc.ts, economic.ts), no arithmetic of their own beyond
// rounding for display. Chapter ① (the ROIC and WACC bars, the economic-earnings box, the
// alternative DuPont table), chapter ② (the WACC build-up), chapter ③ (the assumption boxes)
// and the chapters' explanations. Pure, unit-tested.

import type { PeriodResult } from "../finance/reformulation";
import type { AssumptionBox } from "../reformulate/boxes";
import { big, num, type ExplainSection } from "../reformulate/story";
import { formatRoicAssumption } from "./decisions";
import type { EconomicEarnings } from "./economic";
import { dateWords } from "./market";
import type { Ratio, RatioSet, RoicRatios } from "./ratios";
import type { InputMeta, RoicAssumptionKey, RoicAssumptions, RoicDefaults, WaccResult } from "./wacc";

const MINUS = "−";
const pct = (x: number, d = 1) => `${x < 0 ? MINUS : ""}${Math.abs(x * 100).toFixed(d)}%`;
const pts = (x: number) => `${Math.abs(x * 100).toFixed(1)} point${Math.abs(x * 100).toFixed(1) === "1.0" ? "" : "s"}`;
const possessive = (c: string) => (c.endsWith("s") ? `${c}'` : `${c}'s`);
/** Display tenths (the table rounds leaves, totals keep their own rounded value, a Rounding row carries the gap). */
const T = (n: number) => Math.round(n * 10);
const fromT = (t: number) => t / 10;

/** Operating asset turnover at or above this (NOA at most 20% of sales): ROIC is explained in words. */
export const HIGH_TURNOVER = 5;

// ——— Captions ———

/**
 * Why ROIC is so high when the business needs little operating capital: built from the step-4
 * balance sheet (working capital negative → suppliers and customers fund it; financial assets
 * larger than NOA → the securities portfolio sits in net debt, not in NOA). Null otherwise.
 */
export function highRoicSentence(company: string, p: PeriodResult, s: RatioSet): string | null {
  const t = s.alternative.operatingAssetTurnover;
  if (!t.ok || t.value < HIGH_TURNOVER || !s.alternative.roic.ok) return null;
  const b = p.bs;
  const clauses: string[] = [];
  if (b.nowcM < 0) clauses.push("suppliers and customers fund most of it");
  const financialM = b.financialCashM + b.ltInvestmentsM;
  if (financialM > b.noaM) clauses.push(`its large securities portfolio (${big(financialM)}) is counted as financial, not operating`);
  const share = s.balances.noaM / s.salesM;
  return `${company} runs on very little operating capital (NOA is ${pct(share, 0)} of sales)${clauses.length ? `: ${clauses.join(", and ")}` : ""}. A small denominator makes ROIC look very high.`;
}

const EQUITY_REASON: Record<PeriodResult["statements"]["equityReason"], string> = {
  buybacks: "share buybacks above accumulated earnings",
  temporaryEquity: "redeemable shares are classified outside equity",
  liabilities: "liabilities exceed assets",
};

/** Negative equity: why, and what still holds. */
export function negativeEquitySentence(p: PeriodResult, s: RatioSet): string | null {
  if (s.balances.equityM > 0) return null;
  return `Equity is negative (${EQUITY_REASON[p.statements.equityReason]}): ROE and leverage are not meaningful; ROIC and the spread over the cost of capital still are.`;
}

/** The scene's caption: return on operating capital against its cost, and the economic earnings. */
export function roicCaption(company: string, ee: EconomicEarnings): string {
  if (!ee.roic.ok) return `ROIC is not meaningful: ${ee.roic.nm}`;
  const roic = ee.roic.value;
  if (!ee.wacc.ok) return `${possessive(company)} business earned ${pct(roic)} on its operating capital. Its cost of capital is not computed yet: ${ee.wacc.nm}.`;
  const spread = roic - ee.wacc.value;
  const eeM = ee.value.ok ? ee.value.value : 0;
  if (spread >= 0) return `${possessive(company)} business earned ${pct(roic)} on its operating capital, ${pts(spread)} above its cost of capital (${pct(ee.wacc.value, 2)}): ${big(eeM)} of economic earnings.`;
  return `${possessive(company)} business earned ${pct(roic)} on its operating capital, ${pts(spread)} below its cost of capital (${pct(ee.wacc.value, 2)}): ${big(eeM)} of economic earnings, value destroyed this year.`;
}

export interface RoicScene {
  roic: Ratio;
  wacc: Ratio;
  spread: Ratio;
  ee: Ratio;
  noaM: number;
  /** "ending balances (2015-01-25)" / "average of the two year-ends". */
  basisWords: string;
  caption: string;
  /** The high-ROIC or negative-equity explanation, under the caption. */
  note: string | null;
}

export function roicScene(company: string, p: PeriodResult, s: RatioSet, ee: EconomicEarnings): RoicScene {
  const basisWords = s.balances.basis === "average" ? "average of the two year-ends" : `year-end ${dateWords(s.end)}`;
  return {
    roic: ee.roic,
    wacc: ee.wacc,
    spread: ee.spreadOverWacc,
    ee: ee.value,
    noaM: ee.noaM,
    basisWords,
    caption: roicCaption(company, ee),
    note: highRoicSentence(company, p, s) ?? negativeEquitySentence(p, s),
  };
}

/** The headline sentence: how the return is made (margin × turnover) and what it means for shareholders (ROE). */
export function roicHeadline(company: string, s: RatioSet): string {
  const a = s.alternative;
  if (!a.roic.ok) return `${possessive(company)} return on operating capital is not meaningful: ${a.roic.nm}`;
  const how = a.nopatMargin.ok && a.operatingAssetTurnover.ok ? `a NOPAT margin of ${pct(a.nopatMargin.value)} turned over ${a.operatingAssetTurnover.value.toFixed(2)} times a year gives a ROIC of ${pct(a.roic.value)}` : `ROIC is ${pct(a.roic.value)}`;
  const roe = s.roeTerms.roe.ok ? `; for shareholders, ROE is ${pct(s.roeTerms.roe.value)}.` : `; ROE is not meaningful (equity is negative).`;
  return `${company}: ${how}${roe}`;
}

// ——— Chapter ① table ———

export interface AmountRow {
  id: string;
  label: string;
  note?: string;
  kind: "line" | "total" | "rounding";
  /** Display values (tenths): reported + adjustment = economic. */
  show: { r: number; a: number; e: number };
}

export interface RatioRow {
  id: string;
  label: string;
  /** The operator before the label ("×", "−", "="). */
  op?: string;
  reported: Ratio;
  economic: Ratio;
  kind: "rate" | "multiple";
  total?: boolean;
}

export interface DupontTable {
  earnings: AmountRow[];
  capital: AmountRow[];
  ratios: RatioRow[];
  netCash: boolean;
}

/** Leaves rounded, total at its own rounded value, a Rounding row when they differ (per column). */
function block(leaves: { id: string; label: string; note?: string; r: number; e: number }[], total: { id: string; label: string; note?: string; r: number; e: number }): AmountRow[] {
  const rows: AmountRow[] = leaves.map((l) => ({ id: l.id, label: l.label, note: l.note, kind: "line", show: { r: fromT(T(l.r)), a: fromT(T(l.e) - T(l.r)), e: fromT(T(l.e)) } }));
  const sumR = leaves.reduce((s, l) => s + T(l.r), 0);
  const sumE = leaves.reduce((s, l) => s + T(l.e), 0);
  const gapR = T(total.r) - sumR;
  const gapE = T(total.e) - sumE;
  if (gapR || gapE) rows.push({ id: `${total.id}-rounding`, label: "Rounding", note: "display rounded to 0.1", kind: "rounding", show: { r: fromT(gapR), a: fromT(gapE - gapR), e: fromT(gapE) } });
  rows.push({ id: total.id, label: total.label, note: total.note, kind: "total", show: { r: fromT(T(total.r)), a: fromT(T(total.e) - T(total.r)), e: fromT(T(total.e)) } });
  return rows;
}

/**
 * Reported (the basic reformulation) | Adjustments | Economic. Earnings: NOPAT − financing −
 * one-off and other items = net income (the same in both). Capital: net debt + equity (+
 * redeemable shares) = total capital, against NOA. Then the ratios, reported and economic.
 */
export function dupontTable(rep: RatioSet, eco: RatioSet, repP: PeriodResult, ecoP: PeriodResult): DupontTable {
  const netCash = eco.alternative.netCash;
  const earnings = block(
    [
      { id: "nopat", label: "NOPAT", r: rep.nopatM, e: eco.nopatM },
      { id: "financing", label: "− Financing, after tax", note: "net interest + lease interest", r: -rep.nfe.financingM, e: -eco.nfe.financingM },
      { id: "oneOff", label: "− One-off and other items, after tax", note: "never a financing cost", r: -rep.nfe.oneOffOtherM, e: -eco.nfe.oneOffOtherM },
    ],
    { id: "netIncome", label: "Net income", note: "as filed", r: rep.netIncomeM, e: eco.netIncomeM },
  );
  const capital = block(
    [
      { id: "netDebt", label: netCash ? "Net debt (negative: net cash)" : "Net debt", r: rep.balances.netDebtM, e: eco.balances.netDebtM },
      { id: "equity", label: "Equity", r: rep.balances.equityM, e: eco.balances.equityM },
      ...(ecoP.bs.temporaryEquityM ? [{ id: "temporaryEquity", label: "Redeemable shares", r: repP.bs.temporaryEquityM, e: ecoP.bs.temporaryEquityM }] : []),
    ],
    { id: "noa", label: "= Net operating assets (NOA)", note: rep.balances.basis === "average" ? "average balances" : "year-end", r: rep.balances.noaM, e: eco.balances.noaM },
  );
  const a = (s: RatioSet) => s.alternative;
  const ratios: RatioRow[] = [
    { id: "nopatMargin", label: "NOPAT margin", reported: a(rep).nopatMargin, economic: a(eco).nopatMargin, kind: "rate" },
    { id: "turnover", label: "Operating asset turnover", op: "×", reported: a(rep).operatingAssetTurnover, economic: a(eco).operatingAssetTurnover, kind: "multiple" },
    { id: "roic", label: "ROIC (return on NOA)", op: "=", reported: a(rep).roic, economic: a(eco).roic, kind: "rate", total: true },
    { id: "netInterestCost", label: netCash ? "Return on net financial assets, after tax" : "Net interest cost, after tax", op: "−", reported: a(rep).netInterestCost, economic: a(eco).netInterestCost, kind: "rate" },
    { id: "spread", label: "Spread", op: "=", reported: a(rep).spread, economic: a(eco).spread, kind: "rate" },
    { id: "leverage", label: netCash ? "Net financial leverage (negative: net cash dilutes ROE)" : "Net financial leverage", op: "×", reported: a(rep).netFinancialLeverage, economic: a(eco).netFinancialLeverage, kind: "multiple" },
    { id: "spreadLeverage", label: "Spread × leverage", op: "+", reported: rep.roeTerms.spreadTimesLeverage, economic: eco.roeTerms.spreadTimesLeverage, kind: "rate" },
    { id: "oneOffEquity", label: "One-off and other items / equity", op: "−", reported: rep.roeTerms.oneOffOtherOverEquity, economic: eco.roeTerms.oneOffOtherOverEquity, kind: "rate" },
    { id: "roe", label: "ROE (ROIC + spread × leverage − one-off / equity)", op: "=", reported: rep.roeTerms.roe, economic: eco.roeTerms.roe, kind: "rate", total: true },
  ];
  return { earnings, capital, ratios, netCash };
}

export const ratioText = (r: Ratio, kind: "rate" | "multiple") => (!r.ok ? "n/m" : kind === "rate" ? pct(r.value) : r.value.toFixed(2));

// ——— Chapter ② table ———

export interface WaccRow {
  id: string;
  label: string;
  value: string;
  calc: string;
  pill: string | null;
  /** The input it comes from, when the analyst can change it (opens its drawer). */
  key?: RoicAssumptionKey;
  edited?: boolean;
  open?: boolean;
  total?: boolean;
}

const pill = (k: RoicAssumptionKey, d: RoicDefaults, edited: Set<RoicAssumptionKey>, reasons: Partial<Record<RoicAssumptionKey, string>>) => (edited.has(k) ? `changed by analyst · ${reasons[k] ?? ""}`.trim() : d.meta[k].pill);

export function waccTable(w: WaccResult, a: RoicAssumptions, d: RoicDefaults, edited: Set<RoicAssumptionKey>, reasons: Partial<Record<RoicAssumptionKey, string>>): WaccRow[] {
  const r = (x: Ratio, dd = 2) => (x.ok ? pct(x.value, dd) : "—");
  const b = (x: Ratio) => (x.ok ? x.value.toFixed(2) : "—");
  const industryWords = a.unleveredBeta !== null ? "analyst's own beta" : a.industry ? `${a.industry}${w.industryBeta ? `, ${w.industryBeta.firms} firms` : ""}` : "Needs choice";
  const betaEdited = edited.has("industry") || edited.has("unleveredBeta");
  return [
    { id: "rf", label: "Risk-free rate (10-year Treasury)", value: r(w.riskFree), calc: d.meta.riskFree.calc, pill: pill("riskFree", d, edited, reasons), key: "riskFree", edited: edited.has("riskFree"), open: !w.riskFree.ok },
    { id: "erp", label: "Equity risk premium", value: r(w.erp), calc: d.meta.erp.calc, pill: pill("erp", d, edited, reasons), key: "erp", edited: edited.has("erp"), open: !w.erp.ok },
    { id: "betaU", label: "Industry beta, unlevered (cash-corrected)", value: b(w.unleveredBeta), calc: industryWords, pill: betaEdited ? `changed by analyst · ${reasons.unleveredBeta ?? reasons.industry ?? ""}`.trim() : d.meta.industry.pill, key: "industry", edited: betaEdited, open: !w.unleveredBeta.ok },
    { id: "de", label: "Debt / equity", value: w.debtToEquity.ok ? w.debtToEquity.value.toFixed(3) : "n/m", calc: w.calc.weights, pill: pill("equityBasis", d, edited, reasons), key: "equityBasis", edited: edited.has("equityBasis") },
    { id: "betaL", label: "Beta, relevered", value: b(w.leveredBeta), calc: `βU × (1 + (1 − t) × D/E) = ${w.calc.leveredBeta}`, pill: null },
    { id: "ke", label: "Cost of equity", value: r(w.costOfEquity), calc: `Rf + βL × ERP = ${w.calc.costOfEquity}`, pill: null, total: true },
    { id: "kd", label: "Cost of debt, pre-tax", value: r(w.costOfDebtPreTax), calc: d.meta.costOfDebt.calc, pill: pill("costOfDebt", d, edited, reasons), key: "costOfDebt", edited: edited.has("costOfDebt"), open: !w.costOfDebtPreTax.ok },
    { id: "t", label: "Marginal tax rate", value: pct(w.taxRate, 0), calc: d.meta.marginalTaxRate.calc, pill: pill("marginalTaxRate", d, edited, reasons), key: "marginalTaxRate", edited: edited.has("marginalTaxRate") },
    { id: "kdAfter", label: "Cost of debt, after tax", value: r(w.costOfDebtAfterTax), calc: w.calc.costOfDebtAfterTax, pill: null },
    { id: "weights", label: "Weights: equity / debt", value: w.weightEquity.ok && w.weightDebt.ok ? `${pct(w.weightEquity.value)} / ${pct(w.weightDebt.value)}` : "n/m", calc: w.calc.weights, pill: null },
    { id: "wacc", label: "WACC", value: r(w.wacc), calc: w.calc.wacc, pill: null, total: true },
  ];
}

// ——— Chapter ③ boxes ———

export type RoicBox = Omit<AssumptionBox, "key"> & { key: RoicAssumptionKey };

export function roicBoxes(w: WaccResult, a: RoicAssumptions, d: RoicDefaults, edited: Set<RoicAssumptionKey>, reasons: Partial<Record<RoicAssumptionKey, string>>, s: RatioSet): RoicBox[] {
  const box = (key: RoicAssumptionKey, name: string, value: string, sub: string | undefined, line: string, open = false): RoicBox => ({ key, name, value, sub, line, pill: open ? d.meta[key].pill : pill(key, d, edited, reasons), edited: edited.has(key), open });
  const betaEdited = edited.has("industry") || edited.has("unleveredBeta");
  const industryOpen = a.industry === null && a.unleveredBeta === null;
  return [
    box("riskFree", "Risk-free rate", a.riskFree === null ? "—" : pct(a.riskFree, 2), d.meta.riskFree.date ? `DGS10, ${dateWords(d.meta.riskFree.date)}` : "rate needed", "Return without default risk.", a.riskFree === null),
    box("erp", "Equity risk premium", a.erp === null ? "—" : pct(a.erp, 2), d.erp ? `implied, ${dateWords(d.erp.asOf)}` : "rate needed", "Extra return investors want from stocks.", a.erp === null),
    {
      ...box("industry", "Industry beta", w.unleveredBeta.ok ? w.unleveredBeta.value.toFixed(2) : "—", industryOpen ? "Needs choice" : a.unleveredBeta !== null ? "analyst's own" : (a.industry ?? undefined), "How much the industry moves with the market.", industryOpen),
      edited: betaEdited,
      pill: industryOpen ? "Needs choice" : betaEdited ? `changed by analyst · ${reasons.unleveredBeta ?? reasons.industry ?? ""}`.trim() : d.meta.industry.pill,
    },
    box("costOfDebt", "Cost of debt", a.costOfDebt === null ? "—" : pct(a.costOfDebt, 2), "pre-tax", "What the company pays on its debt.", a.costOfDebt === null),
    box("marginalTaxRate", "Marginal tax rate", pct(a.marginalTaxRate, 0), "federal statutory", "Interest saves tax at this rate."),
    box("equityBasis", "Equity weight", a.equityBasis === "public float" ? "Float" : "Book", w.equityValueM === null ? "no float filed" : `${big(w.equityValueM)}`, a.equityBasis === "public float" ? "Market value of shares, approximated." : "Equity at its book value."),
    box("balanceBasis", "Balance basis", a.balanceBasis === "average" ? "Average" : "Ending", s.balances.fallback ? "ending shown" : a.balanceBasis === "average" ? "two year-ends" : `year-end ${s.end.slice(0, 4)}`, "Which NOA divides NOPAT."),
  ];
}

/** The drawer's "what it does" for each input. */
export const ROIC_BOX_WHAT: Record<RoicAssumptionKey, string> = {
  riskFree: "The yield on 10-year US Treasuries at the fiscal-year end: what an investor earns without default risk. It is the base of the cost of equity, and the cost of debt when none can be implied from the 10-K.",
  erp: "The extra return investors expect from US stocks over Treasuries. Damodaran's implied premium reads it from the S&P 500's price and expected cash flows, published each January.",
  industry: "The company's beta comes from its industry: the average unlevered beta of US companies in the same Damodaran industry, corrected for their cash, then relevered with the company's own debt-to-equity ratio.",
  unleveredBeta: "The analyst's own unlevered beta, replacing the industry's. It is relevered the same way.",
  costOfDebt: "What the company pays on its debt before tax: interest expense over average total debt, from the 10-K (as in step 4). It is taken after tax at the marginal rate.",
  marginalTaxRate: "The rate at which interest saves tax: it relevers the beta and gives the after-tax cost of debt. The US federal statutory rate; state taxes are not included.",
  equityBasis: "How equity is weighted against debt. The public float (market value of shares held by non-affiliates at mid-year, from the 10-K cover) approximates market value; book equity is the alternative.",
  balanceBasis: "Ratios divide by NOA, net debt and equity at the year-end (the reference method), or by the average of the two year-ends, which suits fast-growing companies better.",
};

export const formatBoxValue = (key: RoicAssumptionKey, v: unknown) => formatRoicAssumption(key, v);

// ——— Explanations ———

export function explainRoicChapter(n: 1 | 2 | 3, company: string, ratios: RoicRatios, w: WaccResult, ee: EconomicEarnings, meta: Record<RoicAssumptionKey, InputMeta>): ExplainSection[] {
  const s = ratios.economic.current;
  const a = s.alternative;
  const t = (r: Ratio, k: "rate" | "multiple" = "rate") => ratioText(r, k);
  if (n === 1) {
    return [
      { heading: "What this shows", lines: [`Whether ${possessive(company)} business earns more on its operating capital than investors require: ROIC against the cost of capital (WACC). The difference, applied to NOA, is the economic earnings.`] },
      {
        heading: "The figures",
        lines: [
          `NOPAT ${num(s.nopatM)} M$ ÷ NOA ${num(s.balances.noaM)} M$ = ROIC ${t(a.roic)} (NOPAT margin ${t(a.nopatMargin)} × turnover ${t(a.operatingAssetTurnover, "multiple")}).`,
          `NOPAT − net income = ${num(s.nfe.totalM)} M$: financing ${num(s.nfe.financingM)} M$ (net interest ${num(s.nfe.afterTaxNetInterestM)}, lease interest ${num(s.nfe.afterTaxLeaseInterestM)}) and one-off and other items ${num(s.nfe.oneOffOtherM)} M$.`,
          `ROE ${t(s.roeTerms.roe)} = ROIC ${t(a.roic)} + spread × leverage ${t(s.roeTerms.spreadTimesLeverage)} − one-off and other items / equity ${t(s.roeTerms.oneOffOtherOverEquity)}.`,
          ee.value.ok ? `Economic earnings = (${t(ee.roic)} − ${t(ee.wacc)}) × ${num(ee.noaM)} M$ = ${num(ee.value.value)} M$ (${s.balances.basis === "average" ? "average" : "year-end"} NOA).` : `Economic earnings not computed: ${ee.value.nm}.`,
        ],
      },
      { heading: "Method", lines: ["Alternative DuPont (CLAUDE.md §5): the one-off and other items are kept apart from financing, so the identity is exact when NOA = net debt + equity; any gap is shown, never plugged."] },
    ];
  }
  if (n === 2) {
    return [
      { heading: "What this shows", lines: ["The return investors require, from sourced market data and the 10-K, weighted between equity and debt."] },
      { heading: "The figures", lines: [`Cost of equity ${w.calc.costOfEquity}.`, `Beta ${w.calc.leveredBeta}.`, `Cost of debt after tax ${w.calc.costOfDebtAfterTax}.`, `WACC ${w.calc.wacc}.`] },
      { heading: "Sources", lines: (["riskFree", "erp", "industry", "costOfDebt", "equityBasis"] as RoicAssumptionKey[]).map((k) => `${meta[k].pill}: ${meta[k].calc}`) },
    ];
  }
  return [
    { heading: "What this shows", lines: ["The inputs that are not in the filing, each with its source and date. Click one to change it."] },
    { heading: "Method", lines: ["Every change needs a reason and is written to the journal (tool 5-roic); undo is possible for 10 seconds; Revert goes back to the sourced default."] },
  ];
}
