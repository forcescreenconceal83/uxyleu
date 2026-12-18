// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
// Step 3 decisions over the same append-only journal as step 2 (CLAUDE.md
// rule 5), tool "3-classify". The classification keeps the AI proposal; an
// item's queue, status and classification are folded from the journal, and
// every reversal (change decision, undo, reset, threshold change) is a new
// entry. Nothing is final until the analyst confirms. Pure, unit-tested.

import { CLASSIFY_PROMPT_VERSION } from "../ai/prompts/classify";
import type { ExplainClassification } from "../ai/prompts/explain";
import type { ExtractedItem } from "../ai/verify";
import { UNDO_WINDOW_MS } from "../decisions";
import { DecisionError, type ClassificationValue, type JournalAction, type JournalEntry } from "../journal";
import { RECURRENCE_REASON } from "./recurrence";
import type { ClassValue } from "./rules";
import type { Classification } from "./verify";

export const DEFAULT_THRESHOLD = 0.75;

export type ClassifyStatus = "unclassified" | "to_decide" | "ai" | "confirmed";

export const CLASSIFY_STATUS_LABEL: Record<ClassifyStatus, string> = {
  unclassified: "Not classified yet",
  to_decide: "To decide",
  ai: "Proposed by AI",
  confirmed: "Confirmed",
};

export type QueueReason = "low_confidence" | "several_years" | "rule_override" | "quote_not_found" | "treatment_conflict";

export const QUEUE_REASON_TEXT: Record<QueueReason, string> = {
  low_confidence: "confidence below the threshold",
  several_years: RECURRENCE_REASON,
  rule_override: "a code rule replaced the AI's answer",
  quote_not_found: "the supporting quote was not found",
  treatment_conflict: "the treatment does not fit the classification",
};

/** Why a classification goes to the "To decide" queue (none: "Proposed by AI"). */
export function queueReasons(c: Classification, threshold: number): QueueReason[] {
  const out: QueueReason[] = [];
  if (c.confidence < threshold) out.push("low_confidence");
  // The recurrence rule caps the confidence below any threshold: the item is reviewed.
  else if (c.recurrence) out.push("several_years");
  if (c.rule?.overrode) out.push("rule_override");
  if (!c.quoteVerified) out.push("quote_not_found");
  if (c.flags.includes("treatment_conflict")) out.push("treatment_conflict");
  return out;
}

const isClassifyEntry = (e: JournalEntry) => e.tool === "3-classify";
const UNDOABLE = new Set<JournalAction>(["accept", "modify", "reopen"]);
const CHANGES = new Set<JournalAction>(["accept", "modify", "reopen", "reset"]);

/** The confidence threshold in force: the latest "set_threshold" entry, else 0.75. */
export function thresholdOf(journal: JournalEntry[]): number {
  const undone = new Set(journal.filter((e) => isClassifyEntry(e) && e.decision === "undo").map((e) => e.undoes));
  const last = journal.filter((e) => isClassifyEntry(e) && e.decision === "set_threshold" && !undone.has(e.id) && typeof e.threshold === "number").at(-1);
  return last?.threshold ?? DEFAULT_THRESHOLD;
}

export interface ClassifyHistoryRow {
  entry: JournalEntry;
  from: ClassifyStatus;
  to: ClassifyStatus;
  undone: boolean;
}

export interface ClassifyState {
  status: ClassifyStatus;
  /** The classification in force: the analyst's when confirmed or changed, else the AI proposal. */
  value: ClassValue | null;
  /** Confirmed by the analyst (and not reopened since). */
  decided: boolean;
  /** The analyst changed the AI's classification. */
  changed: boolean;
  /** Confirmed through "Confirm all", not one by one. */
  bulk: boolean;
  reasons: QueueReason[];
  history: ClassifyHistoryRow[];
  lastChange: JournalEntry | null;
}

const valueOf = (c: Classification): ClassValue => ({ operating: c.operating, recurring: c.recurring, treatment: c.treatment });

/** Fold the step-3 journal into one item's state. */
export function classifyState(itemId: string, c: Classification | null, journal: JournalEntry[], threshold = thresholdOf(journal)): ClassifyState {
  const mine = journal.filter((e) => isClassifyEntry(e) && (e.itemId === itemId || (e.itemId === "*" && e.decision === "reset")));
  const undone = new Set(mine.filter((e) => e.decision === "undo" && e.undoes).map((e) => e.undoes!));
  const reasons = c ? queueReasons(c, threshold) : [];
  const base: ClassifyStatus = !c ? "unclassified" : reasons.length ? "to_decide" : "ai";
  let status: ClassifyStatus = base;
  let value: ClassValue | null = c ? valueOf(c) : null;
  let changed = false;
  let bulk = false;
  let lastChange: JournalEntry | null = null;
  const history: ClassifyHistoryRow[] = [];

  for (const e of mine) {
    const from = status;
    if (!undone.has(e.id)) {
      switch (e.decision) {
        case "accept":
          status = "confirmed";
          value = (e.classification?.proposed as ClassValue | undefined) ?? value;
          changed = false;
          bulk = !!e.bulk;
          break;
        case "modify":
          status = "confirmed";
          value = (e.classification?.decided as ClassValue | undefined) ?? value;
          changed = true;
          bulk = false;
          break;
        case "reopen":
        case "reset":
          status = base;
          value = c ? valueOf(c) : null;
          changed = false;
          bulk = false;
          break;
        default:
          break; // regenerate and undo change nothing of their own
      }
      if (CHANGES.has(e.decision)) lastChange = e;
    }
    history.push({ entry: e, from, to: status, undone: undone.has(e.id) });
  }
  if (lastChange && undone.has(lastChange.id)) lastChange = null;
  return { status, value, decided: status === "confirmed", changed, bulk, reasons, history, lastChange };
}

/** The journal row for one step-3 action on an item. */
function entry(item: ExtractedItem, c: Classification | null, decision: JournalAction, now: Date, extra: Partial<JournalEntry> = {}): JournalEntry {
  const at = now.toISOString();
  return {
    id: `${at}:${item.id}:3:${decision}`,
    at,
    tool: "3-classify",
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
    reason: null,
    newAmountM: null,
    provider: c?.provider ?? "",
    model: c?.model ?? "",
    promptVersion: c?.promptVersion ?? CLASSIFY_PROMPT_VERSION,
    chunkTokens: 0,
    ...(c ? { classification: { proposed: { ...valueOf(c), confidence: c.confidence, rule: c.rule?.overrode ? c.rule.id : null, ai: c.ai } } } : {}),
    ...extra,
  };
}

const same = (a: ClassificationValue, b: ClassificationValue) => a.operating === b.operating && a.recurring === b.recurring && a.treatment === b.treatment;

/** Confirm the AI's classification (one by one). An unverified supporting quote needs a note. */
export function confirmEntry(item: ExtractedItem, c: Classification | null, journal: JournalEntry[], input: { reason?: string; now?: Date } = {}): JournalEntry {
  if (!c) throw new DecisionError("This item is not classified yet.");
  const state = classifyState(item.id, c, journal);
  if (state.decided) throw new DecisionError("This item is already confirmed: use “Change decision” first.");
  const reason = input.reason?.trim() || null;
  if (!c.quoteVerified && !reason) throw new DecisionError("The supporting quote was not found in the filing: confirming needs a note.");
  return { ...entry(item, c, "accept", input.now ?? new Date()), reason };
}

/** "Change classification": the analyst's own classification, with a mandatory reason. */
export function changeEntry(item: ExtractedItem, c: Classification | null, journal: JournalEntry[], decided: ClassValue, input: { reason?: string; now?: Date }): JournalEntry {
  if (!c) throw new DecisionError("This item is not classified yet.");
  if (classifyState(item.id, c, journal).decided) throw new DecisionError("This item is already confirmed: use “Change decision” first.");
  const reason = input.reason?.trim();
  if (!reason) throw new DecisionError("Say briefly why you change the classification.");
  if (same(decided, c)) throw new DecisionError("This is the AI's classification: use Confirm instead.");
  const base = entry(item, c, "modify", input.now ?? new Date());
  return { ...base, reason, classification: { ...base.classification!, decided: { operating: decided.operating, recurring: decided.recurring, treatment: decided.treatment } } };
}

/** Reopen a confirmed item; reversing a decision needs a reason. */
export function reopenClassification(item: ExtractedItem, c: Classification | null, journal: JournalEntry[], reason: string, now = new Date()): JournalEntry {
  if (!classifyState(item.id, c, journal).decided) throw new DecisionError("This item is not confirmed yet.");
  const r = reason.trim();
  if (!r) throw new DecisionError("Say briefly why you change this decision.");
  return entry(item, c, "reopen", now, { reason: r });
}

/** Undo the item's latest step-3 decision within 10 s; null when too late. */
export function undoClassification(item: ExtractedItem, c: Classification | null, journal: JournalEntry[], now = new Date()): JournalEntry | null {
  const last = classifyState(item.id, c, journal).lastChange;
  if (!last || last.itemId !== item.id || !UNDOABLE.has(last.decision)) return null;
  if (now.getTime() - Date.parse(last.at) > UNDO_WINDOW_MS) return null;
  return entry(item, c, "undo", now, { undoes: last.id, reason: `Undo ${last.decision}` });
}

/** The model was asked again for this item (the new proposal replaces the stored one). */
export function regenerateClassification(item: ExtractedItem, previous: Classification | null, now = new Date()): JournalEntry {
  return entry(item, previous, "regenerate", now, { reason: "Classification regenerated" });
}

/** One entry setting every step-3 item back to the AI proposal. */
export function resetClassifications(now = new Date()): JournalEntry {
  const at = now.toISOString();
  return {
    id: `${at}:*:3:reset`,
    at,
    tool: "3-classify",
    itemId: "*",
    itemLabel: "All classifications",
    aiProposal: null,
    decision: "reset",
    reason: "Reset all classification decisions",
    newAmountM: null,
    provider: "",
    model: "",
    promptVersion: CLASSIFY_PROMPT_VERSION,
    chunkTokens: 0,
  };
}

/** The analyst sets the confidence threshold of the "To decide" queue. */
export function thresholdEntry(threshold: number, now = new Date()): JournalEntry {
  if (!Number.isFinite(threshold) || threshold < 0 || threshold > 1) throw new DecisionError("The threshold is a number between 0 and 1.");
  const at = now.toISOString();
  return {
    id: `${at}:*:3:set_threshold`,
    at,
    tool: "3-classify",
    itemId: "*",
    itemLabel: "Confidence threshold",
    aiProposal: null,
    decision: "set_threshold",
    reason: `Threshold set to ${threshold.toFixed(2)}`,
    newAmountM: null,
    provider: "",
    model: "",
    promptVersion: CLASSIFY_PROMPT_VERSION,
    chunkTokens: 0,
    threshold,
  };
}

/** The item's classification in force, as told to the Explain prompt (explain.v3): its values and who set them. */
export function classificationInForce(itemId: string, c: Classification | null, journal: JournalEntry[]): ExplainClassification | null {
  if (!c) return null;
  const st = classifyState(itemId, c, journal);
  const v = st.value ?? valueOf(c);
  const by = st.changed ? "analyst" : c.rule ? "rule" : "ai";
  return { operating: v.operating, recurring: v.recurring, treatment: v.treatment, by, rule: by === "rule" ? c.rule!.reason : null };
}
