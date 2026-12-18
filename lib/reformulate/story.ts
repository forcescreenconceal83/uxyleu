// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
// What the step-4 screen says, in plain words (no AI: templates over the
// figures code computed). The headline, the reasons on each step, the chapter
// explanations, the sensitivities and the glossary. Figures that are not on
// the screen yet ("NOPAT if this item is added back", "+1 point of tax") come
// from computeReformulation with other inputs: no arithmetic of its own.
// Pure, unit-tested.

import { taxSanity } from "../finance/taxSanity";
import type { Treatment } from "../ai/prompts/classify";
import type { ProposedAdjustment } from "../ai/prompts/current";
import type { Adjustment, SettledRow } from "../finance/adjustments";
import type { FactSet } from "../finance/facts";
import type { MappingChoice } from "../finance/mapping";
import type { PrintedInput } from "../finance/printedLines";
import { computeReformulation, type PeriodResult, type Reformulation } from "../finance/reformulation";
import type { LeaseRegime } from "../filing/leaseRegime";
import type { Assumptions } from "./decisions";

const MINUS = "−";

/** 1642.21 → "1,642.2" (M$ implied). */
export function num(n: number, d = 1): string {
  const s = Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  return `${n < 0 && s !== (0).toFixed(d) ? MINUS : ""}${s}`;
}

/** Headline amounts: M$ up to 10,000 M$, then B$ with one decimal ("103.7 B$"). Detail rows stay in M$. */
export const HEADLINE_BILLIONS_FROM_M = 10_000;
export function big(n: number): string {
  return Math.abs(n) > HEADLINE_BILLIONS_FROM_M ? `${num(n / 1000)} B$` : `${num(n)} M$`;
}
/** The number alone (the unit shown beside it). */
export const bigValue = (n: number) => (Math.abs(n) > HEADLINE_BILLIONS_FROM_M ? num(n / 1000) : num(n));
export const bigUnit = (n: number) => (Math.abs(n) > HEADLINE_BILLIONS_FROM_M ? "B$" : "M$");

const ACRONYMS: Record<string, string> = { NVDA: "NVIDIA", AMD: "AMD", IBM: "IBM", INTC: "Intel", GE: "GE" };
const SUFFIX = /[\s,]+(?:corp(?:oration)?|inc(?:orporated)?|co(?:mpany)?|ltd|limited|plc|holdings?|group|n\.?v|s\.?a|ag|llc|lp)\.?$/i;

/** "NVIDIA CORP" → "NVIDIA" (ticker override); "SYMANTEC CORP" → "Symantec"; "Apple Inc." → "Apple". */
export function shortName(filerName: string, ticker?: string): string {
  if (ticker && ACRONYMS[ticker.toUpperCase()]) return ACRONYMS[ticker.toUpperCase()];
  let s = filerName.trim();
  while (SUFFIX.test(s)) s = s.replace(SUFFIX, "");
  if (s === s.toUpperCase()) s = s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
  return s;
}

const possessive = (name: string) => (/s$/i.test(name) ? `${name}'` : `${name}'s`);

const AS_TREATMENT: Record<ProposedAdjustment, Treatment> = {
  "add back to operating income": "add back to operating income",
  "remove from operating income": "remove from operating income",
  "capitalise as asset and debt": "capitalise as asset and debt (pre-ASC 842)",
  "reclassify out of income tax": "reclassify (e.g. tax, not operating)",
  "already on balance sheet – no adjustment": "already on balance sheet – no adjustment",
  "no adjustment": "no adjustment",
};

export const OUTCOME_WORD: Record<Treatment, string> = {
  "add back to operating income": "If added back",
  "remove from operating income": "If removed",
  "capitalise as asset and debt (pre-ASC 842)": "If capitalised",
  "already on balance sheet – no adjustment": "If left on the balance sheet",
  "reclassify (e.g. tax, not operating)": "If reclassified",
  "no adjustment": "If no adjustment",
};

export interface Outcome {
  treatment: Treatment;
  /** Who proposed it. */
  proposedBy: ("extraction" | "classification")[];
  nopatM: number;
  /** NOPAT change against the provisional NOPAT (the item left out). */
  effectM: number;
}

export interface OpenItem {
  id: string;
  label: string;
  amountM: number | null;
  outcomes: Outcome[];
  /**
   * The item is settled, but where the company reports it is to decide: its outcomes are "inside
   * operating income" (its treatment) and "below operating income" ("no adjustment": already excluded).
   */
  location?: { text: string };
}

/** The row settled with a treatment (accepted, classification set), for "what if" figures only. */
function settledAs(r: SettledRow, treatment: Treatment): SettledRow {
  const value = { ...(r.state.classify.value ?? { operating: "operating", recurring: "recurring" }), treatment } as NonNullable<SettledRow["state"]["classify"]["value"]>;
  return { ...r, state: { ...r.state, status: "accepted", decided: true, classify: { ...r.state.classify, value, decided: true, status: "confirmed", changed: treatment !== r.c?.treatment } } };
}

/** The treatments on the table for an open item: the extraction's and the classification's, each once. */
export function outcomeTreatments(r: SettledRow): { treatment: Treatment; proposedBy: Outcome["proposedBy"] }[] {
  const out: { treatment: Treatment; proposedBy: Outcome["proposedBy"] }[] = [];
  const add = (t: Treatment | undefined, by: "extraction" | "classification") => {
    if (!t) return;
    const hit = out.find((o) => o.treatment === t);
    if (hit) hit.proposedBy.push(by);
    else out.push({ treatment: t, proposedBy: [by] });
  };
  add(r.proposal.proposedAdjustment ? AS_TREATMENT[r.proposal.proposedAdjustment] : undefined, "extraction");
  add(r.c?.treatment, "classification");
  return out;
}

export interface StoryInput {
  facts: FactSet;
  rows: SettledRow[];
  assumptions: Assumptions;
  choices: MappingChoice[];
  r: Reformulation;
  /** The tax basis is the data-driven default (not set by the analyst): a what-if re-derives it, as the desk would. */
  taxFromDefault?: boolean;
  /** The printed statements, face structure and filing text, as the desk computes with them. */
  printed?: PrintedInput;
}

/** NOPAT if the rows were settled this way: with the tax basis the desk would then default to (an unusual rate → statutory). */
function whatIf(s: StoryInput, rows: SettledRow[], choices: MappingChoice[] = s.choices): number {
  const r = computeReformulation(s.facts, rows, s.assumptions, choices, s.printed);
  if (!s.taxFromDefault) return r.current.nopat.topDownM;
  const mode = taxSanity(r.current.statements.tax.valueM, r.current.reclassifiedTaxM, r.current.statements.pretax.valueM).unusual && r.current.statements.pretax.source ? "statutory" : "effective";
  return mode === s.assumptions.taxMode ? r.current.nopat.topDownM : computeReformulation(s.facts, rows, { ...s.assumptions, taxMode: mode }, choices, s.printed).current.nopat.topDownM;
}

const isOpen = (r: SettledRow) => r.state.status === "to_decide" || r.state.status === "ai";

/** A location question settled one way: inside (the item's treatment applies) or below ("no adjustment": already excluded). */
const locationChoice = (id: string, t: Treatment): MappingChoice => ({ kind: "location", period: "current", itemId: id, where: t === "no adjustment" ? "below" : "inside" });

export function openItems(s: StoryInput): OpenItem[] {
  const base = s.r.current.nopat.topDownM;
  const items: OpenItem[] = s.rows.filter(isOpen).map((row) => ({
    id: row.proposal.id,
    label: row.item.label,
    amountM: row.item.amountM,
    outcomes: outcomeTreatments(row).map(({ treatment, proposedBy }) => {
      const rows = s.rows.map((x) => (x === row ? settledAs(x, treatment) : x));
      const nopatM = whatIf(s, rows);
      return { treatment, proposedBy, nopatM, effectM: nopatM - base };
    }),
  }));
  // Settled items whose place in the income statement is to decide.
  for (const n of s.r.items.notApplied.filter((x) => x.reason === "location unclear")) {
    const row = s.rows.find((x) => x.proposal.id === n.itemId);
    const t = row?.state.classify.value?.treatment;
    if (!row || !t) continue;
    items.push({
      id: n.itemId,
      label: n.label,
      amountM: n.amountM,
      location: { text: n.locationText ?? "" },
      outcomes: ([t, "no adjustment"] as Treatment[]).map((treatment) => {
        const nopatM = whatIf(s, s.rows, [...s.choices, locationChoice(n.itemId, treatment)]);
        return { treatment, proposedBy: ["classification"], nopatM, effectM: nopatM - base };
      }),
    });
  }
  return items;
}

export interface Headline {
  company: string;
  reportedM: number;
  nopatM: number;
  noaM: number;
  sentence: string;
  provisional: boolean;
  open: OpenItem[];
  /** NOPAT over every combination of the open items' outcomes; null when nothing is open. */
  range: [number, number] | null;
  banner: string | null;
  rangeText: string | null;
}

/** NOPAT for every combination of outcomes (open items ≤ 6; beyond, each item's extremes added up). */
function rangeOf(s: StoryInput, open: OpenItem[]): [number, number] | null {
  if (!open.length) return null;
  if (open.length > 6) {
    const base = s.r.current.nopat.topDownM;
    const lo = open.reduce((a, o) => a + Math.min(0, ...o.outcomes.map((x) => x.effectM)), base);
    const hi = open.reduce((a, o) => a + Math.max(0, ...o.outcomes.map((x) => x.effectM)), base);
    return [lo, hi];
  }
  let combos: Treatment[][] = [[]];
  for (const o of open) combos = combos.flatMap((c) => (o.outcomes.length ? o.outcomes.map((x) => [...c, x.treatment]) : [[...c, "no adjustment" as Treatment]]));
  const values = combos.map((combo) => {
    const rows = s.rows.map((x) => {
      const k = open.findIndex((o) => o.id === x.proposal.id && !o.location);
      return k >= 0 ? settledAs(x, combo[k]) : x;
    });
    const located = open.flatMap((o, k) => (o.location ? [locationChoice(o.id, combo[k])] : []));
    return whatIf(s, rows, [...s.choices, ...located]);
  });
  return [Math.min(...values), Math.max(...values)];
}

export function headline(s: StoryInput, company: string): Headline {
  const c = s.r.current;
  const open = openItems(s);
  const range = rangeOf(s, open);
  const nopatM = c.nopat.topDownM;
  const noaM = c.bs.noaM;
  const verb = nopatM >= 0 ? "earned" : "lost";
  const capital = noaM > 0 ? `on ${big(noaM)} of operating capital` : `with negative operating capital (${big(noaM)})`;
  const sentence = `${possessive(company)} business ${verb} ${big(Math.abs(nopatM))} after tax ${capital}.`;
  const n = open.length;
  const banner = n
    ? `${n} decision${n === 1 ? "" : "s"} left before these numbers are final: ${open.map((o) => `${o.label}${o.amountM === null ? "" : ` (${num(Math.abs(o.amountM))} M$)`}`).join("; ")}`
    : null;
  const rangeText = range
    ? Math.abs(range[1] - range[0]) < 0.05
      ? `provisional: ${bigValue(range[0])} once ${n === 1 ? "the decision is" : "the decisions are"} taken`
      : `provisional: ${bigValue(range[0])} – ${bigValue(range[1])} depending on ${n} decision${n === 1 ? "" : "s"}`
    : null;
  return { company, reportedM: c.nopat.adjustedOperatingIncomeM - c.adjustmentsM - c.lease.interestM, nopatM, noaM, sentence, provisional: n > 0, open, range, banner, rangeText };
}

export type Group = "One-off gains removed" | "One-off costs added back" | "Kept as reported" | "Hidden lease cost" | "Tax on operations" | "Still to decide";

const REASON: Record<string, { add?: string; remove?: string; none?: string; tax?: string }> = {
  gain_loss_sale: { remove: "one-off gain, not repeated next year", add: "one-off loss, not repeated next year", none: "treated as part of operations" },
  acquisition_costs: { add: "one-off deal cost, not operations", none: "deal costs kept as operating" },
  inventory_writedown: { add: "write-down distorts this year's margin", none: "provisions kept in cost of sales" },
  inventory_recovery: { remove: "written-off stock sold, inflates margin", none: "kept in this year's margin" },
  restructuring: { add: "one-off reorganisation, not recurring", none: "restructuring kept as operating" },
  impairment: { add: "one-off write-down, not cash spent", none: "impairment kept as operating" },
  litigation: { add: "one-off legal cost", none: "legal cost kept as operating", tax: "one-off tax charge, not operations" },
  operating_leases: { none: "already on the balance sheet" },
  other: { add: "one-off cost, not recurring", remove: "one-off income, not recurring", none: "kept as reported" },
};

/** 4–8 words on why a step is there. */
export function stepReason(a: Pick<Adjustment, "category" | "kind" | "signedM" | "treatment">): string {
  const r = REASON[a.category] ?? REASON.other;
  if (a.kind === "tax") return r.tax ?? "one-off tax charge, not operations";
  if (a.kind === "lease") return "rent hides the cost of borrowing";
  if (a.kind === "excluded") return "already below operating income";
  if (a.kind === "none") return r.none ?? "kept as reported";
  return (a.signedM >= 0 ? r.add : r.remove) ?? (a.signedM >= 0 ? "one-off cost, not recurring" : "one-off income, not recurring");
}

export function groupOf(a: Pick<Adjustment, "kind" | "signedM">): Group {
  if (a.kind === "tax") return "Tax on operations";
  if (a.kind === "lease") return "Hidden lease cost";
  if (a.kind === "none" || a.kind === "excluded") return "Kept as reported";
  return a.signedM < 0 ? "One-off gains removed" : "One-off costs added back";
}

export const LEASE_SENTENCE: Record<LeaseRegime, string> = {
  asc840: "Before 2019, leases were off the balance sheet, so we add them.",
  asc842: "Since 2019, leases are already on the balance sheet, so nothing is added; only the interest inside rent moves to financing.",
};

export const GLOSSARY = {
  NOPAT: "Net operating profit after tax: what the business earns from operations, after tax, as if it had no debt.",
  NOA: "Net operating assets: the capital tied up in running the business (operating assets minus operating liabilities).",
  "net debt": "Debt and lease obligations minus spare cash and investments; negative means more cash than debt.",
  "working capital": "Operating current assets (receivables, inventory, operating cash) minus operating current liabilities (payables, accruals).",
  "effective tax rate": "Income tax divided by pre-tax income, from the income statement (one-off tax items taken out).",
} as const;
export type GlossaryKey = keyof typeof GLOSSARY;

export interface Sensitivity {
  key: "tax" | "cash" | "leaseRate" | "years" | "nonop";
  text: string;
  dNopatM: number;
  dNoaM: number;
}

/** What one step of each assumption does to NOPAT and NOA (computeReformulation rerun). */
export function sensitivities(s: StoryInput): Sensitivity[] {
  const base = s.r.current;
  const run = (a: Partial<Assumptions>) => computeReformulation(s.facts, s.rows, { ...s.assumptions, ...a }, s.choices).current;
  const diff = (x: PeriodResult) => ({ dNopatM: x.nopat.topDownM - base.nopat.topDownM, dNoaM: x.bs.noaM - base.bs.noaM });
  const sgn = (n: number) => `${n >= 0 ? "+" : MINUS}${num(Math.abs(n))}`;
  const out: Sensitivity[] = [];
  const t = diff(run({ taxRate: base.nopat.taxRate + 0.01 }));
  out.push({ key: "tax", text: `+1 point of tax → NOPAT ${sgn(t.dNopatM)}`, ...t });
  const c = diff(run({ operatingCashPct: Math.min(1, s.assumptions.operatingCashPct + 0.01) }));
  out.push({ key: "cash", text: `+1 point of cash → NOA ${sgn(c.dNoaM)}`, ...c });
  if (base.lease.embedded) {
    const l = diff(run({ leaseRate: s.assumptions.leaseRate + 0.01 }));
    out.push({ key: "leaseRate", text: `+1 point of lease rate → NOPAT ${sgn(l.dNopatM)}`, ...l });
  }
  if (base.lease.capitalised) {
    const l = diff(run({ leaseRate: s.assumptions.leaseRate + 0.01 }));
    out.push({ key: "leaseRate", text: `+1 point of lease rate → NOPAT ${sgn(l.dNopatM)}, NOA ${sgn(l.dNoaM)}`, ...l });
    const y = diff(run({ thereafterYears: s.assumptions.thereafterYears + 1 }));
    out.push({ key: "years", text: `+1 year for “thereafter” → NOA ${sgn(y.dNoaM)}`, ...y });
  }
  const n = diff(run({ nonOperatingOut: !s.assumptions.nonOperatingOut }));
  out.push({ key: "nonop", text: `${s.assumptions.nonOperatingOut ? "Keeping it" : "Removing it"} → NOPAT ${sgn(n.dNopatM)}`, ...n });
  return out;
}

export interface ExplainSource {
  label: string;
  /** "us-gaap:Revenues · 0001045810-15-000036" or "MD&A p.29". */
  where: string;
  item?: { blockIndex: number | null; sectionId: string | null; quote: string; page: string | null; title: string };
}

export interface ExplainSection {
  heading: string;
  lines: string[];
  sources?: ExplainSource[];
}

const tagOf = (l: { source: { tag: string; accession: string } | null } | null | undefined) => (l?.source ? `us-gaap:${l.source.tag} · ${l.source.accession}` : "derived by code");

/** The chapter's explanation, written by code from the figures. */
export function explainChapter(n: 1 | 2 | 3, r: Reformulation, company: string): ExplainSection[] {
  const c = r.current;
  const st = c.statements;
  const nop = c.nopat;
  if (n === 1) {
    const applied = r.items.applied.filter((a) => a.kind === "operating" && a.signedM !== 0);
    return [
      { heading: "What this shows", lines: [`How ${possessive(company)} reported operating income of ${big(st.operatingIncome.valueM)} becomes NOPAT of ${big(nop.topDownM)}: one-off items out, the hidden lease cost back, tax as if there were no debt.`] },
      {
        heading: "The figures",
        lines: [
          `Reported operating income ${num(st.operatingIncome.valueM)} M$.`,
          ...applied.map((a) => `${a.label}: ${a.signedM > 0 ? "+" : MINUS}${num(Math.abs(a.signedM))} M$ (${a.treatment}).`),
          ...(c.lease.capitalised ? [`Implied lease interest: +${num(c.lease.interestM)} M$ (${(c.lease.pv!.rate * 100).toFixed(2)}% × ${num(c.lease.pv!.pvM)} M$ of capitalised leases).`] : []),
          ...(c.lease.embedded && c.lease.interestM ? [`Lease interest inside rent (ASC 842): +${num(c.lease.interestM)} M$ (${(c.lease.embedded.rate * 100).toFixed(2)}% × ${c.lease.embedded.basis === "average" ? "average " : ""}operating-lease liability ${num(c.lease.embedded.averageM)} M$).`] : []),
          `Operating taxes: ${MINUS}${num(nop.operatingTaxesM)} M$ at ${(nop.taxRate * 100).toFixed(1)}%.`,
          `NOPAT: ${num(nop.topDownM)} M$; from net income (bottom-up) ${num(nop.bottomUpM)} M$.`,
        ],
        sources: [
          { label: "Operating income", where: tagOf(st.operatingIncome) },
          { label: "Income tax", where: tagOf(st.tax) },
          ...applied.map((a) => ({ label: a.label, where: `${a.row.item.sectionTitle ?? a.row.item.sectionId ?? "10-K"} p.${a.row.item.page ?? "—"}`, item: { blockIndex: a.row.item.blockIndex, sectionId: a.row.item.sectionId, quote: a.row.item.quote, page: a.row.item.page, title: a.label } })),
        ],
      },
      { heading: "Method", lines: ["Each item you settled moves operating income by its amount, in the direction of its treatment. Taxes use the tax-shield form, so the result is the same when computed from net income."] },
    ];
  }
  if (n === 2) {
    const b = c.bs;
    return [
      { heading: "What this shows", lines: [`Of ${possessive(company)} assets, which ones run the business (${big(b.noaM)} of net operating assets) and which are spare cash and investments; and how that capital is financed.`] },
      {
        heading: "The figures",
        lines: [
          `Operating cash ${num(b.operatingCashM)} M$; financial cash and short-term investments ${num(b.financialCashM)} M$; long-term investments ${num(b.ltInvestmentsM)} M$.`,
          `Working capital ${num(b.nowcM)} M$ + long-term operating assets net ${num(b.noltaM)} M$ = NOA ${num(b.noaM)} M$.`,
          `Net debt ${num(b.netDebtM)} M$${b.netDebtM < 0 ? " (more cash than debt)" : ""} + equity ${num(b.equityM)} M$ = ${num(b.totalCapitalM)} M$.`,
          ...(c.lease.capitalised ? [`Capitalised leases ${num(b.leaseAssetM)} M$ added to both sides.`] : []),
        ],
        sources: [
          { label: "Equity", where: tagOf(st.equity) },
          ...st.sections.map((s) => ({ label: s.label, where: `subtotal ${s.totalNote} · ${s.lines.length} lines mapped from XBRL` })),
        ],
      },
      { heading: "Method", lines: ["Each balance-sheet line is classified as operating or financing; operating cash is a share of sales. Both sides must be equal: no line is left out."] },
    ];
  }
  return [
    { heading: "What this shows", lines: ["The few choices that are not in the filing, each with its default, why, and what one step changes."] },
    {
      heading: "The figures",
      lines: [
        `Tax rate ${(nop.taxRate * 100).toFixed(1)}% (${r.assumptions.taxRate !== null ? "set by the analyst" : r.assumptions.taxMode}); effective ${(nop.effectiveRate * 100).toFixed(1)}%, statutory ${(st.statutoryRate.value * 100).toFixed(1)}%.`,
        `Operating cash ${(r.assumptions.operatingCashPct * 100).toFixed(1)}% of sales = ${num(c.bs.operatingCashM)} M$.`,
        ...(c.lease.capitalised ? [`Leases at ${(r.assumptions.leaseRate * 100).toFixed(2)}%, “thereafter” over ${r.assumptions.thereafterYears} years.`] : []),
        ...(c.lease.embedded ? [`Lease interest rate ${(r.assumptions.leaseRate * 100).toFixed(2)}% on the operating-lease liability (ASC 842).`] : []),
      ],
      sources: [{ label: "Statutory rate", where: st.statutoryRate.source ? `us-gaap:${st.statutoryRate.source.tag} · ${st.statutoryRate.source.accession}` : st.statutoryRate.note }],
    },
    { heading: "Method", lines: ["Every change needs a reason and is written to the journal; undo is possible for 10 seconds."] },
  ];
}
