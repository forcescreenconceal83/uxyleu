// free signals: https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it } from "vitest";
import { DecisionError, type JournalEntry } from "../journal";
import { formatThreshold, neutralBandEntry, neutralBandRevertEntry, reportResetEntry, reportSignedInJournal, reportState, reportUndoEntry, signOffBlockers, signOffEntry, signOffStatus } from "./decisions";
import { DEFAULT_NEUTRAL_BAND } from "./rating";

const t0 = new Date("2026-10-27T10:00:00Z");
const later = (s: number) => new Date(t0.getTime() + s * 1000);
const step = (tool: JournalEntry["tool"], decision: JournalEntry["decision"], at: Date, extra: Partial<JournalEntry> = {}): JournalEntry => ({
  id: `${at.toISOString()}:${tool}:${decision}`,
  at: at.toISOString(),
  tool,
  itemId: `step-${tool[0]}`,
  itemLabel: `Step ${tool[0]}`,
  aiProposal: null,
  decision,
  reason: null,
  newAmountM: null,
  provider: "",
  model: "",
  promptVersion: "",
  chunkTokens: 0,
  ...extra,
});
/** Steps 4, 5 and 7 confirmed. */
const confirmed = (): JournalEntry[] => [step("4-reformulate", "confirm_step", t0), step("5-roic", "confirm_step", later(1)), step("7-checks", "confirm_step", later(2))];

describe("the neutral band u in the journal", () => {
  it("a change needs a reason and a band between 0 and 10 pts; it is folded over the default", () => {
    expect(reportState([])).toMatchObject({ neutralBand: DEFAULT_NEUTRAL_BAND, edited: false, obsolete: [] });
    expect(() => neutralBandEntry([], 0.03, {})).toThrow(DecisionError);
    expect(() => neutralBandEntry([], -0.01, { reason: "x" })).toThrow("between 0 and 10 pts");
    expect(() => neutralBandEntry([], 0.11, { reason: "x" })).toThrow("between 0 and 10 pts");
    expect(() => neutralBandEntry([], Number.NaN, { reason: "x" })).toThrow("between 0 and 10 pts");
    expect(() => neutralBandEntry([], 0.02, { reason: "x" })).toThrow("already the band");
    const e = neutralBandEntry([], 0.03, { reason: "WACC estimate less precise for this company", now: t0 });
    expect(e).toMatchObject({ tool: "8-report", decision: "set_assumption", itemId: "rule:neutralBand", assumption: { key: "neutralBand", from: 0.02, to: 0.03 }, promptVersion: "rating.v2" });
    expect(reportState([e])).toMatchObject({ neutralBand: 0.03, edited: true, reason: "WACC estimate less precise for this company" });
    expect(neutralBandEntry([], 0, { reason: "Exact zero only" }).assumption?.to).toBe(0);
    expect(formatThreshold("neutralBand", 0.03)).toBe("± 3 pts");
  });

  it("undo within 10 s, revert and reset are new entries", () => {
    const j: JournalEntry[] = [neutralBandEntry([], 0.04, { reason: "Wider", now: t0 })];
    expect(reportUndoEntry(j, later(11))).toBeNull();
    const u = reportUndoEntry(j, later(5))!;
    expect(reportState([...j, u]).edited).toBe(false);
    j.push(neutralBandRevertEntry(j, { reason: "Back to the default", now: later(20) }));
    expect(reportState(j).neutralBand).toBe(DEFAULT_NEUTRAL_BAND);
    expect(() => neutralBandRevertEntry(j, { reason: "x" })).toThrow("already the default");
    j.push(neutralBandEntry(j, 0.01, { reason: "x", now: later(30) }));
    expect(() => reportResetEntry(j, {})).toThrow("reset step 8");
    j.push(reportResetEntry(j, { reason: "Start over", now: later(40) }));
    expect(reportState(j)).toMatchObject({ neutralBand: DEFAULT_NEUTRAL_BAND, edited: false });
    expect(() => reportResetEntry(j, { reason: "again" })).toThrow("Nothing to reset");
    expect(reportState(j).history.map((h) => h.entry.decision)).toEqual(["set_assumption", "revert", "set_assumption", "reset_step"]);
  });
});

describe("a journal from rating.v1", () => {
  // Entries as rating.v1 wrote them: cut-off changes on threshold:<figure>, a revert, a sign-off.
  const v1 = (decision: JournalEntry["decision"], at: Date, extra: Partial<JournalEntry>): JournalEntry => ({ ...step("8-report", decision, at), promptVersion: "report.v1", ...extra });
  const journal = (): JournalEntry[] => [
    ...confirmed(),
    v1("set_assumption", later(5), { itemId: "threshold:spread", itemLabel: "Rating rule — ROIC − WACC", reason: "Stricter", assumption: { key: "spread", from: [0.15, 0.08, 0.02, -0.02], to: [0.2, 0.1, 0.03, -0.01] } }),
    v1("set_assumption", later(6), { itemId: "threshold:leverage", itemLabel: "Rating rule — Net financial leverage", reason: "x", assumption: { key: "leverage", from: [0, 0.5, 1, 2], to: [-0.1, 0.4, 0.9, 1.8] } }),
    v1("revert", later(7), { itemId: "threshold:leverage", itemLabel: "Rating rule — Net financial leverage", reason: "back", revert: { target: "threshold:leverage" } }),
    v1("sign_off", later(8), { itemId: "step-8", itemLabel: "Step 8 — report signed off", signOff: { name: "Analyst", comment: null, rating: "Very Attractive" } }),
  ];

  it("loads without error: the old rule changes are kept apart as no longer applying", () => {
    const st = reportState(journal());
    expect(st).toMatchObject({ neutralBand: DEFAULT_NEUTRAL_BAND, edited: false });
    expect(st.obsolete.map((e) => e.itemId)).toEqual(["threshold:spread", "threshold:leverage", "threshold:leverage"]);
    expect(st.history.map((h) => h.entry.decision)).toEqual(["sign_off"]);
    expect(formatThreshold("spread", [0.2, 0.1, 0.03, -0.01])).toBe("20 pts / 10 pts / 3 pts / −1 pts (rating.v1, no longer applies)");
    expect(formatThreshold("leverage", [0, 0.5, 1, 2])).toBe("0× / 0.5× / 1× / 2× (rating.v1, no longer applies)");
  });

  it("a sign-off under rating.v1 is stale, with its reason; signing again under rating.v2 holds", () => {
    const j = journal();
    expect(signOffStatus(j)).toMatchObject({ signed: true, stale: true, changedSince: [], staleReason: "signed under the rating.v1 methodology, which no longer applies" });
    expect(reportSignedInJournal(j)).toBe(false);
    j.push(signOffEntry(j, { name: "Analyst", reviewed: true, rating: "Attractive", now: later(20) }));
    expect(signOffStatus(j)).toMatchObject({ signed: true, stale: false, staleReason: null });
  });

  it("u can be changed and reset over it; undo never reaches the old rule changes", () => {
    const j = journal();
    expect(reportUndoEntry(j.slice(0, -1), later(8))).toBeNull();
    expect(reportUndoEntry(j, later(9))?.undoes).toBe(j.at(-1)!.id);
    j.push(neutralBandEntry(j, 0.03, { reason: "x", now: later(30) }));
    j.push(reportResetEntry(j, { reason: "Start over", now: later(40) }));
    expect(reportState(j)).toMatchObject({ neutralBand: DEFAULT_NEUTRAL_BAND, edited: false });
    expect(signOffStatus(j).signed).toBe(false);
  });
});

describe("sign-off", () => {
  it("needs steps 4, 5 and 7 confirmed, a name and the review box ticked", () => {
    expect(signOffBlockers([])).toEqual(["Step 4 is not confirmed", "Step 5 is not confirmed", "Step 7 is not confirmed"]);
    expect(() => signOffEntry([], { name: "Analyst", reviewed: true, rating: "Attractive" })).toThrow("Settle first");
    const j = confirmed();
    expect(signOffBlockers(j)).toEqual([]);
    expect(() => signOffEntry(j, { name: " ", reviewed: true, rating: "Attractive" })).toThrow("Enter your name");
    expect(() => signOffEntry(j, { name: "Analyst", reviewed: false, rating: "Attractive" })).toThrow("I have reviewed");
    const s = signOffEntry(j, { name: "A. Analyst", reviewed: true, comment: "Checked against the 10-K", rating: "Attractive", now: later(10) });
    expect(s).toMatchObject({ tool: "8-report", decision: "sign_off", reason: "Checked against the 10-K", signOff: { name: "A. Analyst", comment: "Checked against the 10-K", rating: "Attractive" } });
    j.push(s);
    expect(signOffStatus(j)).toMatchObject({ signed: true, name: "A. Analyst", at: later(10).toISOString(), stale: false });
    expect(reportSignedInJournal(j)).toBe(true);
    expect(() => signOffEntry(j, { name: "Analyst", reviewed: true, rating: "Attractive" })).toThrow("Already signed off");
  });

  it("any later change in any step makes it stale; an Explain request does not; signing again clears it", () => {
    const j = [...confirmed(), signOffEntry(confirmed(), { name: "Analyst", reviewed: true, rating: "Neutral", now: later(10) })];
    j.push(step("2-extract", "explain", later(20)));
    expect(signOffStatus(j).stale).toBe(false);
    const change = step("5-roic", "set_assumption", later(30), { assumption: { key: "erp", from: 0.05, to: 0.055 }, reason: "New premium" });
    j.push(change);
    expect(signOffStatus(j)).toMatchObject({ signed: true, stale: true, changedSince: [change] });
    expect(reportSignedInJournal(j)).toBe(false);
    j.push(signOffEntry(j, { name: "Analyst", reviewed: true, rating: "Neutral", now: later(40) }));
    expect(signOffStatus(j).stale).toBe(false);
    // A rule change in step 8 itself is a change too.
    j.push(neutralBandEntry(j, 0.03, { reason: "x", now: later(50) }));
    expect(signOffStatus(j).stale).toBe(true);
  });

  it("an undone sign-off is not in force; a reset withdraws it", () => {
    const j = [...confirmed(), signOffEntry(confirmed(), { name: "Analyst", reviewed: true, rating: "Neutral", now: later(10) })];
    const u = reportUndoEntry(j, later(12))!;
    expect(signOffStatus([...j, u]).signed).toBe(false);
    const r = reportResetEntry(j, { reason: "Redo", now: later(30) });
    expect(signOffStatus([...j, r]).signed).toBe(false);
  });
});
