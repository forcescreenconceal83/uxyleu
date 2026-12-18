// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it } from "vitest";
import ptc from "../../test/fixtures/xbrl/ptc-fy2024.json";
import ptcPrinted from "../../test/fixtures/statements/ptc-fy2024.json";
import type { FactSet } from "../finance/facts";
import { choiceKey } from "../finance/mapping";
import type { PrintedInput } from "../finance/printedLines";
import { computeReformulation } from "../finance/reformulation";
import type { JournalEntry } from "../journal";
import { REFERENCE_ASSUMPTIONS, bulkConfirmEntry, historyFor, mappingEntry, reformulateState, resetStepEntry, revertEntry, undoReformulateEntry } from "./decisions";
import { needsAi, openLines, withoutLineChoices, proposalPill, proposalState, proposalsFor, ruleSide, tagWords, toConfirm, withProposals, type StoredLineProposal } from "./lineProposals";

const set = ptc as FactSet;
const printed = ptcPrinted as unknown as PrintedInput;
const KEY = "side:current:cl:printed19";
const at = (s: number) => new Date(Date.UTC(2026, 9, 26, 12, 0, s));

/** The desk's fold: journal choices over the proposals, as useReformulation does it. */
function desk(journal: JournalEntry[], stored: Record<string, StoredLineProposal> = {}) {
  const st = reformulateState(journal, REFERENCE_ASSUMPTIONS);
  const open = openLines(computeReformulation(set, [], st.assumptions, withoutLineChoices(st.choices), printed));
  const proposals = proposalsFor(open, stored);
  const choices = withProposals(st.choices, proposals);
  return { st, open, proposals, r: computeReformulation(set, [], st.assumptions, choices, printed), pending: toConfirm(proposals, st.choices) };
}

describe("code rules", () => {
  it("label and tag words decide the side; both sides or none → no rule", () => {
    expect(ruleSide("Accrued expenses and other current liabilities", "cl")).toEqual({ side: "operating", word: "accrued" });
    expect(ruleSide("Current portion of long-term debt", "cl")).toEqual({ side: "financial", word: "debt" });
    expect(ruleSide("Commercial paper", "cl")).toEqual({ side: "financial", word: "commercial paper" });
    expect(ruleSide("Accrued interest", "cl")).toEqual({ side: "financial", word: "interest" });
    expect(ruleSide("Deferred acquisition payments", "cl")).toBeNull();
    expect(ruleSide("Restricted cash", "nca")).toEqual({ side: "financial", word: "restricted cash" });
    expect(ruleSide("Contract assets", "ca")).toEqual({ side: "operating", word: "contract assets" });
    expect(tagWords("ptc:AccruedExpensesAndOtherLiabilityCurrent")).toBe("accrued expenses and other liability current");
  });
});

describe("PTC FY2024: the printed line no standard tag explains", () => {
  it("is proposed by rule (accrued → operating), applied at once: the balance sheet ties out", () => {
    const { open, proposals, r, pending } = desk([]);
    expect(open.find((o) => o.key === KEY)).toMatchObject({ label: "Accrued expenses and other current liabilities", tag: "ptc:AccruedExpensesAndOtherLiabilityCurrent" });
    const p = proposals.find((x) => x.key === KEY)!;
    expect(p).toMatchObject({ by: "rule", side: "operating", needsConfirm: false });
    expect(proposalPill(p)).toBe("Rule · accrued → operating");
    expect(r.current.bs.tieOut.ok).toBe(true);
    expect(r.blocking).toEqual([]);
    expect(pending).toEqual([]);
    // The prior year's "Deferred acquisition payments" (620.0) has no rule: an AI call is asked for current lines only.
    expect(needsAi(open, {})).toEqual([]);
    expect(proposals.some((x) => x.key.startsWith("side:prior:cl:"))).toBe(true);
  });

  it("an AI proposal blocks Confirm until confirmed; bulk confirm writes one marked entry", () => {
    const stored: Record<string, StoredLineProposal> = {
      "side:prior:cl:printed23": { key: "side:prior:cl:printed23", side: "financial", confidence: 0.82, rationale: "Amounts owed to the sellers of an acquired business, paid later.", quote: "x", blockIndex: null, page: null, quoteVerified: false, provider: "p", model: "m", promptVersion: "mapline.v1", computedAt: "" },
    };
    const d = desk([], stored);
    const ai = d.proposals.find((x) => x.by === "ai")!;
    expect(proposalPill(ai)).toBe("Proposed by AI · 82% · unverified");
    // A prior-year proposal is shown but does not block (only the current year is confirmed).
    expect(d.pending).toEqual([]);
    const cur = { ...stored["side:prior:cl:printed23"], key: KEY };
    const d2 = desk([], { [KEY]: cur });
    // A rule applies to the current line, so the rule wins over a stored AI answer.
    expect(d2.proposals.find((x) => x.key === KEY)!.by).toBe("rule");
  });

  it("confirm, change, revert, reset — every step an entry; replaying the journal gives the same figures", () => {
    const base = desk([]);
    const p = base.proposals.find((x) => x.key === KEY)!;
    const confirm = mappingEntry(p.choice, "Accrued expenses and other current liabilities", { reason: "Accrued expenses are operating", confirms: "rule", now: at(1) });
    const j1 = [confirm];
    expect(proposalState(p, desk(j1).st.choices)).toBe("confirmed");

    const change = mappingEntry({ ...p.choice, side: "financial" } as typeof p.choice, "Accrued expenses and other current liabilities", { reason: "Test: as financing", now: at(2) });
    const j2 = [...j1, change];
    const changed = desk(j2);
    expect(proposalState(p, changed.st.choices)).toBe("changed");
    // The changed line keeps its proposal (pill, history, "Revert to rule proposal").
    expect(changed.proposals.find((x) => x.key === KEY)).toMatchObject({ by: "rule", side: "operating" });
    expect(changed.r.current.bs.netDebtM - base.r.current.bs.netDebtM).toBeCloseTo(129.528, 6);

    const revert = revertEntry(j2, `mapping:${KEY}`, "Accrued expenses and other current liabilities", { reason: "Back to the rule", now: at(3) });
    const j3 = [...j2, revert];
    const reverted = desk(j3);
    expect(reverted.st.choices.some((c) => choiceKey(c) === KEY)).toBe(false);
    expect(reverted.r.current.bs.netDebtM).toBeCloseTo(base.r.current.bs.netDebtM, 9);
    expect(() => revertEntry(j3, `mapping:${KEY}`, "x", { reason: "again" })).toThrow(/already the proposal/);

    const history = historyFor(reverted.st, `mapping:${KEY}`);
    expect(history.map((h) => h.entry.decision)).toEqual(["map_line", "map_line", "revert"]);

    // Reset: every assumption and line back to code's proposals, one entry.
    const j4 = [...j3, mappingEntry({ ...p.choice, side: "financial" } as typeof p.choice, "x", { reason: "again financing", now: at(4) })];
    const lease = { ...j4[0], id: "a", decision: "set_assumption" as const, assumption: { key: "operatingCashPct", from: 0.05, to: 0.1 }, itemId: "assumption:operatingCashPct", at: at(5).toISOString() };
    const j5 = [...j4, lease];
    expect(desk(j5).st.edited.has("operatingCashPct")).toBe(true);
    const reset = resetStepEntry(j5, { reason: "Start step 4 again", now: at(6), base: REFERENCE_ASSUMPTIONS });
    const after = desk([...j5, reset]);
    expect(after.st.edited.size).toBe(0);
    expect(after.st.choices).toEqual([]);
    expect(after.r.current.nopat.topDownM).toBe(base.r.current.nopat.topDownM);
    expect(after.r.current.bs.noaM).toBe(base.r.current.bs.noaM);
    expect(() => resetStepEntry([...j5, reset], { reason: "x" })).toThrow(/Nothing to reset/);

    // Replay: the same journal folds to the same figures.
    const again = desk(JSON.parse(JSON.stringify([...j5, reset])));
    expect(again.r.current.bs.noaM).toBe(after.r.current.bs.noaM);

    // Undo still works on the latest change within 10 s.
    const u = undoReformulateEntry([...j5, reset], at(8));
    expect(u?.undoes).toBe(reset.id);
  });

  it("bulk confirmation: one entry with every line, marked bulk", () => {
    const { proposals } = desk([]);
    const e = bulkConfirmEntry(proposals.map((p) => p.choice), { reason: "Reviewed each line in the Notes", now: at(9) });
    expect(e).toMatchObject({ decision: "map_line_bulk", bulk: true, confirms: "ai" });
    expect(e.mappings!.length).toBe(proposals.length);
    expect(desk([e]).st.choices.length).toBe(proposals.length);
    expect(() => bulkConfirmEntry([], { reason: "x" })).toThrow(/No AI proposal/);
  });
});
