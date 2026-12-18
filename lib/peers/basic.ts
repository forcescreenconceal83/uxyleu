// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
// Step 6 peer figures in "basic + rules" mode (docs/decisions.md, "Step 6: basic mode"): steps 4
// and 5 run on a filing's face statements with code rules and sourced defaults only. No footnote
// item is extracted (no AI call), no analyst decision is read: the line rules of
// lib/reformulate/lineProposals.ts, the step-4 defaults from the filing (lib/reformulate/defaults.ts)
// and the step-5 defaults (lib/roic/wacc.ts). The same function gives the run's company its
// "basic" column, so the comparison with peers is like-for-like. A balance sheet that does not tie
// out gives n/m, never ratios. Pure, unit-tested.

import type { Fit } from "../checks/applicability";
import type { FactSet } from "../finance/facts";
import type { PrintedInput } from "../finance/printedLines";
import { computeReformulation, type PeriodResult, type Reformulation } from "../finance/reformulation";
import { REFERENCE_ASSUMPTIONS } from "../reformulate/decisions";
import { dataDefaults, type FredRate } from "../reformulate/defaults";
import { openLines, proposalsFor, withoutLineChoices, withProposals } from "../reformulate/lineProposals";
import { economicEarnings, type EconomicEarnings } from "../roic/economic";
import type { PublicFloat } from "../roic/publicFloat";
import { computeRoicRatios, nm, type Ratio, type RatioSet } from "../roic/ratios";
import { computeWacc, roicDefaults, type WaccResult } from "../roic/wacc";
import { leasePlacements, OTHER_LIABILITIES_REASON, otherLiabilitiesRule, placementNote } from "./basicRules";

export const BASIC_LABEL = "basic: no footnote adjustments";
// v2: nested lease liabilities placed from the filing's XBRL; generic "other liabilities" operating (basicRules.ts).
export const BASIC_VERSION = "peers-basic.v2";

export type FigureKey = "nopatMargin" | "turnover" | "roic" | "wacc" | "spread" | "economicEarnings";

/** One column of the step-6 table: a peer, or the run's company (basic or economic). */
export interface BenchFigures {
  mode: "basic" | "economic";
  cik: number;
  name: string;
  ticker: string | null;
  accession: string;
  periodEnd: string;
  /** The 10-K document and the XBRL facts the figures come from. */
  filingUrl: string | null;
  factsUrl: string;
  revenueM: number;
  /** Reported earnings: net income as filed. */
  netIncomeM: number;
  nopatM: number;
  noaM: number;
  netDebtM: number;
  equityM: number;
  /** NOA − (net debt + equity); |x| ≤ 0.5 M$ ties out. */
  tieOutM: number;
  nopatMargin: Ratio;
  turnover: Ratio;
  roic: Ratio;
  wacc: Ratio;
  /** ROIC − WACC. */
  spread: Ratio;
  /** (ROIC − WACC) × NOA, M$. */
  economicEarnings: Ratio;
  /** How each figure was obtained, with the figures. */
  calc: Record<FigureKey, string>;
  /** Not meaningful as a whole ("does not tie out: …"): no ratio is shown. */
  nm: string | null;
  /** What the rules decided for this company (shown in the drawer). */
  notes: string[];
}

export interface BasicInput {
  facts: FactSet;
  printed?: PrintedInput;
  sic: string | null;
  publicFloat: PublicFloat | null;
  fred: FredRate | null;
  /** The applicability check with the data signals (lib/checks/applicability.ts). */
  fit?: Fit | null;
  /**
   * The market inputs every column shares: the run's step-5 risk-free rate and equity risk premium
   * (same market, fiscal-year ends within 12 months), so peers differ only by their own beta, debt
   * and cost of debt. Null: each company's own sourced defaults.
   */
  market?: Market | null;
}

export interface Market {
  riskFree: number;
  erp: number;
  /** Where they come from, in words ("FRED DGS10 on 2015-01-23; Damodaran implied ERP, Jan 2015"). */
  source: string;
}

export interface BasicRun {
  r: Reformulation;
  ratios: RatioSet;
  wacc: WaccResult;
  ee: EconomicEarnings;
  notes: string[];
}

const m1 = (n: number) => `${n < 0 ? "−" : ""}${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`;
const p1 = (r: Ratio, d = 1) => (r.ok ? `${r.value < 0 ? "−" : ""}${Math.abs(r.value * 100).toFixed(d)}%` : `n/m (${r.nm})`);

/** Steps 4 and 5 with rules and defaults only (the desk's own path with an empty journal and no footnote item). */
export function basicRun(input: BasicInput): BasicRun {
  const { facts, printed } = input;
  const probe = computeReformulation(facts, [], REFERENCE_ASSUMPTIONS, [], printed);
  const d = dataDefaults({ facts, current: probe.current.statements, prior: probe.prior?.statements ?? null, regime: probe.current.lease.regime.regime, capitalise: false, fred: input.fred, reclassifiedTaxM: 0 });
  // An unusual effective rate: the statutory rate, by rule (the analyst does not review a peer's tax line).
  const assumptions = { ...d.assumptions, provisionalTaxAccepted: true };
  const first = computeReformulation(facts, [], assumptions, withoutLineChoices([]), printed);
  // The step-4 line rules, then the basic-mode rules (lib/peers/basicRules.ts) for what they leave open.
  const open = openLines(first);
  const ruled = proposalsFor(open, {});
  const proposals = [...ruled, ...open.filter((o) => !ruled.some((p) => p.key === o.key)).flatMap((o) => otherLiabilitiesRule(o) ?? [])];
  // Lease liabilities are placed once the lines have their side (a generic "Other liabilities" holds QCOM's).
  const ruledRun = computeReformulation(facts, [], assumptions, withProposals([], proposals), printed);
  const placements = leasePlacements(ruledRun, printed?.leaseLocations ?? []);
  const r = placements.length ? computeReformulation(facts, [], assumptions, withProposals(placements.map((x) => x.choice), proposals), printed) : ruledRun;
  // The proposals the final balance sheet still uses (a remainder the lease placement explains is gone).
  const used = proposals.filter((p) => [r.current, r.prior].some((x) => x?.statements.issues.some((i) => i.key === p.key)));
  const cur = r.current;
  const rd = roicDefaults({ fyEnd: facts.periodEnd, sic: input.sic, current: cur, priorStatements: r.prior?.statements ?? null, publicFloat: input.publicFloat, fred: input.fred });
  const market = input.market;
  const implied = rd.meta.costOfDebt.pill === "from the 10-K · implied";
  const a = market ? { ...rd.assumptions, riskFree: market.riskFree, erp: market.erp, costOfDebt: implied ? rd.assumptions.costOfDebt : market.riskFree } : rd.assumptions;
  const ratios = computeRoicRatios(r, facts, a.balanceBasis).economic.current;
  const wacc = computeWacc(a, { current: cur, publicFloat: input.publicFloat, betaFile: rd.betaFile });
  const ee = economicEarnings(ratios, wacc.wacc);

  const notes = [
    "No footnote item is extracted for a peer: one-off gains and charges stay in its operating income.",
    cur.lease.regime.regime === "asc840" ? "Pre-ASC 842: operating leases are not capitalised (that needs the lease Note, read only for the run's company)." : "ASC 842: lease assets and liabilities are on the balance sheet; their interest is added back by rule.",
    `Tax: ${d.meta.taxMode?.pill ?? "from the 10-K"} (${d.meta.taxMode?.calc ?? ""}).`,
    `Operating cash 2% of sales; other non-operating income out of NOPAT (Mauboussin & Callahan, 2022).`,
    used.length ? `${used.length} balance-sheet line${used.length === 1 ? "" : "s"} placed by the code rules (${[...new Set(used.map((p) => p.reason))].slice(0, 3).join("; ")}).` : "Every balance-sheet line has a standard tag.",
    ...used.filter((p) => p.reason === OTHER_LIABILITIES_REASON && p.choice.period === "current").map((p) => `Placed by the code rules: ${open.find((o) => o.key === p.key)!.label} ${m1(open.find((o) => o.key === p.key)!.valueM)} M$ → operating (a generic “other liabilities” line, Mauboussin & Callahan, 2022).`),
    ...placements.filter((x) => x.period === "current").map((x) => `Placed by the code rules: ${placementNote(x)}`),
    market
      ? `Cost of capital: the run's risk-free rate and ERP (${market.source}); its own industry beta (${rd.industry.status === "mapped" ? rd.industry.industry : "no industry for its SIC"}), ${implied ? "implied cost of debt from its 10-K" : "no interest to imply a cost of debt: the risk-free rate"}, ${rd.meta.equityBasis.pill}.`
      : `Cost of capital: ${rd.meta.riskFree.pill} risk-free rate, ${rd.meta.erp.pill} ERP, ${rd.industry.status === "mapped" ? `industry ${rd.industry.industry}` : "no industry for its SIC"}, ${rd.meta.costOfDebt.pill} cost of debt, ${rd.meta.equityBasis.pill}.`,
  ];
  return { r, ratios, wacc, ee, notes };
}

/** Why the figures are not meaningful as a whole, or null. */
export function wholeNm(cur: PeriodResult, fit?: Fit | null): string | null {
  const kind = fit?.applicability.kind;
  if (kind && kind !== "operating") return `not an operating company: ${fit!.applicability.badge}${fit!.signals.length ? " by its data" : ""}`;
  if (!cur.bs.tieOut.ok) {
    const open = cur.bs.tieOut.unclassified;
    const lines = open.length ? `; ${open.length} line${open.length === 1 ? "" : "s"} no code rule places (${open.slice(0, 2).map((l) => `${l.label} ${m1(l.valueM)} M$`).join(", ")}${open.length > 2 ? "…" : ""})` : "";
    return `does not tie out: NOA and net debt + equity differ by ${m1(cur.bs.tieOut.differenceM)} M$${lines}`;
  }
  if (Math.abs(cur.nopat.checkM) > 0.05) return `NOPAT does not reconcile (top-down − bottom-up ${m1(cur.nopat.checkM)} M$)`;
  return null;
}

/** One table column from step 4's period result and step 5's figures (the peer's basic run, or the company's own). */
export function benchFigures(
  mode: BenchFigures["mode"],
  who: { cik: number; name: string; ticker: string | null; filingUrl: string | null },
  facts: FactSet,
  cur: PeriodResult,
  ratios: RatioSet,
  wacc: WaccResult,
  ee: EconomicEarnings,
  extra: { fit?: Fit | null; notes?: string[] } = {},
): BenchFigures {
  const whole = wholeNm(cur, extra.fit);
  const a = ratios.alternative;
  const gate = (r: Ratio): Ratio => (whole ? nm(whole) : r);
  const b = ratios.balances;
  const calc: Record<FigureKey, string> = {
    nopatMargin: `NOPAT ${m1(ratios.nopatM)} / sales ${m1(ratios.salesM)} M$`,
    turnover: `Sales ${m1(ratios.salesM)} / NOA ${m1(b.noaM)} M$ (${b.basis} balances)`,
    roic: `NOPAT ${m1(ratios.nopatM)} / NOA ${m1(b.noaM)} M$ = NOPAT margin × turnover`,
    wacc: wacc.calc.wacc,
    spread: `ROIC ${p1(a.roic)} − WACC ${p1(wacc.wacc, 2)}`,
    economicEarnings: `(ROIC − WACC) × NOA ${m1(b.noaM)} M$`,
  };
  return {
    mode,
    ...who,
    accession: facts.accession,
    periodEnd: facts.periodEnd,
    factsUrl: facts.url,
    revenueM: ratios.salesM,
    netIncomeM: ratios.netIncomeM,
    nopatM: ratios.nopatM,
    noaM: b.noaM,
    netDebtM: b.netDebtM,
    equityM: b.equityM,
    tieOutM: cur.bs.tieOut.differenceM,
    nopatMargin: gate(a.nopatMargin),
    turnover: gate(a.operatingAssetTurnover),
    roic: gate(a.roic),
    wacc: gate(wacc.wacc),
    spread: gate(ee.spreadOverWacc),
    economicEarnings: gate(ee.value),
    calc,
    nm: whole,
    notes: extra.notes ?? [],
  };
}

/** A peer (or the company's basic column) from its filing: steps 4 and 5 in basic + rules mode. */
export function peerFigures(input: BasicInput, who: { cik: number; name: string; ticker: string | null; filingUrl: string | null }): BenchFigures {
  const run = basicRun(input);
  return benchFigures("basic", who, input.facts, run.r.current, run.ratios, run.wacc, run.ee, { fit: input.fit, notes: run.notes });
}
