// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
// What chapters ① and ② show, as data: the self-playing scenes and the
// "Reported | Adjustments | Adjusted" tables below them. Every figure is a
// field of computeReformulation's result or an exact identity over those
// fields (checked in scene.test.ts): nothing is re-calculated here. Display
// rounding follows one rule: leaves are rounded, totals show the rounded true
// value, and a "Rounding" row carries any difference so rows and columns add.
// Pure, unit-tested; nothing is specific to one company.

import type { Treatment } from "../ai/prompts/classify";
import { EXCLUDED_TREATMENT, type Adjustment, type ItemAdjustments } from "../finance/adjustments";
import type { MappedLine } from "../finance/mapping";
import type { PeriodResult } from "../finance/reformulation";
import { itemNature } from "../format";
import { PROVISIONAL_TAX_LABEL } from "../finance/taxSanity";
import { LEASE_SENTENCE, big, num, type OpenItem } from "./story";

const MINUS = "−";
/** Tenths: the display unit (0.1 M$). */
const T = (n: number) => Math.round(n * 10);
const fromT = (t: number) => t / 10;
const sgn = (n: number) => `${n > 0 ? "+" : n < 0 ? MINUS : ""}${num(Math.abs(n))}`;
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

// ── Tax breakdown ────────────────────────────────────────────────────────────

export interface TaxBreakdown {
  /** Operating taxes (positive = a charge). */
  totalM: number;
  /** Tax on reported operating income: reported tax + t × (net interest − other income removed). */
  onReportedM: number;
  /** Tax items taken out of tax: R plus the provisional line P. */
  taxItemsM: number;
  /** The provisional line alone (an unusual rate normalised at the statutory rate); 0 when none. */
  provisionalM: number;
  /** Tax on the adjustments and lease interest: t × (A + L). */
  onAdjustmentsM: number;
  rate: number;
  /** Effective rate and no tax item: the reported part is t × operating income. */
  plain: boolean;
  label: string;
  reportedLabel: string;
}

/**
 * Operating taxes split into what the reported figure carries and what the
 * adjustments add: onReported − taxItems + onAdjustments = operatingTaxes,
 * for any rate (operating taxes = tax − R + t × X, X = A + L + net interest − other income).
 */
export function taxBreakdown(p: PeriodResult): TaxBreakdown {
  const n = p.nopat;
  const t = n.taxRate;
  const onReportedM = p.statements.tax.valueM + t * (n.netInterestM - n.nonopRemovedM);
  const onAdjustmentsM = t * (p.adjustmentsM + p.lease.interestM);
  const provisionalM = p.provisionalTax?.amountM ?? 0;
  const plain = p.reclassifiedTaxM === 0 && provisionalM === 0 && Math.abs(t - n.effectiveRate) < 1e-12;
  const benefit = n.operatingTaxesM < 0;
  return {
    totalM: n.operatingTaxesM,
    onReportedM,
    taxItemsM: p.reclassifiedTaxM + provisionalM,
    provisionalM,
    onAdjustmentsM,
    rate: t,
    plain,
    label: `${benefit ? "Tax benefit" : "Tax"} ${pct(t)}`,
    reportedLabel: plain ? "on reported income" : `reported tax ${num(p.statements.tax.valueM)} + ${pct(t)} × (interest − other income ${num(n.netInterestM - n.nonopRemovedM)})`,
  };
}

// ── Items: names, reported effects ───────────────────────────────────────────

const SHORT: Record<string, string> = {
  inventory_recovery: "Inventory sold",
  inventory_writedown: "Inventory provisions",
  acquisition_costs: "Acquisition costs",
  restructuring: "Restructuring",
  impairment: "Impairment",
  litigation: "Litigation",
  operating_leases: "Leases",
};

const firstWords = (label: string) => label.split(/\s+/).slice(0, 3).join(" ").replace(/[,;:]$/, "");

/** A 2–3-word name from the category ("Gain on sale", "Inventory provisions"); "other" from the label's own words. */
export function shortLabel(category: string, label: string, raisesNopat: boolean): string {
  if (category === "gain_loss_sale") return raisesNopat ? "Loss on sale" : "Gain on sale";
  // Litigation and other items: the category says nothing about which one it is; the label does ("EC fine reversal").
  if (category === "litigation" || !(category in SHORT)) return cardName(category, label, raisesNopat);
  return SHORT[category];
}

/** Words that never tell two items apart. */
const FILLER = new Set(
  "a an the of on in to for from with by and or as at net total other certain previously accrued related non-cash noncash charge charges cost costs expense expenses item items amount amounts arrangements not yet placed into its their our this that these those which during fiscal year years".split(" "),
);
/** The category's own noun, appended to the label's distinguishing words ("Equipment impairment"); null: the label's words name the item alone. */
const HEAD: Record<string, string | null> = { impairment: "impairment", restructuring: "restructuring", acquisition_costs: "acquisition costs", inventory_writedown: "inventory provisions", inventory_recovery: "inventory sold", litigation: null, other: null, operating_leases: "leases", tax_item: "tax item" };
const REVERSAL = /^(?:reduction|reversal|release|recovery|reversals|releases)$/i;

/**
 * A card name from the item's own label, at most 4 words: its first `n` distinguishing words, then the
 * category's noun ("Asset impairment", "Equipment impairment", "EC fine reversal", "Altera divestiture gain").
 */
export function cardName(category: string, label: string, raisesNopat: boolean, n = 1): string {
  const gainLoss = /^(?:gain|loss)(?:es|s)?$/i;
  const raw = label.replace(/\([^)]*\)/g, " ").split(/[\s,;:/]+/).filter(Boolean);
  const otherGain = category === "other" ? raw.find((w) => gainLoss.test(w)) : undefined;
  const head = category === "gain_loss_sale" ? (raisesNopat ? "loss" : "gain") : otherGain ? (/^gain/i.test(otherGain) ? "gain" : "loss") : (HEAD[category] ?? null);
  const stem = (w: string) => w.toLowerCase().replace(/(?:es|s)$/, "");
  // The category's own words are the head, not a distinguishing word.
  const own = new Set([...(head ?? "").split(" "), ...(category === "gain_loss_sale" || otherGain ? ["gain", "loss", "sale", "disposal"] : []), ...(category === "litigation" ? ["litigation", "legal", "settlement", "accrual"] : [])].filter(Boolean).map(stem));
  const reversal = raw.some((w) => REVERSAL.test(w));
  const kept = raw.map((w, i) => ({ w, i })).filter(({ w }) => !FILLER.has(w.toLowerCase()) && !own.has(stem(w)) && !REVERSAL.test(w) && !/^[\d.,$%]+$/.test(w));
  // Proper names ("Altera", "EC", "Escrowed Shares") first, a run of capitalised words as one unit; then the rest in label order.
  const proper = (x: { w: string; i: number }) => /^[A-Z]{2,}$/.test(x.w) || (x.i > 0 && /^[A-Z]/.test(x.w));
  const units: { words: string[]; proper: boolean }[] = [];
  for (const x of kept) {
    const last = units[units.length - 1];
    if (last?.proper && proper(x) && kept[kept.indexOf(x) - 1]?.i === x.i - 1) last.words.push(x.w);
    else units.push({ words: [x.w], proper: proper(x) });
  }
  const ordered = [...units.filter((u) => u.proper), ...units.filter((u) => !u.proper)];
  const room = 4 - (head ? head.split(" ").length : 0) - (reversal ? 1 : 0);
  // With a head: n units ("Equipment impairment"). Without (litigation, other): the label's words alone name the item, up to 3 ("EC fine").
  const pick: string[] = [];
  const most = Math.max(1, Math.min(room, head ? Infinity : 2 + n));
  for (const u of head ? ordered.slice(0, n) : ordered) for (const w of u.words) if (pick.length < most) pick.push(w);
  if (!pick.length) return SHORT[category] ?? (category === "gain_loss_sale" ? (raisesNopat ? "Loss on sale" : "Gain on sale") : firstWords(label));
  // One word alone ("3dfx") says what, not which kind: the category's noun follows.
  const tail = head ? [head] : pick.length === 1 && !reversal && category === "litigation" ? ["litigation"] : [];
  const name = [...pick, ...tail, ...(reversal ? ["reversal"] : [])].join(" ");
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/** Card names that tell the cards apart: the category's name when it is the only one; else the label's own words, never a number. */
export function distinctNames(cards: { short: string; category: string; label: string; raises: boolean; amountM: number }[]): string[] {
  const names = cards.map((c) => c.short);
  const clash = (i: number) => names.some((x, j) => j !== i && x.toLowerCase() === names[i].toLowerCase());
  for (let n = 1; n <= 3; n++) {
    const dup = names.map((_, i) => clash(i));
    if (!dup.some(Boolean)) return names;
    dup.forEach((d, i) => {
      if (d) names[i] = cardName(cards[i].category, cards[i].label, cards[i].raises, n);
    });
  }
  // Labels with the same words: the amount tells them apart.
  return names.map((x, i) => (clash(i) ? `${x} (${num(Math.abs(cards[i].amountM), 0)})` : x));
}

/** Pre-tax effect of settling an item a given way (0 when it moves no line). */
export const outcomeEffect = (t: Treatment, amountM: number | null) => (amountM === null ? 0 : t === "add back to operating income" ? Math.abs(amountM) : t === "remove from operating income" ? -Math.abs(amountM) : 0);

/** The effect an item has inside the reported figure: a charge lowered it (−), a gain raised it (+); 0 when unclear. */
function reportedEffectOf(item: Omit<Parameters<typeof itemNature>[0], "category"> & { category: string; amountM: number | null }): number {
  if (item.amountM === null) return 0;
  const a = Math.abs(item.amountM);
  const nature = itemNature(item as Parameters<typeof itemNature>[0]);
  return nature === "charge" || nature === "loss" ? -a : nature === "gain" || nature === "recovery" ? a : 0;
}

// ── Display rounding ─────────────────────────────────────────────────────────

/** One displayed row: the three cells (null = shown as "—"). */
export interface Cells {
  r: number | null;
  a: number | null;
  d: number | null;
}

// ── Chapter ① table ──────────────────────────────────────────────────────────

/** "excluded": an item added back or removed that the company reports below operating income: kept out, no effect. */
export type RowKind = "before" | "item" | "lease" | "kept" | "excluded" | "open" | "rounding" | "subtotal" | "tax" | "taxItem" | "provisionalTax" | "nopat";

export interface TableRow {
  id: string;
  kind: RowKind;
  label: string;
  /** Short muted line under the label. */
  note?: string;
  /** Unrounded values (reported, adjusted). */
  trueR: number;
  trueD: number;
  /** Displayed values, in M$ at 0.1 (rows add across, columns add down). */
  show: Cells;
  itemId?: string;
  open?: OpenItem;
  by?: "analyst" | "code" | "open";
  /** Card name in the scene. */
  short?: string;
  source?: { blockIndex: number | null; sectionId: string | null; quote: string; page: string | null; title: string };
  /** Open: the pre-tax effect if it is settled the adjusting way (a location question moves nothing in the Reported column). */
  ifAdjustedM?: number;
  /** Where the company reports it ("excluded" rows and location questions). */
  location?: { text: string; line: string | null; source?: { blockIndex: number; quote: string; page: string | null } };
}

export interface EarningsTable {
  rows: TableRow[];
  /** Displayed rounding differs from the unrounded figures somewhere. */
  roundingNote: boolean;
  /** Σ displayed adjustments of the applied pre-tax steps (items + lease), for the caption. */
  appliedAdjShown: number;
}

interface Leaf {
  id: string;
  kind: "item" | "lease" | "kept" | "excluded" | "open";
  category?: string;
  ifAdjustedM?: number;
  location?: TableRow["location"];
  label: string;
  note?: string;
  r: number;
  d: number;
  itemId?: string;
  open?: OpenItem;
  by: "analyst" | "code" | "open";
  short: string;
  source?: TableRow["source"];
  /** Card order: removals, add-backs, lease, open. */
  order: number;
}

const sourceOf = (a: { label: string; item: { blockIndex: number | null; sectionId: string | null; quote: string; page: string | null } }) =>
  a.item.blockIndex === null ? undefined : { blockIndex: a.item.blockIndex, sectionId: a.item.sectionId, quote: a.item.quote, page: a.item.page, title: a.label };

/** The leaves of the pre-tax section, in card order. */
function leavesOf(p: PeriodResult, items: ItemAdjustments | null, open: OpenItem[], openRows: Map<string, { category: string; label: string; quote: string; sectionId: string | null; negative: boolean; amountM: number | null; blockIndex: number | null; page: string | null }>): Leaf[] {
  const out: Leaf[] = [];
  if (items && p.itemsApplied) {
    for (const a of items.applied as Adjustment[]) {
      const it = a.row.item;
      if (a.kind === "operating") {
        out.push({ id: a.itemId, kind: "item", category: a.category, label: a.label, note: a.treatment, r: -a.signedM, d: 0, itemId: a.itemId, by: "analyst", short: shortLabel(a.category, a.label, a.signedM > 0), source: sourceOf({ label: a.label, item: it }), order: a.signedM < 0 ? 0 : 1 });
      } else if (a.kind === "excluded" && a.location) {
        // Reported below operating income: in neither column (it is not part of operating income), shown with why.
        const e = a.location.evidence;
        const where = e.line ? `in “${e.line}”` : "below operating income";
        out.push({ id: a.itemId, kind: "excluded", category: a.category, label: a.label, note: `${EXCLUDED_TREATMENT} · ${where} · no effect`, r: 0, d: 0, itemId: a.itemId, by: e.via === "analyst" ? "analyst" : "code", short: shortLabel(a.category, a.label, (a.effectIfInsideM ?? 0) > 0), ifAdjustedM: a.effectIfInsideM, source: sourceOf({ label: a.label, item: it }), location: { text: e.text, line: e.line, ...(e.quote && e.blockIndex !== undefined ? { source: { blockIndex: e.blockIndex, quote: e.quote, page: e.page ?? null } } : {}) }, order: 5 });
      } else if (a.kind === "none" && a.category !== "operating_leases") {
        const x = reportedEffectOf(it);
        out.push({ id: a.itemId, kind: "kept", category: a.category, label: a.label, note: "kept as reported", r: x, d: x, itemId: a.itemId, by: "analyst", short: shortLabel(a.category, a.label, false), source: sourceOf({ label: a.label, item: it }), order: 4 });
      }
    }
    for (const o of open) {
      const it = openRows.get(o.id);
      const adjusting = o.outcomes.find((x) => outcomeEffect(x.treatment, o.amountM) !== 0);
      if (o.location) {
        // Where it is reported is to decide: no figure moves until it is; the card shows the effect if it is inside.
        const pre = adjusting ? outcomeEffect(adjusting.treatment, o.amountM) : 0;
        out.push({ id: o.id, kind: "open", category: it?.category, label: o.label, note: `to decide · inside operating income → ${pre >= 0 ? "added back" : "removed"} · below → already excluded`, r: 0, d: 0, ifAdjustedM: pre, itemId: o.id, open: o, by: "open", short: shortLabel(it?.category ?? "other", o.label, pre > 0), source: it ? sourceOf({ label: o.label, item: it }) : undefined, location: { text: o.location.text, line: null }, order: 3 });
        continue;
      }
      const x = adjusting ? -outcomeEffect(adjusting.treatment, o.amountM) : it ? reportedEffectOf(it) : 0;
      out.push({
        category: it?.category,
        id: o.id,
        kind: "open",
        label: o.label,
        note: adjusting ? `to decide · → ${num(0)} if ${adjusting.treatment === "add back to operating income" ? "added back" : "removed"}` : "to decide",
        r: x,
        d: x,
        itemId: o.id,
        open: o,
        by: "open",
        short: shortLabel(it?.category ?? "other", o.label, x < 0),
        source: it ? sourceOf({ label: o.label, item: it }) : undefined,
        order: 3,
      });
    }
  }
  if (p.lease.capitalised && p.lease.pv) {
    out.push({ id: "lease", kind: "lease", label: "Lease interest hidden in rent", note: `${(p.lease.pv.rate * 100).toFixed(2)}% × ${num(p.lease.pv.pvM)}`, r: -p.lease.interestM, d: 0, by: "code", short: "Lease interest", order: 2 });
  } else if (p.lease.embedded && p.lease.interestM) {
    const e = p.lease.embedded;
    out.push({ id: "lease", kind: "lease", label: "Lease interest inside rent", note: `${(e.rate * 100).toFixed(2)}% × ${e.basis === "average" ? "avg " : ""}lease liability ${num(e.averageM)}`, r: -p.lease.interestM, d: 0, by: "code", short: "Lease interest", order: 2 });
  }
  // Names that tell the cards apart, from each item's own label ("Asset impairment", "Equipment impairment"), never a number.
  const names = distinctNames(out.map((l) => ({ short: l.short, category: l.category ?? (l.kind === "lease" ? "operating_leases" : "other"), label: l.label, raises: (l.ifAdjustedM ?? l.d - l.r) > 0, amountM: l.ifAdjustedM ?? (l.d - l.r || l.r) })));
  out.forEach((l, i) => (l.short = names[i]));
  return out.sort((a, b) => a.order - b.order);
}

export interface OpenItemSource {
  id: string;
  category: string;
  label: string;
  quote: string;
  sectionId: string | null;
  negative: boolean;
  amountM: number | null;
  blockIndex: number | null;
  page: string | null;
}

/** Chapter ①'s table. `openSources`: the open items' fields (category, quote…), from the review rows. */
export function earningsTable(p: PeriodResult, items: ItemAdjustments | null, open: OpenItem[], openSources: OpenItemSource[] = []): EarningsTable {
  const n = p.nopat;
  const tax = taxBreakdown(p);
  const oi = p.statements.operatingIncome.valueM;
  const adjOi = n.adjustedOperatingIncomeM;
  const leaves = leavesOf(p, items, open, new Map(openSources.map((s) => [s.id, s])));
  const naive = oi - tax.onReportedM;

  // Displayed (tenths). Leaves rounded; "before" derived so the Reported column equals reported operating income.
  const leafShow = leaves.map((l) => ({ r: T(l.r), d: T(l.d) }));
  const R = T(oi);
  const D = T(adjOi);
  const beforeR = R - leafShow.reduce((s, x) => s + x.r, 0);
  const beforeTrue = oi - leaves.reduce((s, l) => s + l.r, 0);
  const roundD = D - (beforeR + leafShow.reduce((s, x) => s + x.d, 0));
  const NR = T(naive);
  const ND = T(n.topDownM);
  const taxItem = p.reclassifiedTaxM !== 0 ? T(p.reclassifiedTaxM) : 0;
  const provisional = tax.provisionalM !== 0 ? T(tax.provisionalM) : 0;
  // The tax row shows its own rounded value (as on the tax card); a Rounding row before NOPAT carries any difference.
  const taxR = T(-tax.onReportedM);
  const taxD = T(-tax.onReportedM - tax.onAdjustmentsM);
  const round2R = NR - R - taxR;
  const round2D = ND - D - taxD - taxItem - provisional;

  const cell = (r: number | null, d: number | null): Cells => ({ r: r === null ? null : fromT(r), d: d === null ? null : fromT(d), a: r === null || d === null ? null : fromT(d - r) });
  const rows: TableRow[] = [
    { id: "before", kind: "before", label: "Operating income before these items", note: "reported operating income without the items below", trueR: beforeTrue, trueD: beforeTrue, show: { r: fromT(beforeR), a: null, d: fromT(beforeR) }, by: "code" },
    ...leaves.map((l, i): TableRow => ({
      id: l.id,
      kind: l.kind,
      label: l.label,
      note: l.note,
      trueR: l.r,
      trueD: l.d,
      show: l.kind === "kept" ? { ...cell(leafShow[i].r, leafShow[i].d), a: 0 } : l.kind === "excluded" ? { r: null, a: null, d: null } : cell(leafShow[i].r, leafShow[i].d),
      itemId: l.itemId,
      ...(l.ifAdjustedM !== undefined ? { ifAdjustedM: l.ifAdjustedM } : {}),
      ...(l.location ? { location: l.location } : {}),
      open: l.open,
      by: l.by,
      short: l.short,
      source: l.source,
    })),
  ];
  if (roundD !== 0) rows.push({ id: "rounding", kind: "rounding", label: "Rounding", note: "figures computed unrounded; display rounded to 0.1", trueR: 0, trueD: 0, show: { r: 0, a: fromT(roundD), d: fromT(roundD) } });
  rows.push({ id: "oi", kind: "subtotal", label: "Operating income (pre-tax)", trueR: oi, trueD: adjOi, show: cell(R, D), by: "code" });
  rows.push({ id: "tax", kind: "tax", label: `${tax.totalM < 0 ? "Tax benefit" : "Tax"} on operations (${pct(tax.rate)})`, note: tax.plain ? undefined : tax.reportedLabel, trueR: -tax.onReportedM, trueD: -tax.onReportedM - tax.onAdjustmentsM, show: cell(taxR, taxD), by: "code" });
  if (taxItem !== 0) rows.push({ id: "taxItem", kind: "taxItem", label: "One-off tax items taken out", note: "income tax items reclassified in step 3", trueR: 0, trueD: p.reclassifiedTaxM, show: cell(0, taxItem), by: "analyst" });
  if (provisional !== 0 && p.provisionalTax)
    rows.push({ id: "provisionalTax", kind: "provisionalTax", label: PROVISIONAL_TAX_LABEL(p.provisionalTax.rate), note: p.provisionalTax.accepted ? `accepted by the analyst · ${p.provisionalTax.calc}` : `to review · ${p.provisionalTax.calc}`, trueR: 0, trueD: tax.provisionalM, show: cell(0, provisional), by: p.provisionalTax.accepted ? "analyst" : "open" });
  if (round2R !== 0 || round2D !== 0) rows.push({ id: "rounding2", kind: "rounding", label: "Rounding", note: "figures computed unrounded; display rounded to 0.1", trueR: 0, trueD: 0, show: cell(round2R, round2D) });
  rows.push({ id: "nopat", kind: "nopat", label: "NOPAT", note: "reported column: operating income after tax at the same rate", trueR: naive, trueD: n.topDownM, show: cell(NR, ND), by: "code" });

  const appliedAdjShown = fromT(leaves.reduce((s, l, i) => (l.kind === "item" || l.kind === "lease" ? s + (leafShow[i].d - leafShow[i].r) : s), 0));
  return { rows, roundingNote: roundD !== 0 || round2R !== 0 || round2D !== 0 || Math.abs(fromT(beforeR) - beforeTrue) >= 0.05, appliedAdjShown };
}

// ── Chapter ① scene ──────────────────────────────────────────────────────────

export interface SceneCard {
  id: string;
  name: string;
  /** Signed pre-tax effect on operating income (open: the adjusting outcome's effect). */
  amountM: number;
  by: "analyst" | "code" | "open";
  /** Raises NOPAT. */
  raises: boolean;
  /** 1–6, by amount. */
  particles: number;
  open?: OpenItem;
  /** Rows folded into "Other (n items)". */
  members?: { id: string; name: string; amountM: number }[];
  itemId?: string;
}

/** An item added back or removed that the company reports below operating income: listed under the tax card, no arrow. */
export interface KeptOut {
  id: string;
  name: string;
  /** Its effect if it were inside operating income (the amount the analyst classified). */
  amountM: number;
  /** The line it is reported in ("Interest and other, net"). */
  line: string | null;
}

export interface EarningsScene {
  reportedM: number;
  cards: SceneCard[];
  keptOut: KeptOut[];
  tax: TaxBreakdown;
  nopatM: number;
  caption: string;
  /** The displayed cards and tax do not add up to the displayed NOPAT at 0.1 ("display rounded to 0.1"). */
  roundingNote: boolean;
}

export const MAX_CARDS = 7;

/** The cards of the scene: one per pre-tax step; beyond 7, the smallest are folded into "Other (n items)". */
export function sceneCards(table: EarningsTable): SceneCard[] {
  const steps = table.rows.filter((r) => r.kind === "item" || r.kind === "lease" || r.kind === "open");
  const amount = (r: TableRow) => (r.kind === "open" ? (r.ifAdjustedM ?? -r.trueR) : r.trueD - r.trueR);
  let cards: SceneCard[] = steps.map((r) => ({ id: r.id, name: r.short ?? r.label, amountM: amount(r), by: r.by ?? "code", raises: amount(r) > 0, particles: 1, open: r.open, itemId: r.itemId }));
  if (cards.length > MAX_CARDS) {
    const keepOpen = cards.filter((c) => c.open);
    const rest = cards.filter((c) => !c.open).sort((a, b) => Math.abs(b.amountM) - Math.abs(a.amountM));
    const room = Math.max(0, MAX_CARDS - 1 - keepOpen.length);
    const kept = rest.slice(0, room);
    const folded = rest.slice(room);
    const order = new Map(steps.map((s, i) => [s.id, i]));
    const otherM = folded.reduce((s, c) => s + c.amountM, 0);
    cards = [...[...kept, ...keepOpen].sort((a, b) => order.get(a.id)! - order.get(b.id)!), { id: "other", name: `Other (${folded.length} items)`, amountM: otherM, by: folded.every((c) => c.by === "code") ? "code" : "analyst", raises: otherM > 0, particles: 1, members: folded.map((c) => ({ id: c.id, name: c.name, amountM: c.amountM })) }];
  }
  const max = Math.max(1e-9, ...cards.map((c) => Math.abs(c.amountM)));
  return cards.map((c) => ({ ...c, particles: 1 + Math.round((5 * Math.abs(c.amountM)) / max) }));
}

const decisionName = (o: OpenItem, table: EarningsTable) => (table.rows.find((r) => r.id === o.id)?.short ?? o.label).toLowerCase().replace(/\s+/g, "-");

export const OPERATING_LOSS_CAPTION = "Operations made a loss, so the tax line is a benefit: NOPAT is the operating loss after the tax it would save.";

/** One or two plain sentences under the scene, chosen by rules from the figures. */
/** `range`: NOPAT over every combination of the open decisions (the headline's), when known: effects need not add up (a tax item changes the rate). */
export function earningsCaption(p: PeriodResult, table: EarningsTable, open: OpenItem[], range: [number, number] | null = null): string {
  const oi = p.statements.operatingIncome.valueM;
  const steps = table.rows.filter((r) => r.kind === "item" || r.kind === "lease");
  const trueN = p.adjustmentsM + p.lease.interestM;
  const shownN = table.appliedAdjShown;
  const t = p.nopat.taxRate;
  const parts: string[] = [];
  // Operations at a loss after the adjustments: the tax line is a benefit, said once in plain words.
  const operatingLoss = p.nopat.adjustedOperatingIncomeM < 0 && p.nopat.operatingTaxesM < 0;
  const loss = oi < 0 && !operatingLoss ? "Reported operating income is a loss. " : "";
  let body: string;
  if (!steps.length) body = open.length ? "no adjustment is applied yet" : "";
  // "Cancel out" only when rows of both signs offset each other (a single row, e.g. the lease interest, does not).
  else if (steps.some((r) => r.trueD - r.trueR > 0) && steps.some((r) => r.trueD - r.trueR < 0) && Math.abs(trueN) < 0.01 * Math.abs(oi)) body = `the adjustments nearly cancel out (${Math.abs(trueN) < 1 ? "less than 1 M$" : `net ${sgn(shownN)}`} before tax)`;
  else body = `the adjustments ${shownN >= 0 ? "add" : "remove"} ${sgn(shownN)} before tax (${sgn(trueN * (1 - t))} after tax)`;
  if (open.length === 1) {
    const o = open[0];
    const adjusting = o.outcomes.find((x) => outcomeEffect(x.treatment, o.amountM) !== 0);
    const intro = `Before the ${decisionName(o, table)} decision, ${body}.`;
    if (adjusting) {
      const pre = outcomeEffect(adjusting.treatment, o.amountM);
      parts.push(intro, `That one decision ${pre >= 0 ? "adds" : "removes"} ${sgn(pre)} before tax, ${sgn(adjusting.effectM)} after tax.`);
    } else {
      // A tax item moves no pre-tax line, but taking it out of tax changes NOPAT.
      const taxOut = o.outcomes.find((x) => x.treatment === "reclassify (e.g. tax, not operating)" && Math.abs(x.effectM) >= 0.05);
      parts.push(intro, taxOut ? `That decision changes the tax, not operating income: ${sgn(taxOut.effectM)} after tax.` : "That decision moves no line.");
    }
  } else if (open.length > 1) {
    const lo = Math.min(0, ...open.map((o) => Math.min(...o.outcomes.map((x) => x.effectM))));
    const effects = open.map((o) => Math.max(...o.outcomes.map((x) => Math.abs(x.effectM))));
    const together = range ? (Math.abs(range[1] - p.nopat.topDownM) >= Math.abs(range[0] - p.nopat.topDownM) ? range[1] : range[0]) - p.nopat.topDownM : effects.reduce((s, x) => s + x, 0) * (lo < 0 ? -1 : 1);
    parts.push(`Before the ${open.length} open decisions, ${body}.`, `Together they could move NOPAT by up to ${sgn(together)} after tax.`);
  } else if (!steps.length) {
    parts.push("No footnote adjustments: NOPAT is reported operating income after tax.");
  } else {
    parts.push(`${body.charAt(0).toUpperCase()}${body.slice(1)}.`);
  }
  if (p.reclassifiedTaxM !== 0) parts.push(`One-off tax items of ${big(Math.abs(p.reclassifiedTaxM))} are taken out of the tax, not out of operating income.`);
  if (operatingLoss) parts.push(OPERATING_LOSS_CAPTION);
  else if (p.nopat.operatingTaxesM < 0) parts.push("Operations carry a tax benefit this year.");
  return loss + parts.join(" ");
}

/** Reported + the applied cards − the tax, in displayed tenths, against the displayed NOPAT (open cards move nothing). */
export function sceneRoundingNote(reportedM: number, cards: SceneCard[], taxM: number, nopatM: number): boolean {
  const shown = T(reportedM) + cards.filter((c) => !c.open).reduce((s, c) => s + T(c.amountM), 0) - T(taxM);
  return shown !== T(nopatM);
}

export function earningsScene(p: PeriodResult, table: EarningsTable, open: OpenItem[], range: [number, number] | null = null): EarningsScene {
  const cards = sceneCards(table);
  const tax = taxBreakdown(p);
  const reportedM = p.statements.operatingIncome.valueM;
  const keptOut = table.rows.filter((r) => r.kind === "excluded").map((r) => ({ id: r.id, name: r.short ?? r.label, amountM: r.ifAdjustedM ?? 0, line: r.location?.line ?? null }));
  return { reportedM, cards, keptOut, tax, nopatM: p.nopat.topDownM, caption: earningsCaption(p, table, open, range), roundingNote: sceneRoundingNote(reportedM, cards, tax.totalM, p.nopat.topDownM) };
}

// ── Chapter ② table and scene ────────────────────────────────────────────────

export const NEGATIVE_EQUITY_NOTE = "Negative equity: the company has returned more cash to shareholders (buybacks, dividends) than it has kept from earnings.";

/** Why equity is negative, by what the company reports: buybacks or treasury stock, redeemable shares, or neither. */
export const NEGATIVE_EQUITY_NOTES: Record<"buybacks" | "temporaryEquity" | "liabilities", string> = {
  buybacks: NEGATIVE_EQUITY_NOTE,
  temporaryEquity: "Shares that investors can redeem are classified outside equity (temporary equity), so equity looks negative.",
  liabilities: "Liabilities exceed assets.",
};

export interface BalanceRow {
  id: string;
  /** Section heading the row is listed under. */
  group: string;
  label: string;
  note?: string;
  trueR: number;
  trueD: number;
  show: Cells;
  kind: "line" | "lease" | "rounding" | "total" | "unclassified";
  /** For the right column: the line and its section. */
  line?: MappedLine;
  section?: string;
}

export interface BalanceTable {
  rows: BalanceRow[];
  /** Financed by: net debt + equity = total capital (displayed, adds down). */
  financing: { id: string; label: string; note?: string; show: number; trueV: number; kind: "line" | "rounding" | "total" }[];
  ok: boolean;
  roundingNote: boolean;
}

const GROUP: Record<string, string> = { ca: "Current assets", cl: "Current liabilities", nca: "Non-current assets", ncl: "Non-current liabilities" };

/** "Reported | Reclassification | Economic" per balance-sheet line; totals: equity | net debt | NOA. */
export function balanceTable(p: PeriodResult): BalanceTable {
  const b = p.bs;
  const st = p.statements;
  const leaves: Omit<BalanceRow, "show">[] = [];
  let opCashLeft = b.operatingCashM;
  for (const s of st.sections) {
    const sign = s.key === "ca" || s.key === "nca" ? 1 : -1;
    for (const l of s.lines) {
      if (l.status === "carved") continue; // inside its container's filed value
      const filed = l.valueM + (l.carvedOut ?? []).reduce((x, c) => x + c.valueM, 0);
      const r = sign * filed;
      let d: number;
      let note: string | undefined;
      if (!l.side || l.status === "needs_mapping") {
        d = 0;
        note = "not classified yet";
      } else if (l.side === "financial") {
        const keep = s.key === "ca" ? Math.min(opCashLeft, Math.max(0, l.valueM)) : 0;
        opCashLeft -= keep;
        d = keep;
        note = keep > 0 ? `operating cash kept (${num(keep)}); the rest is financing` : sign > 0 ? "financing: spare cash or investments" : "financing: debt";
      } else {
        d = sign * l.valueM;
        if (l.carvedOut?.length) note = `${l.carvedOut.map((c) => `${num(c.valueM)} moved to debt`).join(", ")}`;
      }
      leaves.push({ id: `${s.key}:${l.key}`, group: GROUP[s.key], label: l.label, note, trueR: r, trueD: d, kind: !l.side || l.status === "needs_mapping" ? "unclassified" : "line", line: l, section: s.key });
    }
    if (s.residual) {
      const r = sign * s.residual.valueM;
      const d = s.residual.side === "operating" ? r : 0;
      leaves.push({ id: `${s.key}:residual`, group: GROUP[s.key], label: s.residual.label, note: s.residual.side ? `classified ${s.residual.side === "operating" ? "operating" : "financing"}` : "not classified yet", trueR: r, trueD: d, kind: s.residual.side ? "line" : "unclassified", line: s.residual, section: s.key });
    }
  }
  if (b.leaseAssetM) leaves.push({ id: "lease", group: "Capitalised leases", label: "Operating leases (capitalised)", note: `PV at ${((p.lease.pv?.rate ?? 0) * 100).toFixed(2)}%: an asset here, a debt below`, trueR: 0, trueD: b.leaseAssetM, kind: "lease" });

  const totalR = leaves.reduce((s, l) => s + l.trueR, 0);
  const leafShow = leaves.map((l) => ({ r: T(l.trueR), d: T(l.trueD) }));
  const R = T(totalR);
  const D = T(b.noaM);
  const rr = R - leafShow.reduce((s, x) => s + x.r, 0);
  const rd = D - leafShow.reduce((s, x) => s + x.d, 0);
  const cell = (r: number, d: number): Cells => ({ r: fromT(r), d: fromT(d), a: fromT(d - r) });
  const rows: BalanceRow[] = leaves.map((l, i) => ({ ...l, show: cell(leafShow[i].r, leafShow[i].d) }));
  if (rr !== 0 || rd !== 0) rows.push({ id: "rounding", group: "", label: "Rounding", note: "figures computed unrounded; display rounded to 0.1", trueR: 0, trueD: 0, show: cell(rr, rd), kind: "rounding" });
  rows.push({ id: "total", group: "", label: "Total", note: "reported: equity · reclassification: net debt · economic: NOA", trueR: totalR, trueD: b.noaM, show: cell(R, D), kind: "total" });

  const ND = T(b.netDebtM);
  const EQ = T(b.equityM);
  const TQ = T(b.temporaryEquityM);
  const TC = T(b.totalCapitalM);
  const fr = TC - ND - EQ - TQ;
  const financing: BalanceTable["financing"] = [
    { id: "netdebt", label: "Net debt", note: b.netDebtM < 0 ? "negative: more cash than debt" : "debt and leases minus spare cash", show: fromT(ND), trueV: b.netDebtM, kind: "line" },
    { id: "equity", label: "Shareholders' equity", note: b.equityM < 0 ? NEGATIVE_EQUITY_NOTES[st.equityReason] : "as filed", show: fromT(EQ), trueV: b.equityM, kind: "line" },
    ...(b.temporaryEquityM ? [{ id: "temporaryEquity", label: "Redeemable shares (temporary equity)", note: "outside equity: a financing claim", show: fromT(TQ), trueV: b.temporaryEquityM, kind: "line" as const }] : []),
    ...(fr !== 0 ? [{ id: "rounding", label: "Rounding", note: "display rounded to 0.1", show: fromT(fr), trueV: 0, kind: "rounding" as const }] : []),
    { id: "capital", label: "Total capital", show: fromT(TC), trueV: b.totalCapitalM, kind: "total" },
  ];
  return { rows, financing, ok: b.tieOut.ok, roundingNote: rr !== 0 || rd !== 0 || fr !== 0 };
}

export interface CapitalScene {
  totalAssetsM: number;
  operatingAssetsM: number;
  spareM: number;
  unclassifiedAssetsM: number;
  operatingLiabilitiesM: number;
  leaseM: number;
  noaM: number;
  netDebtM: number;
  netDebtWords: string;
  equityM: number;
  totalCapitalM: number;
  ok: boolean;
  /** NOA − total capital (M$). */
  gapM: number;
  /** Lines left out of both sides until classified ("Classify →"). */
  unclassified: { key: string; label: string; valueM: number }[];
  leaseSentence: string;
  negativeEquity: boolean;
  /** Why, in one sentence (buybacks, redeemable shares, or liabilities above assets). */
  negativeEquityNote: string;
  temporaryEquityM: number;
}

/** Chapter ②'s scene. `totalAssetsFiledM`: us-gaap:Assets as filed (null: current + non-current subtotals). */
export function capitalScene(p: PeriodResult, totalAssetsFiledM: number | null): CapitalScene {
  const b = p.bs;
  const sec = (k: string) => p.statements.sections.find((s) => s.key === k);
  const unclassifiedAssetsM = b.tieOut.unclassified.filter((l) => sec("ca")?.lines.includes(l) || sec("nca")?.lines.includes(l) || l.key === "caResidual" || l.key === "ncaResidual").reduce((s, l) => s + l.valueM, 0);
  return {
    totalAssetsM: totalAssetsFiledM ?? (sec("ca")?.totalM ?? 0) + (sec("nca")?.totalM ?? 0),
    operatingAssetsM: b.operatingCashM + b.operatingCurrentAssetsM + b.operatingLtAssetsM,
    spareM: b.financialCashM + b.ltInvestmentsM,
    unclassifiedAssetsM,
    operatingLiabilitiesM: b.operatingCurrentLiabilitiesM + b.operatingLtLiabilitiesM,
    leaseM: b.leaseAssetM,
    noaM: b.noaM,
    netDebtM: b.netDebtM,
    netDebtWords: b.netDebtM < 0 ? "more cash than debt" : "more debt than spare cash",
    equityM: b.equityM,
    totalCapitalM: b.totalCapitalM,
    ok: b.tieOut.ok,
    gapM: b.tieOut.differenceM,
    unclassified: b.tieOut.unclassified.map((l) => ({ key: l.key, label: l.label, valueM: l.valueM })),
    leaseSentence: LEASE_SENTENCE[p.lease.regime.regime],
    negativeEquity: b.equityM < 0,
    negativeEquityNote: NEGATIVE_EQUITY_NOTES[p.statements.equityReason],
    temporaryEquityM: b.temporaryEquityM,
  };
}

/** A sensitivity in words when it barely moves NOPAT (|Δ| < 0.5% of NOPAT). */
export function sensitivityWords(key: string, dNopatM: number, dNoaM: number, nopatM: number, company: string, fallback: string): string {
  const small = Math.abs(dNopatM) < 0.005 * Math.abs(nopatM);
  if (key === "tax" && small) return `Barely changes NOPAT (${sgn(dNopatM)}): only the adjustments use this rate; the tax ${company} paid stays as filed.`;
  if (key === "years" && Math.abs(dNoaM) < 0.005 * Math.abs(nopatM || 1) * 10) return `Barely changes NOA (${sgn(dNoaM)}).`;
  return fallback;
}
