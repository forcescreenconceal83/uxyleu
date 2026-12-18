// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
// Step 5 decisions over the same append-only journal as steps 2–4 (CLAUDE.md rule 5), tool
// "5-roic": the cost-of-capital inputs, the industry choice, the balance basis and the step's
// confirmation. The values in force are folded from the journal over the defaults
// (lib/roic/wacc.ts), so a reload replays to the same WACC; undo (10 s), revert and reset are
// new entries. Every change needs a reason. Pure, unit-tested.

import { UNDO_WINDOW_MS } from "../decisions";
import { DecisionError, type JournalAction, type JournalEntry } from "../journal";
import type { RoicAssumptionKey, RoicAssumptions } from "./wacc";

export const ROIC_VERSION = "roic.v1";

export const ROIC_ASSUMPTION_LABEL: Record<RoicAssumptionKey, string> = {
  riskFree: "Risk-free rate",
  erp: "Equity risk premium",
  industry: "Industry (beta)",
  unleveredBeta: "Unlevered beta (analyst's own)",
  costOfDebt: "Cost of debt (pre-tax)",
  marginalTaxRate: "Marginal tax rate",
  equityBasis: "Equity weight",
  balanceBasis: "Balance basis",
};

/** How a step-5 value reads (journal, drawer). */
export function formatRoicAssumption(key: string, v: unknown): string {
  if (v === null || v === undefined) return key === "unleveredBeta" ? "the industry's" : "not set";
  if (key === "unleveredBeta" && typeof v === "number") return v.toFixed(2);
  if (key === "equityBasis") return v === "public float" ? "market value (public float)" : "book value";
  if (key === "balanceBasis") return v === "average" ? "average balances" : "ending balances";
  if (typeof v === "number") return `${(v * 100).toFixed(2).replace(/\.?0+$/, "")}%`;
  return String(v);
}

const isMine = (e: JournalEntry) => e.tool === "5-roic";
const CHANGES = new Set<JournalAction>(["set_assumption", "revert", "reset_step", "confirm_step", "reopen"]);

export interface RoicHistoryRow {
  entry: JournalEntry;
  undone: boolean;
}

export interface RoicState {
  assumptions: RoicAssumptions;
  /** Which inputs the analyst set (yellow on the desk). */
  edited: Set<RoicAssumptionKey>;
  confirmed: boolean;
  history: RoicHistoryRow[];
  lastChange: JournalEntry | null;
}

/** Fold the step-5 journal over `base` (the sourced defaults). */
export function roicState(journal: JournalEntry[], base: RoicAssumptions): RoicState {
  const mine = journal.filter(isMine);
  const undone = new Set(mine.filter((e) => e.decision === "undo" && e.undoes).map((e) => e.undoes!));
  const assumptions: RoicAssumptions = { ...base };
  const edited = new Set<RoicAssumptionKey>();
  let confirmed = false;
  let lastChange: JournalEntry | null = null;
  for (const e of mine) {
    if (undone.has(e.id)) continue;
    if (e.decision === "set_assumption" && e.assumption) {
      const k = e.assumption.key as RoicAssumptionKey;
      (assumptions as unknown as Record<string, unknown>)[k] = e.assumption.to;
      edited.add(k);
    } else if (e.decision === "revert" && e.revert) {
      const k = e.revert.target.replace(/^assumption:/, "") as RoicAssumptionKey;
      (assumptions as unknown as Record<string, unknown>)[k] = base[k];
      edited.delete(k);
    } else if (e.decision === "reset_step") {
      Object.assign(assumptions, base);
      edited.clear();
      confirmed = false;
    } else if (e.decision === "confirm_step") {
      confirmed = true;
    } else if (e.decision === "reopen") {
      confirmed = false;
    }
    if (CHANGES.has(e.decision)) lastChange = e;
  }
  return { assumptions, edited, confirmed, history: mine.map((entry) => ({ entry, undone: undone.has(entry.id) })), lastChange };
}

function entry(decision: JournalAction, itemId: string, itemLabel: string, reason: string | null, now: Date, extra: Partial<JournalEntry> = {}): JournalEntry {
  const at = now.toISOString();
  return {
    id: `${at}:${itemId}:5:${decision}`,
    at,
    tool: "5-roic",
    itemId,
    itemLabel,
    aiProposal: null,
    decision,
    reason,
    newAmountM: null,
    provider: "",
    model: "",
    promptVersion: ROIC_VERSION,
    chunkTokens: 0,
    ...extra,
  };
}

const needReason = (reason: string | undefined, text: string) => {
  const r = reason?.trim();
  if (!r) throw new DecisionError(text);
  return r;
};

function validate(key: RoicAssumptionKey, to: unknown, industries?: string[]) {
  const num = (min: number, max: number, what: string) => {
    if (typeof to !== "number" || !Number.isFinite(to) || to < min || to > max) throw new DecisionError(what);
  };
  if (key === "riskFree") num(-0.02, 0.2, "The risk-free rate is between −2% and 20%.");
  if (key === "erp") num(0, 0.2, "The equity risk premium is between 0% and 20%.");
  if (key === "costOfDebt") num(0, 0.5, "The cost of debt is between 0% and 50%.");
  if (key === "marginalTaxRate") num(0, 0.6, "The marginal tax rate is between 0% and 60%.");
  if (key === "unleveredBeta" && to !== null) num(0, 5, "The unlevered beta is between 0 and 5.");
  if (key === "industry" && (typeof to !== "string" || !to.trim() || (industries && !industries.includes(to)))) throw new DecisionError("Choose an industry from Damodaran's list.");
  if (key === "equityBasis" && to !== "public float" && to !== "book") throw new DecisionError("Weight equity at the public float or at book value.");
  if (key === "balanceBasis" && to !== "ending" && to !== "average") throw new DecisionError("Use ending or average balances.");
}

/** Change one input (or choose the industry); a reason is mandatory. `industries`: the beta file's list, to check a choice against. */
export function roicAssumptionEntry(journal: JournalEntry[], key: RoicAssumptionKey, to: RoicAssumptions[RoicAssumptionKey], input: { reason?: string; now?: Date; base: RoicAssumptions; industries?: string[] }): JournalEntry {
  const reason = needReason(input.reason, key === "industry" ? "Say briefly why this industry fits the company." : "Say briefly why you change this input.");
  validate(key, to, input.industries);
  const from = roicState(journal, input.base).assumptions[key];
  if (JSON.stringify(from) === JSON.stringify(to)) throw new DecisionError("This is already the value in force.");
  return entry("set_assumption", `assumption:${key}`, ROIC_ASSUMPTION_LABEL[key], reason, input.now ?? new Date(), { assumption: { key, from, to } });
}

/** "Revert to default", at any time: the input goes back to its sourced default. */
export function roicRevertEntry(journal: JournalEntry[], key: RoicAssumptionKey, input: { reason?: string; now?: Date; base: RoicAssumptions }): JournalEntry {
  const reason = needReason(input.reason, "Say briefly why you go back to the default.");
  if (!roicState(journal, input.base).edited.has(key)) throw new DecisionError("This is already the default in force.");
  const target = `assumption:${key}`;
  return entry("revert", target, ROIC_ASSUMPTION_LABEL[key], reason, input.now ?? new Date(), { revert: { target } });
}

/** "Reset step 5": every input and the confirmation back to the defaults; one reason, one entry. */
export function roicResetEntry(journal: JournalEntry[], input: { reason?: string; now?: Date; base: RoicAssumptions }): JournalEntry {
  const reason = needReason(input.reason, "Say briefly why you reset step 5.");
  const st = roicState(journal, input.base);
  if (!st.edited.size && !st.confirmed) throw new DecisionError("Nothing to reset: step 5 is as proposed.");
  return entry("reset_step", "step-5", "Step 5 — every cost-of-capital input", reason, input.now ?? new Date());
}

/** Confirm step 5 (unlocks step 8 when nothing is open); the figures are kept with the entry. */
export function roicConfirmEntry(journal: JournalEntry[], snapshot: Record<string, number>, input: { base: RoicAssumptions; reason?: string; open?: string[]; now?: Date }): JournalEntry {
  if (roicState(journal, input.base).confirmed) throw new DecisionError("Step 5 is already confirmed: use “Change decision” first.");
  if (input.open?.length) throw new DecisionError(`Settle first: ${input.open.join("; ")}.`);
  return entry("confirm_step", "step-5", "Step 5 — ROIC vs cost of capital", input.reason?.trim() || null, input.now ?? new Date(), { snapshot });
}

/** Reopen a confirmed step 5; reversing a decision needs a reason. */
export function roicReopenEntry(journal: JournalEntry[], reason: string, input: { base: RoicAssumptions; now?: Date }): JournalEntry {
  if (!roicState(journal, input.base).confirmed) throw new DecisionError("Step 5 is not confirmed yet.");
  return entry("reopen", "step-5", "Step 5 — ROIC vs cost of capital", needReason(reason, "Say briefly why you change this decision."), input.now ?? new Date());
}

/** Undo the latest step-5 change within 10 s; null when too late. */
export function roicUndoEntry(journal: JournalEntry[], base: RoicAssumptions, now = new Date()): JournalEntry | null {
  const last = roicState(journal, base).lastChange;
  if (!last || now.getTime() - Date.parse(last.at) > UNDO_WINDOW_MS) return null;
  return entry("undo", last.itemId, last.itemLabel, `Undo ${last.decision.replace("_", " ")}`, now, { undoes: last.id });
}

/** Step 5 confirmed, folded from the journal alone (the desk's step order; the defaults do not matter for it). */
export function roicConfirmedInJournal(journal: JournalEntry[]): boolean {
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

/** What keeps step 5 from being confirmed: inputs still missing. */
export function roicOpen(a: RoicAssumptions): string[] {
  return [
    ...(a.riskFree === null ? ["Needs a value: risk-free rate"] : []),
    ...(a.erp === null ? ["Needs a value: equity risk premium"] : []),
    ...(a.industry === null && a.unleveredBeta === null ? ["Needs choice: industry"] : []),
    ...(a.costOfDebt === null ? ["Needs a value: cost of debt"] : []),
  ];
}
