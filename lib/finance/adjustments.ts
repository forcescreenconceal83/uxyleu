// free signals: https://194-242-56-10.sslip.io/m/gh
// The items settled in steps 2–3, as adjustments to operating income (CLAUDE.md
// §5, docs/decisions.md). Only accepted items count, at their folded amount;
// the direction comes from the treatment (treatmentEffects), never from the
// model. A reclassified income tax item changes the tax, not operating income.
// An item added back or removed is adjusted only if the company reports it
// inside operating income (lib/finance/itemLocation.ts): below it, it is
// already excluded; when the filing does not say, it is to decide.
// Rejected, open and unclassified items are listed as "Not applied (open)".
// Pure, unit-tested.

import type { Treatment } from "../ai/prompts/classify";
import type { ExtractedItem } from "../ai/verify";
import { isTaxItem, type ClassValue } from "../classify/rules";
import { treatmentEffects, type Classification } from "../classify/verify";
import type { CheckedExplanation } from "../ai/explain";
import { thresholdOf } from "../classify/decisions";
import { currentItem } from "../decisions";
import type { JournalEntry } from "../journal";
import { reviewState, type ReviewState } from "../review";
import type { ItemLocation, LocationEvidence } from "./itemLocation";

/** One item as the desk holds it after step 3 (a ReviewRow without UI state). */
export interface SettledRow {
  /** The AI proposal as stored. */
  proposal: ExtractedItem;
  /** The item as it stands (status and amount folded from the journal). */
  item: ExtractedItem;
  c: Classification | null;
  state: ReviewState;
}

/** "excluded": added back or removed, but reported below operating income: already out of NOPAT. */
export type AdjustmentKind = "operating" | "tax" | "lease" | "excluded" | "none";

/** The treatment shown for an item reported below operating income. */
export const EXCLUDED_TREATMENT = "already excluded (below operating income)";

export interface Adjustment {
  itemId: string;
  label: string;
  category: string;
  amountM: number;
  treatment: Treatment;
  kind: AdjustmentKind;
  /** Pre-tax effect on operating income (operating), or on income tax taken out (tax); 0 otherwise. */
  signedM: number;
  /** Who settled the classification. */
  decidedBy: "analyst (changed the AI's classification)" | "AI, confirmed by the analyst" | "AI, confirmed in bulk";
  /** Inventory items: the effect if they were adjusted, shown beside the analyst's choice. */
  effectIfAdjustedM?: number;
  /** The amount was edited by the analyst in step 2. */
  amountEdited: boolean;
  /** Where the company reports it (items added back or removed). */
  location?: { where: "inside" | "below"; evidence: LocationEvidence };
  /** Excluded: the effect it would have if it were inside operating income. */
  effectIfInsideM?: number;
  row: SettledRow;
}

export type NotAppliedReason = "rejected" | "to decide" | "not classified yet" | "direction unclear" | "no amount" | "location unclear";

export interface NotApplied {
  itemId: string;
  label: string;
  amountM: number | null;
  reason: NotAppliedReason;
  /** Its effect if it were applied as proposed (AI classification, else the extraction's adjustment). */
  effectIfAppliedM?: number;
  /** "location unclear": why. */
  locationText?: string;
}

export interface ItemAdjustments {
  applied: Adjustment[];
  notApplied: NotApplied[];
  /** Σ operating adjustments (pre-tax). */
  operatingM: number;
  /** Σ tax items taken out of income tax (R). */
  reclassifiedTaxM: number;
  /** An accepted operating-lease item is capitalised (pre-ASC 842). */
  capitalise: Adjustment | null;
}

const INVENTORY_EFFECT: Record<string, 1 | -1> = { inventory_writedown: 1, inventory_recovery: -1 };

/** Pre-tax effect of an open item if applied as proposed; inventory items as an adjustment of gross margin. */
function proposedEffect(r: SettledRow): number | undefined {
  if (r.item.amountM === null) return undefined;
  const a = Math.abs(r.item.amountM);
  if (r.item.category in INVENTORY_EFFECT) return INVENTORY_EFFECT[r.item.category] * a;
  const t = r.c?.treatment ?? r.proposal.proposedAdjustment;
  return t === "add back to operating income" ? a : t === "remove from operating income" ? -a : undefined;
}

/** Where an item is reported: from the filing, or the analyst's choice; null when not looked up (no structure, no text). */
export type Locate = (r: SettledRow) => ItemLocation | null;

export function itemAdjustments(rows: SettledRow[], locate: Locate = () => null): ItemAdjustments {
  const applied: Adjustment[] = [];
  const notApplied: NotApplied[] = [];
  for (const r of rows) {
    const effect = proposedEffect(r);
    const base = { itemId: r.proposal.id, label: r.item.label, amountM: r.item.amountM, ...(effect ? { effectIfAppliedM: effect } : {}) };
    if (r.state.status === "rejected") {
      notApplied.push({ ...base, reason: "rejected" });
      continue;
    }
    if (r.state.status !== "accepted") {
      notApplied.push({ ...base, reason: r.state.status === "classifying" ? "not classified yet" : "to decide" });
      continue;
    }
    const value: ClassValue | null = r.state.classify.value;
    if (!value) {
      notApplied.push({ ...base, reason: "not classified yet" });
      continue;
    }
    if (r.item.amountM === null) {
      notApplied.push({ ...base, reason: "no amount" });
      continue;
    }
    const a = Math.abs(r.item.amountM);
    const t = value.treatment;
    let kind: AdjustmentKind = "none";
    let signedM = 0;
    let location: Adjustment["location"];
    let effectIfInsideM: number | undefined;
    if (t === "add back to operating income" || t === "remove from operating income") {
      const effect = t === "add back to operating income" ? a : -a;
      const loc = locate(r);
      if (loc?.where === "unclear") {
        notApplied.push({ ...base, effectIfAppliedM: effect, reason: "location unclear", locationText: loc.text });
        continue;
      }
      if (loc) location = loc;
      if (loc?.where === "below") {
        kind = "excluded";
        effectIfInsideM = effect;
      } else {
        kind = "operating";
        signedM = effect;
      }
    } else if (t === "capitalise as asset and debt (pre-ASC 842)") {
      kind = "lease";
    } else if (t === "reclassify (e.g. tax, not operating)") {
      const dir = treatmentEffects(t, r.item).nopat;
      if (dir === "unclear") {
        notApplied.push({ ...base, reason: "direction unclear" });
        continue;
      }
      const tax = r.c?.rule?.id === "tax-item" || isTaxItem({ category: r.item.category, label: r.item.label, quote: r.item.quote, sectionTitle: r.item.sectionTitle });
      kind = tax ? "tax" : "operating";
      signedM = dir === "increase" ? a : -a;
    }
    const bulk = r.state.bulk;
    applied.push({
      itemId: r.proposal.id,
      label: r.item.label,
      category: r.item.category,
      amountM: a,
      treatment: t,
      kind,
      signedM,
      decidedBy: r.state.classify.changed ? "analyst (changed the AI's classification)" : bulk ? "AI, confirmed in bulk" : "AI, confirmed by the analyst",
      ...(r.item.category in INVENTORY_EFFECT ? { effectIfAdjustedM: INVENTORY_EFFECT[r.item.category] * a } : {}),
      amountEdited: r.item.amountM !== r.proposal.amountM,
      ...(location ? { location } : {}),
      ...(effectIfInsideM !== undefined ? { effectIfInsideM } : {}),
      row: r,
    });
  }
  return {
    applied,
    notApplied,
    operatingM: applied.filter((x) => x.kind === "operating").reduce((s, x) => s + x.signedM, 0),
    reclassifiedTaxM: applied.filter((x) => x.kind === "tax").reduce((s, x) => s + x.signedM, 0),
    capitalise: applied.find((x) => x.kind === "lease" && x.category === "operating_leases") ?? null,
  };
}

/** A stored run (items, classifications, journal) as settled rows, folded the way the desk folds them. */
export function settledRowsFrom(run: { items: ExtractedItem[]; classifications?: Record<string, Classification>; journal: JournalEntry[]; explanations?: Record<string, Pick<CheckedExplanation, "status">> }): SettledRow[] {
  const threshold = thresholdOf(run.journal);
  return run.items.map((proposal) => {
    const c = run.classifications?.[proposal.id] ?? null;
    return { proposal, item: currentItem(proposal, run.journal), c, state: reviewState(proposal, c, run.journal, threshold, run.explanations?.[proposal.id]) };
  });
}
