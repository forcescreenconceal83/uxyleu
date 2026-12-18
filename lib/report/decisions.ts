// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
// Step 8 decisions over the same append-only journal as steps 2–7 (CLAUDE.md rule 5), tool
// "8-report": the rating's one editable assumption, the neutral band u (rating.v2,
// lib/report/rating.ts), and the analyst's sign-off. u is folded from the journal over its
// default; undo (10 s), revert and reset are new entries. A sign-off holds only while nothing
// changes after it: any later entry that changes something, in any step, makes it stale (an
// Explain request changes nothing and does not), and so does a sign-off given under rating.v1.
// rating.v1 cut-off changes still load: they are kept apart as no longer applying. Pure,
// unit-tested.

import { checksConfirmedInJournal } from "../checks/decisions";
import { UNDO_WINDOW_MS } from "../decisions";
import { DecisionError, type JournalAction, type JournalEntry } from "../journal";
import { reformulateState } from "../reformulate/decisions";
import { roicConfirmedInJournal } from "../roic/decisions";
import { DEFAULT_NEUTRAL_BAND, NEUTRAL_BAND_MAX, neutralBandOk, RATING_VERSION, unitText } from "./rating";

export const REPORT_VERSION = RATING_VERSION;
export const REPORT_TOOL = "8-report" as const;
export const NEUTRAL_BAND_KEY = "neutralBand";
export const NEUTRAL_BAND_ITEM = `rule:${NEUTRAL_BAND_KEY}`;
const NEUTRAL_BAND_LABEL = "Rating rule — neutral band u";

const isMine = (e: JournalEntry) => e.tool === REPORT_TOOL;
const CHANGES = new Set<JournalAction>(["set_assumption", "revert", "reset_step", "sign_off"]);
/** Entries that change nothing (they never make a sign-off stale). */
const READ_ONLY = new Set<JournalAction>(["explain", "explain_regenerate"]);

/** rating.v1's five sub-scores and how their cut-offs read (for the journal of older runs). */
const V1_UNITS: Record<string, "pts" | "%" | "x"> = { spread: "pts", roicChange: "pts", eeChange: "%", nopatGap: "%", leverage: "x" };
/** A rating.v1 cut-off change or revert: kept in the journal, no longer applied. */
export const isV1RuleEntry = (e: JournalEntry) =>
  isMine(e) && ((e.decision === "set_assumption" && !!e.assumption && e.assumption.key in V1_UNITS) || (e.decision === "revert" && !!e.revert && /^threshold:/.test(e.revert.target)));
/** A sign-off given under the rating.v1 methodology. */
const isV1SignOff = (e: JournalEntry) => e.decision === "sign_off" && e.promptVersion !== RATING_VERSION;

export const formatBand = (u: number) => `± ${unitText(u, "pts")}`;
/** A journaled rule change as it reads (journal panel, history), rating.v1 entries included. */
export function formatThreshold(key: string, v: unknown): string {
  if (key === NEUTRAL_BAND_KEY && typeof v === "number") return formatBand(v);
  if (key in V1_UNITS && Array.isArray(v) && v.length === 4) return `${v.map((x) => unitText(Number(x), V1_UNITS[key])).join(" / ")} (rating.v1, no longer applies)`;
  return String(v);
}

export interface ReportState {
  neutralBand: number;
  edited: boolean;
  reason: string | null;
  history: { entry: JournalEntry; undone: boolean }[];
  lastChange: JournalEntry | null;
  /** rating.v1 cut-off changes in this journal (in force when made): they no longer apply. */
  obsolete: JournalEntry[];
}

const undoneIds = (journal: JournalEntry[]) => new Set(journal.filter((e) => e.decision === "undo" && e.undoes).map((e) => e.undoes!));

/** Fold the step-8 journal over the default neutral band. */
export function reportState(journal: JournalEntry[], base: number = DEFAULT_NEUTRAL_BAND): ReportState {
  const mine = journal.filter(isMine);
  const undone = undoneIds(mine);
  let neutralBand = base;
  let edited = false;
  let reason: string | null = null;
  let lastChange: JournalEntry | null = null;
  const obsolete: JournalEntry[] = [];
  for (const e of mine) {
    if (undone.has(e.id)) continue;
    if (isV1RuleEntry(e)) {
      obsolete.push(e);
      continue;
    }
    if (e.decision === "set_assumption" && e.assumption?.key === NEUTRAL_BAND_KEY && typeof e.assumption.to === "number") {
      neutralBand = e.assumption.to;
      edited = true;
      reason = e.reason ?? "";
    } else if ((e.decision === "revert" && e.revert?.target === NEUTRAL_BAND_ITEM) || e.decision === "reset_step") {
      neutralBand = base;
      edited = false;
      reason = null;
    }
    if (CHANGES.has(e.decision)) lastChange = e;
  }
  return { neutralBand, edited, reason, history: mine.filter((e) => !isV1RuleEntry(e)).map((entry) => ({ entry, undone: undone.has(entry.id) })), lastChange, obsolete };
}

function entry(decision: JournalAction, itemId: string, itemLabel: string, reason: string | null, now: Date, extra: Partial<JournalEntry> = {}): JournalEntry {
  const at = now.toISOString();
  return {
    id: `${at}:${itemId}:8:${decision}`,
    at,
    tool: REPORT_TOOL,
    itemId,
    itemLabel,
    aiProposal: null,
    decision,
    reason,
    newAmountM: null,
    provider: "",
    model: "",
    promptVersion: REPORT_VERSION,
    chunkTokens: 0,
    ...extra,
  };
}

const needReason = (reason: string | undefined, text: string) => {
  const r = reason?.trim();
  if (!r) throw new DecisionError(text);
  return r;
};

/** Change the neutral band u; a reason is mandatory and u must lie in [0, 10 pts]. */
export function neutralBandEntry(journal: JournalEntry[], to: number, input: { reason?: string; now?: Date; base?: number }): JournalEntry {
  const reason = needReason(input.reason, "Say briefly why you change this rule.");
  if (!neutralBandOk(to)) throw new DecisionError(`The neutral band must be between 0 and ${unitText(NEUTRAL_BAND_MAX, "pts")}.`);
  const from = reportState(journal, input.base).neutralBand;
  if (Math.abs(from - to) < 1e-12) throw new DecisionError("This is already the band in force.");
  return entry("set_assumption", NEUTRAL_BAND_ITEM, NEUTRAL_BAND_LABEL, reason, input.now ?? new Date(), { assumption: { key: NEUTRAL_BAND_KEY, from, to } });
}

/** Back to the default band. */
export function neutralBandRevertEntry(journal: JournalEntry[], input: { reason?: string; now?: Date; base?: number }): JournalEntry {
  const reason = needReason(input.reason, "Say briefly why you go back to the default.");
  if (!reportState(journal, input.base).edited) throw new DecisionError("This is already the default in force.");
  return entry("revert", NEUTRAL_BAND_ITEM, NEUTRAL_BAND_LABEL, reason, input.now ?? new Date(), { revert: { target: NEUTRAL_BAND_ITEM } });
}

/** "Reset step 8": the band back to its default and the sign-off withdrawn; one reason, one entry. */
export function reportResetEntry(journal: JournalEntry[], input: { reason?: string; now?: Date; base?: number }): JournalEntry {
  const reason = needReason(input.reason, "Say briefly why you reset step 8.");
  if (!reportState(journal, input.base).edited && !signOffStatus(journal).signed) throw new DecisionError("Nothing to reset: step 8 is as proposed.");
  return entry("reset_step", "step-8", "Step 8 — the rating rule and the sign-off", reason, input.now ?? new Date());
}

/** Undo the latest step-8 change (the band, a reset or the sign-off) within 10 s; null when too late. */
export function reportUndoEntry(journal: JournalEntry[], now = new Date()): JournalEntry | null {
  const last = reportState(journal).lastChange;
  if (!last || now.getTime() - Date.parse(last.at) > UNDO_WINDOW_MS) return null;
  return entry("undo", last.itemId, last.itemLabel, `Undo ${last.decision.replace("_", " ")}`, now, { undoes: last.id });
}

/** What keeps the report from being signed off: steps 4, 5 and 7 must be confirmed. */
export function signOffBlockers(journal: JournalEntry[]): string[] {
  return [
    ...(reformulateState(journal).confirmed ? [] : ["Step 4 is not confirmed"]),
    ...(roicConfirmedInJournal(journal) ? [] : ["Step 5 is not confirmed"]),
    ...(checksConfirmedInJournal(journal) ? [] : ["Step 7 is not confirmed"]),
  ];
}

/** "I have reviewed this report": the analyst's name is required, the comment optional. */
export function signOffEntry(journal: JournalEntry[], input: { name?: string; reviewed: boolean; comment?: string; rating: string; now?: Date }): JournalEntry {
  const name = input.name?.trim();
  if (!name) throw new DecisionError("Enter your name to sign off.");
  if (!input.reviewed) throw new DecisionError("Tick “I have reviewed this report” to sign off.");
  const blockers = signOffBlockers(journal);
  if (blockers.length) throw new DecisionError(`Settle first: ${blockers.join("; ")}.`);
  const st = signOffStatus(journal);
  if (st.signed && !st.stale) throw new DecisionError(`Already signed off by ${st.name}: nothing changed since.`);
  const comment = input.comment?.trim() || null;
  return entry("sign_off", "step-8", "Step 8 — report signed off", comment, input.now ?? new Date(), { signOff: { name, comment, rating: input.rating } });
}

export interface SignOffStatus {
  signed: boolean;
  name: string | null;
  at: string | null;
  comment: string | null;
  /** The rating as it stood when signed. */
  rating: string | null;
  /** Something changed after the sign-off: it no longer covers the report. */
  stale: boolean;
  /** The entries after the sign-off that changed something (newest last). */
  changedSince: JournalEntry[];
  /** Why it is stale apart from later changes: signed under an earlier methodology. */
  staleReason: string | null;
}

/** The latest sign-off in force (not undone, not reset) and whether anything changed since. */
export function signOffStatus(journal: JournalEntry[]): SignOffStatus {
  const undone = undoneIds(journal);
  let sign: JournalEntry | null = null;
  let index = -1;
  journal.forEach((e, i) => {
    if (undone.has(e.id)) return;
    if (e.tool === REPORT_TOOL && e.decision === "sign_off") {
      sign = e;
      index = i;
    } else if (e.tool === REPORT_TOOL && e.decision === "reset_step") {
      sign = null;
      index = -1;
    }
  });
  if (!sign) return { signed: false, name: null, at: null, comment: null, rating: null, stale: false, changedSince: [], staleReason: null };
  const s = sign as JournalEntry;
  // The undo of the sign-off itself never reaches here (the sign-off is then not in force).
  const changedSince = journal.slice(index + 1).filter((e) => !READ_ONLY.has(e.decision));
  const staleReason = isV1SignOff(s) ? "signed under the rating.v1 methodology, which no longer applies" : null;
  return { signed: true, name: s.signOff?.name ?? null, at: s.at, comment: s.signOff?.comment ?? null, rating: s.signOff?.rating ?? null, stale: changedSince.length > 0 || !!staleReason, changedSince, staleReason };
}

/** Signed off and still valid (the swimlane's "done"). */
export const reportSignedInJournal = (journal: JournalEntry[]) => {
  const s = signOffStatus(journal);
  return s.signed && !s.stale;
};
