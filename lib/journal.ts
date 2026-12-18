// Validation journal (CLAUDE.md rule 5): every human decision on an AI
// proposal, with the proposal as it stood. Pure: the desk stores it per run.

import type { ExtractedItem } from "./ai/verify";
import type { MappingChoice } from "./finance/mapping";

export type Decision = "accept" | "modify" | "reject" | "regenerate";
/**
 * Explain requests are logged too (they change no figure). Reversals never
 * edit an entry: "reopen" (change decision), "undo" (within 10 s), "reset"
 * (all items, itemId "*") and "carry_over" (decision kept across a re-run)
 * are new entries, folded in order by lib/decisions.ts.
 */
export type JournalAction = Decision | "explain" | "explain_regenerate" | "reopen" | "undo" | "reset" | "carry_over" | "set_threshold" | "set_assumption" | "map_line" | "map_line_bulk" | "revert" | "reset_step" | "confirm_step" | "confirm_check" | "send_back" | "sign_off" | "add_peer" | "remove_peer" | "replace_peer";

/** Which desk step wrote the entry; each step folds only its own entries. */
export type JournalTool = "2-extract" | "3-classify" | "4-reformulate" | "5-roic" | "6-peers" | "7-checks" | "8-report";

/** One classification as journaled by step 3 (see lib/classify). */
export interface ClassificationValue {
  operating: "operating" | "non-operating";
  recurring: "recurring" | "non-recurring";
  treatment: string;
}

export interface JournalEntry {
  id: string;
  at: string;
  tool: JournalTool;
  itemId: string;
  itemLabel: string;
  /** The AI proposal as it stood; null for a "reset" of all items. */
  aiProposal: {
    amountAsPrinted: string;
    unit: string;
    amountM: number | null;
    quote: string;
    page: string | null;
    sectionId: string | null;
    status: ExtractedItem["status"];
    confidence: number;
    flags: string[];
  } | null;
  decision: JournalAction;
  /** The item's status just before this entry (set by lib/decisions.ts). */
  previousStatus?: ExtractedItem["status"];
  /** For "undo": the id of the entry it reverses. */
  undoes?: string;
  /** For "carry_over": the previous run's item and the decision it had. */
  carried?: { fromItemId: string; status: ExtractedItem["status"]; amountM: number | null; fromPromptVersion: string };
  reason: string | null;
  newAmountM: number | null;
  provider: string;
  model: string;
  promptVersion: string;
  chunkTokens: number;
  /**
   * Step 3: the classification proposed (after code rules, with the model's
   * own answer) and the analyst's classification for "modify".
   */
  classification?: {
    proposed: ClassificationValue & { confidence: number; rule: string | null; ai: ClassificationValue };
    decided?: ClassificationValue;
  };
  /** Part of a "Confirm all" (the analyst ticked "I reviewed these N items"), not decided one by one. */
  bulk?: boolean;
  threshold?: number;
  /** Step 4: an assumption changed (tax rate, operating cash, lease rate…). */
  assumption?: { key: string; from: unknown; to: unknown };
  /** Step 4: the analyst settled a line that needed mapping. */
  mapping?: MappingChoice;
  /** Step 4 "Confirm all AI proposals": every line confirmed by one entry (with `bulk`). */
  mappings?: MappingChoice[];
  /** Step 4: the map_line confirms a code proposal as it stood ("ai" or "rule"), rather than changing it. */
  confirms?: "ai" | "rule";
  /** Step 4 "Revert to AI proposal / default": the target goes back to what code proposed ("assumption:leaseRate", "mapping:side:current:cl:printed19"). */
  revert?: { target: string };
  /** Step 7: the check decided ("checked, acceptable" or sent back to a step), as it stood when decided. */
  check?: { id: string; status: "pass" | "warn" | "fail"; fingerprint: string; sendTo?: string };
  /** Step 8: the analyst signed the report off (name, optional comment, the rating as it stood). */
  signOff?: { name: string; comment: string | null; rating: string };
  /** Step 6: the peer added, excluded or brought in (with the one it replaces). */
  peer?: { cik: number; name: string; ticker: string | null; sic: string | null; accession: string; doc: string; reportDate: string; replaces?: { cik: number; name: string } };
  /** Step 4 confirmed: the figures as they stood. */
  snapshot?: Record<string, number>;
  /** For explain / explain_regenerate: what the analyst received. */
  explanation?: {
    promptVersion: string;
    status: "verified" | "partly unverified";
    verificationRate: number;
    unsupported: string[];
    cached: boolean;
    provider: string;
    model: string;
  };
}

export class DecisionError extends Error {}

export interface DecisionInput {
  reason?: string;
  newAmountM?: number;
  now?: Date;
}

/**
 * Apply a decision: returns the journal entry and the item as it stands after
 * the decision. Regenerate only logs; the caller swaps in the new proposal.
 */
export function decide(item: ExtractedItem, decision: Decision, input: DecisionInput = {}): { entry: JournalEntry; item: ExtractedItem } {
  const reason = input.reason?.trim() || null;
  if (decision === "modify") {
    if (!reason) throw new DecisionError("Editing an amount needs a reason.");
    if (input.newAmountM === undefined || !Number.isFinite(input.newAmountM)) throw new DecisionError("Enter the corrected amount in M$.");
  }
  if (decision === "accept" && item.status === "unverified" && !reason) {
    throw new DecisionError("This item's quote was not found in the filing: accepting it needs a note.");
  }

  const at = (input.now ?? new Date()).toISOString();
  const entry: JournalEntry = {
    ...baseEntry(item, decision, at),
    reason,
    newAmountM: decision === "modify" ? input.newAmountM! : null,
  };

  const next: ExtractedItem =
    decision === "accept"
      ? { ...item, status: "validated" }
      : decision === "modify"
        ? { ...item, status: "validated", amountM: input.newAmountM! }
        : decision === "reject"
          ? { ...item, status: "rejected" }
          : item;
  return { entry, item: next };
}

function baseEntry(item: ExtractedItem, decision: JournalAction, at: string): Omit<JournalEntry, "reason" | "newAmountM"> {
  return {
    id: `${at}:${item.id}:${decision}`,
    at,
    tool: "2-extract",
    itemId: item.id,
    itemLabel: item.label,
    aiProposal: {
      amountAsPrinted: item.amountAsPrinted,
      unit: item.unit,
      amountM: item.amountM,
      quote: item.quote,
      page: item.page,
      sectionId: item.sectionId,
      status: item.status,
      confidence: item.confidence,
      flags: item.flags,
    },
    decision,
    provider: item.provider,
    model: item.model,
    promptVersion: item.promptVersion,
    chunkTokens: item.chunkTokens,
  };
}

/** Journal entry for an Explain request or its regeneration (the item is unchanged). */
export function logExplain(
  item: ExtractedItem,
  regenerated: boolean,
  explanation: { promptVersion: string; status: "verified" | "partly unverified"; verificationRate: number; unsupported: string[]; provider: string; model: string },
  cached: boolean,
  now = new Date(),
): JournalEntry {
  const at = now.toISOString();
  return {
    ...baseEntry(item, regenerated ? "explain_regenerate" : "explain", at),
    reason: null,
    newAmountM: null,
    explanation: {
      promptVersion: explanation.promptVersion,
      status: explanation.status,
      verificationRate: explanation.verificationRate,
      unsupported: explanation.unsupported,
      cached,
      provider: explanation.provider,
      model: explanation.model,
    },
  };
}

export function exportJournal(run: { company: string; accession: string; fiscalYear: string }, entries: JournalEntry[], now = new Date()) {
  return {
    schema: "footnote.journal.v1",
    exportedAt: now.toISOString(),
    run,
    entries,
  };
}
