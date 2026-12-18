// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
// Step 7 decisions over the same append-only journal as steps 2–4 (CLAUDE.md
// rule 5), tool "7-checks". Code runs the checks (lib/checks/runChecks.ts); the
// analyst confirms a warning or a failure ("checked, acceptable because …") or
// sends it back to the step that fixes it. Each decision keeps the check as it
// stood (status and figures, a fingerprint): when the check changes, the
// decision no longer applies and the check is open again. A check sent back
// stays open until it passes. "Confirm checks" is refused while a failure is
// open. Undo (10 s), revert, reset and "change decision" are new entries.
// Pure, unit-tested.

import { UNDO_WINDOW_MS } from "../decisions";
import { DecisionError, type JournalAction, type JournalEntry } from "../journal";
import type { ToolId } from "../workflow";
import type { Check } from "./types";

export const CHECKS_VERSION = "checks.v1";
export const CHECKS_TOOL = "7-checks" as const;

const isMine = (e: JournalEntry) => e.tool === CHECKS_TOOL;
const CHANGES = new Set<JournalAction>(["confirm_check", "send_back", "revert", "reset_step", "confirm_step", "reopen"]);

/** The check as it stands: its status and its figures at the desk's precision. */
export function fingerprint(c: Check): string {
  return [c.status, ...c.figures.map((f) => (f.valueM === null ? (f.text ?? "") : f.valueM.toFixed(1)))].join("|");
}

export type CheckDecision = "none" | "confirmed" | "sent_back";

export interface CheckRow {
  check: Check;
  /** The analyst's decision in force (none after a revert or a reset). */
  decision: CheckDecision;
  entry: JournalEntry | null;
  /** Sent back to this step. */
  sentTo: ToolId | null;
  /** Decided on a different result: the check changed since, the decision no longer applies. */
  stale: boolean;
  /** Needs the analyst: a warning or failure not confirmed (sent back or stale counts as open). */
  open: boolean;
  history: { entry: JournalEntry; undone: boolean }[];
}

export interface ChecksState {
  rows: CheckRow[];
  /** "Confirm checks" in force and still valid (no failure open since). */
  confirmed: boolean;
  /** Confirmed, but a failure opened since: the confirmation no longer holds. */
  confirmationStale: boolean;
  /** Failures still open: they block "Confirm checks". */
  openFails: CheckRow[];
  openWarnings: CheckRow[];
  lastChange: JournalEntry | null;
  history: { entry: JournalEntry; undone: boolean }[];
}

/** Fold the step-7 journal over the checks as code computed them now. */
export function checksState(journal: JournalEntry[], checks: Check[]): ChecksState {
  const mine = journal.filter(isMine);
  const undone = new Set(mine.filter((e) => e.decision === "undo" && e.undoes).map((e) => e.undoes!));
  const byCheck = new Map<string, JournalEntry | null>();
  let confirmed = false;
  let lastChange: JournalEntry | null = null;
  for (const e of mine) {
    if (undone.has(e.id)) continue;
    if ((e.decision === "confirm_check" || e.decision === "send_back") && e.check) byCheck.set(e.check.id, e);
    else if (e.decision === "revert" && e.check) byCheck.set(e.check.id, null);
    else if (e.decision === "reset_step") {
      byCheck.clear();
      confirmed = false;
    } else if (e.decision === "confirm_step") confirmed = true;
    else if (e.decision === "reopen") confirmed = false;
    if (CHANGES.has(e.decision)) lastChange = e;
  }
  const rows = checks.map((check): CheckRow => {
    const entry = byCheck.get(check.id) ?? null;
    const decision: CheckDecision = !entry ? "none" : entry.decision === "send_back" ? "sent_back" : "confirmed";
    const stale = decision === "confirmed" && entry!.check!.fingerprint !== fingerprint(check);
    const open = check.status !== "pass" && (decision !== "confirmed" || stale);
    const history = mine.filter((e) => e.check?.id === check.id || e.decision === "reset_step").map((e) => ({ entry: e, undone: undone.has(e.id) }));
    return { check, decision, entry, sentTo: decision === "sent_back" ? ((entry!.check!.sendTo as ToolId) ?? null) : null, stale, open, history };
  });
  const openFails = rows.filter((r) => r.open && r.check.status === "fail");
  const openWarnings = rows.filter((r) => r.open && r.check.status === "warn");
  return {
    rows,
    confirmed: confirmed && openFails.length === 0,
    confirmationStale: confirmed && openFails.length > 0,
    openFails,
    openWarnings,
    lastChange,
    history: mine.map((entry) => ({ entry, undone: undone.has(entry.id) })),
  };
}

function entry(decision: JournalAction, itemId: string, itemLabel: string, reason: string | null, now: Date, extra: Partial<JournalEntry> = {}): JournalEntry {
  const at = now.toISOString();
  return {
    id: `${at}:${itemId}:7:${decision}`,
    at,
    tool: CHECKS_TOOL,
    itemId,
    itemLabel,
    aiProposal: null,
    decision,
    reason,
    newAmountM: null,
    provider: "",
    model: "",
    promptVersion: CHECKS_VERSION,
    chunkTokens: 0,
    ...extra,
  };
}

const needReason = (reason: string | undefined, text: string) => {
  const r = reason?.trim();
  if (!r) throw new DecisionError(text);
  return r;
};

const stamp = (c: Check, sendTo?: ToolId) => ({ id: c.id, status: c.status, fingerprint: fingerprint(c), ...(sendTo ? { sendTo } : {}) });

/** "Checked, acceptable because …": a warning or a failure the analyst accepts as it stands. */
export function confirmCheckEntry(journal: JournalEntry[], c: Check, input: { reason?: string; now?: Date; checks?: Check[] }): JournalEntry {
  if (c.status === "pass") throw new DecisionError("This check passes: there is nothing to confirm.");
  const reason = needReason(input.reason, "Say why this is acceptable (kept in the journal).");
  const row = checksState(journal, input.checks ?? [c]).rows.find((r) => r.check.id === c.id);
  if (row && row.decision === "confirmed" && !row.stale) throw new DecisionError("Already confirmed as it stands.");
  return entry("confirm_check", `check:${c.id}`, c.title, reason, input.now ?? new Date(), { check: stamp(c) });
}

/** Send a warning or failure back to the step that fixes it ("Open in step 4"); it stays open until it passes. */
export function sendBackEntry(journal: JournalEntry[], c: Check, step: ToolId, input: { reason?: string; now?: Date }): JournalEntry {
  if (c.status === "pass") throw new DecisionError("This check passes: there is nothing to send back.");
  const reason = needReason(input.reason, `Say what step ${step} should fix (kept in the journal).`);
  return entry("send_back", `check:${c.id}`, c.title, reason, input.now ?? new Date(), { check: stamp(c, step) });
}

/** Back to code's result: the analyst's decision on this check no longer applies (a new entry). */
export function revertCheckEntry(journal: JournalEntry[], c: Check, input: { reason?: string; now?: Date }): JournalEntry {
  const reason = needReason(input.reason, "Say briefly why you withdraw this decision.");
  const row = checksState(journal, [c]).rows[0];
  if (row.decision === "none") throw new DecisionError("There is no decision on this check to withdraw.");
  return entry("revert", `check:${c.id}`, c.title, reason, input.now ?? new Date(), { check: stamp(c), revert: { target: `check:${c.id}` } });
}

/** "Reset step 7": every check decision and the confirmation withdrawn; one reason, one entry. */
export function resetChecksEntry(journal: JournalEntry[], checks: Check[], input: { reason?: string; now?: Date }): JournalEntry {
  const reason = needReason(input.reason, "Say briefly why you reset step 7.");
  const st = checksState(journal, checks);
  if (!st.confirmed && !st.confirmationStale && st.rows.every((r) => r.decision === "none")) throw new DecisionError("Nothing to reset: no check is decided.");
  return entry("reset_step", "step-7", "Step 7 — every check decision", reason, input.now ?? new Date());
}

/** "Confirm checks": refused while a failure is open; the counts are kept with the entry. */
export function confirmChecksEntry(journal: JournalEntry[], checks: Check[], input: { reason?: string; now?: Date } = {}): JournalEntry {
  const st = checksState(journal, checks);
  if (st.confirmed) throw new DecisionError("Step 7 is already confirmed: use “Change decision” first.");
  if (st.openFails.length) throw new DecisionError(`Settle first: ${st.openFails.map((r) => r.check.title).join("; ")}.`);
  const n = (s: Check["status"]) => checks.filter((c) => c.status === s).length;
  return entry("confirm_step", "step-7", "Step 7 — consistency checks", input.reason?.trim() || null, input.now ?? new Date(), { snapshot: { checks: checks.length, pass: n("pass"), warn: n("warn"), fail: n("fail"), openWarnings: st.openWarnings.length } });
}

/** Reopen a confirmed step 7; reversing a decision needs a reason. */
export function reopenChecksEntry(journal: JournalEntry[], checks: Check[], reason: string, now = new Date()): JournalEntry {
  const st = checksState(journal, checks);
  if (!st.confirmed && !st.confirmationStale) throw new DecisionError("Step 7 is not confirmed yet.");
  return entry("reopen", "step-7", "Step 7 — consistency checks", needReason(reason, "Say briefly why you change this decision."), now);
}

/** Undo the latest step-7 change within 10 s; null when too late. */
export function undoChecksEntry(journal: JournalEntry[], checks: Check[], now = new Date()): JournalEntry | null {
  const last = checksState(journal, checks).lastChange;
  if (!last || now.getTime() - Date.parse(last.at) > UNDO_WINDOW_MS) return null;
  return entry("undo", last.itemId, last.itemLabel, `Undo ${last.decision.replace("_", " ")}`, now, { undoes: last.id, ...(last.check ? { check: last.check } : {}) });
}

/** Whether step 7 was confirmed, from the journal alone (the desk's swimlane; staleness needs the checks). */
export function checksConfirmedInJournal(journal: JournalEntry[]): boolean {
  const mine = journal.filter(isMine);
  const undone = new Set(mine.filter((e) => e.decision === "undo" && e.undoes).map((e) => e.undoes!));
  let confirmed = false;
  for (const e of mine) {
    if (undone.has(e.id)) continue;
    if (e.decision === "confirm_step") confirmed = true;
    else if (e.decision === "reopen" || e.decision === "reset_step") confirmed = false;
  }
  return confirmed;
}
