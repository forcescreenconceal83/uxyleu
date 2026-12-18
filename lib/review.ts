// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
// One review per item: the analyst decides on what the AI extracted (step 2)
// and how it classified it (step 3) together. The journal keeps two separate
// entries per item (tools "2-extract" and "3-classify"), so extraction and
// classification are still measured separately; this module folds both into
// the item's review and builds the entries for each action. Pure, unit-tested.
//
// The model's self-reported confidence was 0.90–1.00 on every item of the
// validation runs (docs/prompt-log.md), so it cannot drive the queue alone:
// code-computed signals send an item to "To decide" too (docs/decisions.md).

import type { CheckedExplanation } from "./ai/explain";
import type { Treatment } from "./ai/prompts/classify";
import type { ProposedAdjustment } from "./ai/prompts/current";
import type { ExtractedItem, ItemFlag } from "./ai/verify";
import { classifyState, confirmEntry, reopenClassification, undoClassification, type ClassifyState } from "./classify/decisions";
import { RECURRENCE_REASON } from "./classify/recurrence";
import type { Classification } from "./classify/verify";
import { decideEntry, itemState, reopenEntry, undoEntry, type ItemState } from "./decisions";
import { DecisionError, type JournalEntry } from "./journal";

export type ReviewStatus = "classifying" | "to_decide" | "ai" | "accepted" | "rejected";

export const REVIEW_STATUS_LABEL: Record<ReviewStatus, string> = {
  classifying: "Not classified yet",
  to_decide: "To decide",
  ai: "Proposed by AI",
  accepted: "Accepted",
  rejected: "Rejected",
};

export type ReviewReason =
  | "disagreement"
  | "rule_override"
  | "quote_not_found"
  | "supporting_quote_not_found"
  | "extraction_check"
  | "treatment_conflict"
  | "ambiguous_category"
  | "explanation_check"
  | "extraction_low_confidence"
  | "classification_low_confidence"
  | "several_years";

export const REVIEW_REASON_TEXT: Record<ReviewReason, string> = {
  disagreement: "extraction and classification disagree",
  rule_override: "a code rule replaced the AI's classification",
  quote_not_found: "the extracted quote was not found in the filing",
  supporting_quote_not_found: "the classification's supporting quote was not found",
  extraction_check: "a code check on the amount or its effects failed",
  treatment_conflict: "the treatment does not fit the classification",
  ambiguous_category: "this kind of item is often ambiguous",
  explanation_check: "the explanation has unverified quotes or names",
  extraction_low_confidence: "the extraction's confidence is below the threshold",
  classification_low_confidence: "the classification's confidence is below the threshold",
  several_years: `non-recurring, but ${RECURRENCE_REASON}`,
};

/** Categories whose treatment is often a judgment call (inventory provisions and recoveries, litigation accruals, acquisition costs, other). */
export const AMBIGUOUS_CATEGORIES = new Set<string>(["inventory_writedown", "inventory_recovery", "litigation", "acquisition_costs", "other"]);

/** Extraction checks that put the item to review (an amount not read as printed, a unit or effect conflict). */
export const REVIEW_FLAGS = new Set<ItemFlag>(["amount_unparsable", "amount_not_in_quote", "unit_conflict", "effect_conflict"]);

const AS_TREATMENT: Record<ProposedAdjustment, Treatment> = {
  "add back to operating income": "add back to operating income",
  "remove from operating income": "remove from operating income",
  "capitalise as asset and debt": "capitalise as asset and debt (pre-ASC 842)",
  "reclassify out of income tax": "reclassify (e.g. tax, not operating)",
  "already on balance sheet – no adjustment": "already on balance sheet – no adjustment",
  "no adjustment": "no adjustment",
};

/** The extraction's proposed adjustment and the classification's treatment, when they differ. */
export function disagreement(item: Pick<ExtractedItem, "proposedAdjustment">, c: Classification | null): { extraction: string; classification: Treatment } | null {
  if (!c || !item.proposedAdjustment) return null;
  return AS_TREATMENT[item.proposedAdjustment] === c.treatment ? null : { extraction: item.proposedAdjustment, classification: c.treatment };
}

/** Why the item needs the analyst's attention, in order of importance; none: "Proposed by AI". */
export function reviewReasons(item: ExtractedItem, c: Classification | null, threshold: number, explanation?: Pick<CheckedExplanation, "status"> | null): ReviewReason[] {
  const out: ReviewReason[] = [];
  if (disagreement(item, c)) out.push("disagreement");
  if (c?.rule?.overrode) out.push("rule_override");
  if (item.blockIndex === null) out.push("quote_not_found");
  if (c && !c.quoteVerified) out.push("supporting_quote_not_found");
  if (item.flags.some((f) => REVIEW_FLAGS.has(f))) out.push("extraction_check");
  if (c?.flags.includes("treatment_conflict")) out.push("treatment_conflict");
  if (AMBIGUOUS_CATEGORIES.has(item.category)) out.push("ambiguous_category");
  if (explanation?.status === "partly unverified") out.push("explanation_check");
  if (item.confidence < threshold) out.push("extraction_low_confidence");
  if (c && c.confidence < threshold) out.push("classification_low_confidence");
  // Recurrence rule: its confidence counts as below any threshold (lib/classify/recurrence.ts).
  else if (c?.recurrence) out.push("several_years");
  return out;
}

export interface ReviewState {
  status: ReviewStatus;
  extract: ItemState;
  classify: ClassifyState;
  reasons: ReviewReason[];
  disagreement: ReturnType<typeof disagreement>;
  /** The item can be classified (its quote was located in the filing). */
  classifiable: boolean;
  /** Both parts decided (or the item rejected): nothing left for the analyst. */
  decided: boolean;
  /** Accepted through "Confirm all". */
  bulk: boolean;
}

/** Fold both parts of the journal into the item's review. `item` is the AI proposal as stored. */
export function reviewState(item: ExtractedItem, c: Classification | null, journal: JournalEntry[], threshold: number, explanation?: Pick<CheckedExplanation, "status"> | null): ReviewState {
  const extract = itemState(item, journal);
  const classify = classifyState(item.id, c, journal, threshold);
  const reasons = reviewReasons(item, c, threshold, explanation);
  const classifiable = item.blockIndex !== null;
  const rejected = extract.status === "rejected";
  // An item whose quote is not in the filing cannot be classified: deciding the extraction decides it.
  const classDone = classify.decided || !classifiable;
  const decided = rejected || (extract.decided && classDone);
  const status: ReviewStatus = rejected ? "rejected" : decided ? "accepted" : classifiable && !c ? "classifying" : reasons.length ? "to_decide" : "ai";
  return { status, extract, classify, reasons, disagreement: disagreement(item, c), classifiable, decided, bulk: decided && !rejected && (classify.bulk || extract.history.some((h) => !h.undone && h.entry.bulk && h.to === "validated")) };
}

const mark = (bulk: boolean | undefined) => (e: JournalEntry): JournalEntry => (bulk ? { ...e, bulk: true } : e);

/**
 * "Accept both": the extraction (if still open) and the classification (if
 * still open), one journal entry each. A quote not found needs a note.
 */
export function acceptBothEntries(item: ExtractedItem, c: Classification | null, journal: JournalEntry[], input: { reason?: string; now?: Date; bulk?: boolean } = {}): JournalEntry[] {
  const now = input.now ?? new Date();
  const extract = itemState(item, journal);
  if (extract.status === "rejected") throw new DecisionError("This item is rejected: use “Change decision” first.");
  if (item.blockIndex !== null && !c) throw new DecisionError("The classification is not ready yet.");
  const out: JournalEntry[] = [];
  if (!extract.decided) out.push(decideEntry(item, journal, "accept", { reason: input.reason, now }));
  if (c && !classifyState(item.id, c, journal).decided) out.push(confirmEntry({ ...item, status: "validated" }, c, journal, { reason: input.reason, now }));
  if (!out.length) throw new DecisionError("This item is already accepted: use “Change decision” first.");
  return out.map(mark(input.bulk));
}

/** "Reject item": rejects the extraction; its classification no longer counts. */
export function rejectItemEntries(item: ExtractedItem, journal: JournalEntry[], input: { reason?: string; now?: Date } = {}): JournalEntry[] {
  return [decideEntry(item, journal, "reject", { reason: input.reason, now: input.now })];
}

/** "Change decision": reopens every decided part of the item, with one reason. */
export function reopenItemEntries(item: ExtractedItem, c: Classification | null, journal: JournalEntry[], reason: string, now = new Date()): JournalEntry[] {
  const out: JournalEntry[] = [];
  if (!reason.trim()) throw new DecisionError("Say briefly why you change this decision.");
  if (itemState(item, journal).decided) out.push(reopenEntry(item, journal, reason, now));
  if (c && classifyState(item.id, c, journal).decided) out.push(reopenClassification(item, c, journal, reason, now));
  if (!out.length) throw new DecisionError("Nothing is decided on this item yet.");
  return out;
}

/** Undo the entries of the item's last action (one or both parts), within 10 s; empty when too late. */
export function undoItemEntries(item: ExtractedItem, c: Classification | null, journal: JournalEntry[], actionIds: string[], now = new Date()): JournalEntry[] {
  const out: JournalEntry[] = [];
  const ext = itemState(item, journal).lastChange;
  if (ext && actionIds.includes(ext.id)) {
    const e = undoEntry(item, journal, now);
    if (e) out.push(e);
  }
  const cls = classifyState(item.id, c, journal).lastChange;
  if (cls && actionIds.includes(cls.id)) {
    const e = undoClassification(item, c, journal, now);
    if (e) out.push(e);
  }
  return out;
}

/**
 * "Confirm all N" for the "Proposed by AI" group: only after the analyst
 * ticked "I reviewed these N items"; both parts of each item, every entry
 * marked bulk so the Evaluate page can count them apart.
 */
export function bulkAcceptEntries(
  rows: { item: ExtractedItem; c: Classification | null; state: ReviewState }[],
  journal: JournalEntry[],
  input: { reviewed: boolean; now?: Date },
): JournalEntry[] {
  const group = rows.filter((r) => r.state.status === "ai");
  if (!group.length) throw new DecisionError("No item is waiting in “Proposed by AI”.");
  if (!input.reviewed) throw new DecisionError(`Tick “I reviewed these ${group.length} items” first.`);
  const reason = `Bulk confirmation: ${group.length} item${group.length === 1 ? "" : "s"} reviewed together`;
  return group.flatMap((r) => acceptBothEntries(r.item, r.c, journal, { now: input.now, bulk: true }).map((e) => ({ ...e, reason: e.reason ?? reason })));
}

/** Step 4 opens when every item is decided and at least one is accepted. */
export const stepFourUnlocked = (states: ReviewState[]) => states.length > 0 && states.every((s) => s.decided) && states.some((s) => s.status === "accepted");
