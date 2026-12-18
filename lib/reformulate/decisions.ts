// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
// Step 4 decisions over the same append-only journal as steps 2–3 (CLAUDE.md
// rule 5), tool "4-reformulate": assumption changes, mapping choices and the
// step's confirmation. The assumptions in force, the mappings and whether the
// step is confirmed are folded from the journal, so a reload replays to the
// same NOPAT; undo (10 s) and "change decision" are new entries. Every change
// needs a reason. Pure, unit-tested.

import { UNDO_WINDOW_MS } from "../decisions";
import { choiceKey, type MappingChoice } from "../finance/mapping";
import type { TaxMode } from "../finance/nopat";
import { DecisionError, type JournalAction, type JournalEntry } from "../journal";

export const REFORMULATE_VERSION = "reformulate.v1";

export interface Assumptions {
  taxMode: TaxMode;
  /** The analyst's own rate (replaces the mode's); null = the mode's rate. */
  taxRate: number | null;
  /** Operating cash as a share of sales. */
  operatingCashPct: number;
  /** Discount rate for the capitalised operating leases (pre-ASC 842). */
  leaseRate: number;
  /** Years over which "thereafter" is spread. */
  thereafterYears: number;
  /** Other non-operating income leaves NOPAT. */
  nonOperatingOut: boolean;
  /** Future minimum lease payments entered by the analyst (years 1–5, thereafter), when XBRL has none. */
  leaseSchedule: number[] | null;
  /**
   * The analyst accepts the provisional tax line (an unusual effective rate normalised at the
   * statutory rate, lib/finance/taxSanity.ts) instead of taking the one-off tax item out.
   */
  provisionalTaxAccepted: boolean;
}

export type AssumptionKey = keyof Assumptions;

/**
 * The fixed assumptions of the reference calculation (lib/reference/step4-reference.ts), kept for
 * comparability: the Evaluate page and the tests use them. On the desk the defaults come from the
 * filing (lib/reformulate/defaults.ts). Every assumption is editable, with a reason.
 */
export const REFERENCE_ASSUMPTIONS: Assumptions = {
  taxMode: "effective",
  taxRate: null,
  operatingCashPct: 0.05,
  leaseRate: 0.0507,
  thereafterYears: 3,
  nonOperatingOut: true,
  leaseSchedule: null,
  provisionalTaxAccepted: false,
};

/** The reference calculation's assumptions for one reference key (Symantec FY2015 used 2% operating cash). */
export const referenceAssumptionsFor = (refKey: string): Assumptions => (refKey === "SYMC2015" ? { ...REFERENCE_ASSUMPTIONS, operatingCashPct: 0.02 } : REFERENCE_ASSUMPTIONS);

export const ASSUMPTION_LABEL: Record<AssumptionKey, string> = {
  taxMode: "Tax rate basis",
  taxRate: "Tax rate (analyst's own)",
  operatingCashPct: "Operating cash, % of sales",
  leaseRate: "Lease discount rate",
  thereafterYears: "Years for “thereafter”",
  nonOperatingOut: "Other non-operating income",
  leaseSchedule: "Future minimum lease payments",
  provisionalTaxAccepted: "Provisional tax line",
};

/** How an assumption value reads (journal, detail panel). */
export function formatAssumption(key: string, v: unknown): string {
  if (v === null || v === undefined) return key === "taxRate" ? "the basis's rate" : "from XBRL";
  if (key === "taxMode") return v === "effective" ? "effective rate" : "statutory rate";
  if (key === "nonOperatingOut") return v ? "removed from NOPAT" : "kept in NOPAT";
  if (key === "provisionalTaxAccepted") return v ? "accepted" : "open";
  if (key === "thereafterYears") return `${v} years`;
  if (key === "leaseSchedule" && Array.isArray(v)) return v.map((x) => Number(x).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })).join(" / ") + " M$";
  if (typeof v === "number") return `${(v * 100).toFixed(2).replace(/\.?0+$/, "")}%`;
  return String(v);
}

const isMine = (e: JournalEntry) => e.tool === "4-reformulate";
const CHANGES = new Set<JournalAction>(["set_assumption", "map_line", "map_line_bulk", "revert", "reset_step", "confirm_step", "reopen"]);

export interface ReformulateHistoryRow {
  entry: JournalEntry;
  undone: boolean;
}

export interface ReformulateState {
  assumptions: Assumptions;
  /** Which assumptions the analyst set (yellow on the desk). */
  edited: Set<AssumptionKey>;
  choices: MappingChoice[];
  confirmed: boolean;
  history: ReformulateHistoryRow[];
  lastChange: JournalEntry | null;
}

/** Fold the step-4 journal. */
/** Fold the step-4 journal over `base` (the data-driven defaults on the desk; the reference assumptions in tests). */
export function reformulateState(journal: JournalEntry[], base: Assumptions = REFERENCE_ASSUMPTIONS): ReformulateState {
  const mine = journal.filter(isMine);
  const undone = new Set(mine.filter((e) => e.decision === "undo" && e.undoes).map((e) => e.undoes!));
  const assumptions: Assumptions = { ...base };
  const edited = new Set<AssumptionKey>();
  const choices = new Map<string, MappingChoice>();
  let confirmed = false;
  let lastChange: JournalEntry | null = null;
  for (const e of mine) {
    if (undone.has(e.id)) continue;
    if (e.decision === "set_assumption" && e.assumption) {
      const k = e.assumption.key as AssumptionKey;
      (assumptions as unknown as Record<string, unknown>)[k] = e.assumption.to;
      edited.add(k);
    } else if (e.decision === "map_line" && e.mapping) {
      choices.set(choiceKey(e.mapping), e.mapping);
    } else if (e.decision === "map_line_bulk" && e.mappings) {
      for (const m of e.mappings) choices.set(choiceKey(m), m);
    } else if (e.decision === "revert" && e.revert) {
      // Back to what code proposed: the default assumption, or the line's proposal (no analyst choice).
      const [kind, ...rest] = e.revert.target.split(":");
      const target = rest.join(":");
      if (kind === "assumption") {
        const k = target as AssumptionKey;
        (assumptions as unknown as Record<string, unknown>)[k] = base[k];
        edited.delete(k);
      } else if (kind === "mapping") choices.delete(target);
    } else if (e.decision === "reset_step") {
      Object.assign(assumptions, base);
      edited.clear();
      choices.clear();
      confirmed = false;
    } else if (e.decision === "confirm_step") {
      confirmed = true;
    } else if (e.decision === "reopen") {
      confirmed = false;
    }
    if (CHANGES.has(e.decision)) lastChange = e;
  }
  return { assumptions, edited, choices: [...choices.values()], confirmed, history: mine.map((entry) => ({ entry, undone: undone.has(entry.id) })), lastChange };
}

function entry(decision: JournalAction, itemId: string, itemLabel: string, reason: string | null, now: Date, extra: Partial<JournalEntry> = {}): JournalEntry {
  const at = now.toISOString();
  return {
    id: `${at}:${itemId}:4:${decision}`,
    at,
    tool: "4-reformulate",
    itemId,
    itemLabel,
    aiProposal: null,
    decision,
    reason,
    newAmountM: null,
    provider: "",
    model: "",
    promptVersion: REFORMULATE_VERSION,
    chunkTokens: 0,
    ...extra,
  };
}

const needReason = (reason: string | undefined, text: string) => {
  const r = reason?.trim();
  if (!r) throw new DecisionError(text);
  return r;
};

function validate(key: AssumptionKey, to: unknown) {
  const num = (min: number, max: number, what: string) => {
    if (typeof to !== "number" || !Number.isFinite(to) || to < min || to > max) throw new DecisionError(what);
  };
  if (key === "taxMode" && to !== "effective" && to !== "statutory") throw new DecisionError("The tax rate basis is effective or statutory.");
  if (key === "taxRate" && to !== null) num(0, 1, "The tax rate is between 0% and 100%.");
  if (key === "operatingCashPct") num(0, 1, "Operating cash is between 0% and 100% of sales.");
  if (key === "leaseRate") num(0, 0.5, "The lease rate is between 0% and 50%.");
  if (key === "thereafterYears" && (!Number.isInteger(to) || (to as number) < 1 || (to as number) > 50)) throw new DecisionError("Spread “thereafter” over 1 to 50 whole years.");
  if (key === "nonOperatingOut" && typeof to !== "boolean") throw new DecisionError("Choose remove or keep.");
  if (key === "provisionalTaxAccepted" && typeof to !== "boolean") throw new DecisionError("Accept or reopen the provisional tax line.");
  if (key === "leaseSchedule" && to !== null && (!Array.isArray(to) || to.length !== 6 || to.some((x) => typeof x !== "number" || !Number.isFinite(x) || x < 0)))
    throw new DecisionError("Enter six amounts in M$: years 1 to 5 and thereafter.");
}

/** Change one assumption; a reason is mandatory. */
export function assumptionEntry(journal: JournalEntry[], key: AssumptionKey, to: Assumptions[AssumptionKey], input: { reason?: string; now?: Date; base?: Assumptions }): JournalEntry {
  const reason = needReason(input.reason, "Say briefly why you change this assumption.");
  validate(key, to);
  const from = reformulateState(journal, input.base).assumptions[key];
  if (JSON.stringify(from) === JSON.stringify(to)) throw new DecisionError("This is already the value in force.");
  return entry("set_assumption", `assumption:${key}`, ASSUMPTION_LABEL[key], reason, input.now ?? new Date(), { assumption: { key, from, to } });
}

/** Settle a line that needed mapping; a reason is mandatory. `confirms`: the analyst keeps code's proposal as it stood. */
export function mappingEntry(choice: MappingChoice, label: string, input: { reason?: string; now?: Date; confirms?: "ai" | "rule" }): JournalEntry {
  const reason = needReason(input.reason, input.confirms ? "Say briefly why you confirm this proposal." : "Say briefly why this tag or classification is the right one.");
  return entry("map_line", `mapping:${choiceKey(choice)}`, label, reason, input.now ?? new Date(), { mapping: choice, ...(input.confirms ? { confirms: input.confirms } : {}) });
}

/** "Confirm all AI proposals": one entry for every line, one reason, marked as a bulk confirmation. */
export function bulkConfirmEntry(choices: MappingChoice[], input: { reason?: string; now?: Date; allAi?: boolean }): JournalEntry {
  if (!choices.length) throw new DecisionError("No AI proposal is left to confirm.");
  const reason = needReason(input.reason, "Say briefly why you confirm these proposals.");
  const ai = input.allAi ?? true;
  return entry("map_line_bulk", "mapping:*", `${choices.length} ${ai ? "AI proposal" : "proposal"}${choices.length === 1 ? "" : "s"}`, reason, input.now ?? new Date(), { mappings: choices, bulk: true, ...(ai ? { confirms: "ai" as const } : {}) });
}

/** The analyst's value in force for a target, if any (an assumption they set, a line they mapped). */
function analystValue(journal: JournalEntry[], base: Assumptions, target: string): boolean {
  const st = reformulateState(journal, base);
  const [kind, ...rest] = target.split(":");
  const key = rest.join(":");
  if (kind === "assumption") return st.edited.has(key as AssumptionKey);
  return st.choices.some((c) => choiceKey(c) === key);
}

/**
 * "Revert to AI proposal" / "Revert to default", at any time (not only within the undo window): the
 * target goes back to what code proposed. A new entry; nothing is deleted. A reason is mandatory.
 */
export function revertEntry(journal: JournalEntry[], target: string, label: string, input: { reason?: string; now?: Date; base?: Assumptions }): JournalEntry {
  const reason = needReason(input.reason, "Say briefly why you go back to the proposal.");
  if (!analystValue(journal, input.base ?? REFERENCE_ASSUMPTIONS, target)) throw new DecisionError("This is already the proposal in force.");
  return entry("revert", target, label, reason, input.now ?? new Date(), { revert: { target } });
}

/** "Reset step 4": every assumption, line classification and the confirmation back to code's proposals; one reason, one entry. */
export function resetStepEntry(journal: JournalEntry[], input: { reason?: string; now?: Date; base?: Assumptions }): JournalEntry {
  const reason = needReason(input.reason, "Say briefly why you reset step 4.");
  const st = reformulateState(journal, input.base);
  if (!st.edited.size && !st.choices.length && !st.confirmed) throw new DecisionError("Nothing to reset: step 4 is as code proposed it.");
  return entry("reset_step", "step-4", "Step 4 — every assumption and line classification", reason, input.now ?? new Date());
}

/** One target's history, oldest first: every entry that set, confirmed, reverted or reset it, and whether it was undone. */
export function historyFor(state: ReformulateState, target: string): ReformulateHistoryRow[] {
  const [kind, ...rest] = target.split(":");
  const key = rest.join(":");
  return state.history.filter(({ entry: e }) => {
    if (e.decision === "reset_step") return true;
    if (e.decision === "revert") return e.revert?.target === target;
    if (kind === "assumption") return e.decision === "set_assumption" && e.assumption?.key === key;
    if (e.decision === "map_line") return !!e.mapping && choiceKey(e.mapping) === key;
    if (e.decision === "map_line_bulk") return !!e.mappings?.some((m) => choiceKey(m) === key);
    return false;
  });
}

/** Confirm step 4 (unlocks step 5 when nothing is open); the figures are kept with the entry. */
export function confirmStepEntry(journal: JournalEntry[], snapshot: Record<string, number>, input: { reason?: string; open?: string[]; now?: Date }): JournalEntry {
  if (reformulateState(journal).confirmed) throw new DecisionError("Step 4 is already confirmed: use “Change decision” first.");
  if (input.open?.length) throw new DecisionError(`Settle first: ${input.open.join("; ")}.`);
  return entry("confirm_step", "step-4", "Step 4 — NOPAT and net operating assets", input.reason?.trim() || null, input.now ?? new Date(), { snapshot });
}

/** Reopen a confirmed step 4; reversing a decision needs a reason. */
export function reopenStepEntry(journal: JournalEntry[], reason: string, now = new Date()): JournalEntry {
  if (!reformulateState(journal).confirmed) throw new DecisionError("Step 4 is not confirmed yet.");
  return entry("reopen", "step-4", "Step 4 — NOPAT and net operating assets", needReason(reason, "Say briefly why you change this decision."), now);
}

/** Undo the latest step-4 change within 10 s; null when too late. */
export function undoReformulateEntry(journal: JournalEntry[], now = new Date()): JournalEntry | null {
  const last = reformulateState(journal).lastChange;
  if (!last || now.getTime() - Date.parse(last.at) > UNDO_WINDOW_MS) return null;
  return entry("undo", last.itemId, last.itemLabel, `Undo ${last.decision.replace("_", " ")}`, now, { undoes: last.id });
}
