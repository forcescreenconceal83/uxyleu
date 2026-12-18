// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
// Reversible decisions over an append-only journal (CLAUDE.md rule 5).
// Items keep the AI proposal unchanged; an item's current status and amount
// are folded from the journal, so every reversal (change decision, undo,
// reset, carry-over across a re-run) is a new entry and nothing is ever
// edited or removed. Pure, unit-tested.

import type { ExtractedItem } from "./ai/verify";
import { normalize } from "./ai/verify";
import { DecisionError, decide, type JournalEntry } from "./journal";
import type { Status } from "./status";

/** Undo is offered for this long after a decision. */
export const UNDO_WINDOW_MS = 10_000;

const DECISIONS = new Set(["accept", "modify", "reject"]);
const CHANGES = new Set(["accept", "modify", "reject", "reopen", "reset", "carry_over"]);

export interface HistoryRow {
  entry: JournalEntry;
  from: Status;
  to: Status;
  amountM: number | null;
  /** Reversed by a later undo. */
  undone: boolean;
}

export interface ItemState {
  status: Status;
  amountM: number | null;
  /** Accepted, edited or rejected (and not reopened since). */
  decided: boolean;
  /** Every journal entry that concerns this item, with the status it led to. */
  history: HistoryRow[];
  /** The latest decision that an undo could still reverse. */
  lastChange: JournalEntry | null;
}

/** The AI's own status: unverified when code could not find the quote. */
export const aiStatus = (item: Pick<ExtractedItem, "blockIndex">): Status => (item.blockIndex === null ? "unverified" : "ai");

/** Step 2's own entries (older runs have only these); step 3 folds its entries in lib/classify/decisions.ts. */
export const isExtractEntry = (e: JournalEntry) => (e.tool ?? "2-extract") === "2-extract";
const concerns = (item: Pick<ExtractedItem, "id">, e: JournalEntry) => isExtractEntry(e) && (e.itemId === item.id || e.itemId === "*");

/**
 * The AI's amount: from the first journal entry's snapshot when there is one
 * (older runs stored edited amounts on the item itself), else the item's.
 */
function aiAmount(item: ExtractedItem, journal: JournalEntry[]): number | null {
  const first = journal.find((e) => isExtractEntry(e) && e.itemId === item.id && e.aiProposal);
  return first?.aiProposal ? first.aiProposal.amountM : item.amountM;
}

/** Fold the journal into the item's current state. */
export function itemState(item: ExtractedItem, journal: JournalEntry[]): ItemState {
  const mine = journal.filter((e) => concerns(item, e));
  const undone = new Set(mine.filter((e) => e.decision === "undo" && e.undoes).map((e) => e.undoes!));
  const base = { status: aiStatus(item), amountM: aiAmount(item, journal) };
  let status = base.status;
  let amountM = base.amountM;
  let lastChange: JournalEntry | null = null;
  const history: HistoryRow[] = [];

  for (const e of mine) {
    const from = status;
    if (!undone.has(e.id)) {
      switch (e.decision) {
        case "accept":
          status = "validated";
          break;
        case "modify":
          status = "validated";
          amountM = e.newAmountM;
          break;
        case "reject":
          status = "rejected";
          break;
        case "reopen":
        case "reset":
          status = base.status;
          amountM = base.amountM;
          break;
        case "carry_over":
          if (e.carried) {
            status = e.carried.status;
            amountM = e.carried.amountM;
          }
          break;
        default:
          break; // regenerate, explain, undo: no change of their own
      }
      if (CHANGES.has(e.decision)) lastChange = e;
    }
    history.push({ entry: e, from, to: status, amountM, undone: undone.has(e.id) });
  }
  // An undone change is no longer the last one: the one before it is.
  if (lastChange && undone.has(lastChange.id)) lastChange = null;
  return { status, amountM, decided: status === "validated" || status === "rejected", history, lastChange };
}

/** A copy of the item showing its current state (the AI proposal stays in the journal). */
export function currentItem(item: ExtractedItem, journal: JournalEntry[]): ExtractedItem {
  const s = itemState(item, journal);
  return { ...item, status: s.status, amountM: s.amountM };
}

/** Accept / edit / reject an item that is to decide. */
export function decideEntry(
  item: ExtractedItem,
  journal: JournalEntry[],
  decision: "accept" | "modify" | "reject",
  input: { reason?: string; newAmountM?: number; now?: Date },
): JournalEntry {
  const state = itemState(item, journal);
  if (state.decided) throw new DecisionError("This item is already decided: use “Change decision” first.");
  const { entry } = decide(currentItem(item, journal), decision, input);
  return { ...entry, previousStatus: state.status };
}

/** Reopen a decided item as "to decide"; reversing a decision needs a reason. */
export function reopenEntry(item: ExtractedItem, journal: JournalEntry[], reason: string, now = new Date()): JournalEntry {
  const state = itemState(item, journal);
  if (!state.decided) throw new DecisionError("This item is not decided yet.");
  const r = reason.trim();
  if (!r) throw new DecisionError("Say briefly why you change this decision.");
  const { entry } = decide(currentItem(item, journal), "regenerate", { now });
  return { ...entry, id: `${now.toISOString()}:${item.id}:reopen`, decision: "reopen", reason: r, previousStatus: state.status };
}

/** Undo the item's latest decision within UNDO_WINDOW_MS; null when it can no longer be undone. */
export function undoEntry(item: ExtractedItem, journal: JournalEntry[], now = new Date()): JournalEntry | null {
  const state = itemState(item, journal);
  const last = state.lastChange;
  if (!last || last.itemId !== item.id || !(DECISIONS.has(last.decision) || last.decision === "reopen")) return null;
  if (now.getTime() - Date.parse(last.at) > UNDO_WINDOW_MS) return null;
  const { entry } = decide(currentItem(item, journal), "regenerate", { now });
  return { ...entry, id: `${now.toISOString()}:${item.id}:undo`, decision: "undo", undoes: last.id, reason: `Undo ${last.decision}`, previousStatus: state.status };
}

/** One entry that sets every item of the filing back to its AI proposal. */
export function resetEntry(run: { promptVersion: string; chunkTokens: number }, now = new Date()): JournalEntry {
  const at = now.toISOString();
  return {
    id: `${at}:*:reset`,
    at,
    tool: "2-extract",
    itemId: "*",
    itemLabel: "All items",
    aiProposal: null,
    decision: "reset",
    reason: "Reset all decisions",
    newAmountM: null,
    provider: "",
    model: "",
    promptVersion: run.promptVersion,
    chunkTokens: run.chunkTokens,
  };
}

/** Same item across runs: same quote (normalised) and amount within 0.05 M$. */
export function sameProposal(a: ExtractedItem, b: ExtractedItem): boolean {
  if (normalize(a.quote) !== normalize(b.quote)) return false;
  if (a.amountM === null || b.amountM === null) return a.amountM === b.amountM;
  return Math.abs(a.amountM - b.amountM) <= 0.05;
}

export interface CarryOver {
  /** Journal entries carrying a previous decision to a new item. */
  entries: JournalEntry[];
  /** Ids of new items with no match in the previous run. */
  newSinceLastRun: string[];
  /** Previous items that the new run no longer proposes. */
  dropped: ExtractedItem[];
}

/**
 * A re-run keeps the analyst's work: each new item that matches a previous
 * one inherits its current decision (a "carry_over" entry); the rest are
 * marked new. Undecided matches carry nothing.
 */
export function carryOver(previous: ExtractedItem[], journal: JournalEntry[], next: ExtractedItem[], now = new Date()): CarryOver {
  const entries: JournalEntry[] = [];
  const newSinceLastRun: string[] = [];
  const used = new Set<string>();
  for (const item of next) {
    const match = previous.find((p) => !used.has(p.id) && sameProposal(p, item));
    if (!match) {
      newSinceLastRun.push(item.id);
      continue;
    }
    used.add(match.id);
    // Same id: the journal already folds onto it, nothing to carry.
    if (match.id === item.id) continue;
    const prior = itemState(match, journal);
    if (!prior.decided) continue;
    const { entry } = decide(item, "regenerate", { now });
    entries.push({
      ...entry,
      id: `${now.toISOString()}:${item.id}:carry_over`,
      decision: "carry_over",
      reason: `Decision kept from the previous run (${match.promptVersion})`,
      previousStatus: aiStatus(item),
      carried: { fromItemId: match.id, status: prior.status, amountM: prior.amountM, fromPromptVersion: match.promptVersion },
    });
  }
  return { entries, newSinceLastRun, dropped: previous.filter((p) => !used.has(p.id)) };
}
