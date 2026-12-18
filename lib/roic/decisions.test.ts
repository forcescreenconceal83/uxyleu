// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it } from "vitest";
import { DecisionError, type JournalEntry } from "../journal";
import { reformulateState } from "../reformulate/decisions";
import { roicAssumptionEntry, roicConfirmEntry, roicConfirmedInJournal, roicOpen, roicReopenEntry, roicResetEntry, roicRevertEntry, roicState, roicUndoEntry } from "./decisions";
import type { RoicAssumptions } from "./wacc";

const base: RoicAssumptions = { riskFree: 0.0182, erp: 0.0578, industry: null, unleveredBeta: null, costOfDebt: 0.0332, marginalTaxRate: 0.35, equityBasis: "public float", balanceBasis: "ending" };
const t0 = new Date("2026-10-27T10:00:00Z");
const later = (s: number) => new Date(t0.getTime() + s * 1000);

describe("step-5 journal", () => {
  it("an input change needs a reason and is folded over the defaults", () => {
    expect(() => roicAssumptionEntry([], "erp", 0.05, { base })).toThrow(DecisionError);
    const e = roicAssumptionEntry([], "erp", 0.05, { reason: "Use the trailing 12-month premium", base, now: t0 });
    expect(e).toMatchObject({ tool: "5-roic", decision: "set_assumption", itemId: "assumption:erp", itemLabel: "Equity risk premium", assumption: { key: "erp", from: 0.0578, to: 0.05 }, promptVersion: "roic.v1" });
    const st = roicState([e], base);
    expect(st.assumptions.erp).toBe(0.05);
    expect([...st.edited]).toEqual(["erp"]);
  });

  it("the industry choice is journaled and checked against Damodaran's list", () => {
    const list = ["Semiconductor", "Computer Services"];
    expect(() => roicAssumptionEntry([], "industry", "Chips", { reason: "x", base, industries: list })).toThrow("Choose an industry");
    const e = roicAssumptionEntry([], "industry", "Computer Services", { reason: "IT services are most of revenue", base, industries: list, now: t0 });
    expect(roicState([e], base).assumptions.industry).toBe("Computer Services");
    expect(roicOpen(base)).toContain("Needs choice: industry");
    expect(roicOpen(roicState([e], base).assumptions)).toEqual([]);
  });

  it("out-of-range values and no-op changes are refused", () => {
    expect(() => roicAssumptionEntry([], "riskFree", 0.5, { reason: "x", base })).toThrow("between");
    expect(() => roicAssumptionEntry([], "balanceBasis", "median" as never, { reason: "x", base })).toThrow("ending or average");
    expect(() => roicAssumptionEntry([], "erp", 0.0578, { reason: "x", base })).toThrow("already the value");
  });

  it("revert, undo within 10 s, reset, confirm and reopen are new entries", () => {
    const j: JournalEntry[] = [roicAssumptionEntry([], "balanceBasis", "average", { reason: "Growing company", base, now: t0 })];
    expect(roicUndoEntry(j, base, later(11))).toBeNull();
    const undo = roicUndoEntry(j, base, later(5))!;
    expect(roicState([...j, undo], base).assumptions.balanceBasis).toBe("ending");

    j.push(roicRevertEntry(j, "balanceBasis", { reason: "Back to the reference method", base, now: later(20) }));
    expect(roicState(j, base).assumptions.balanceBasis).toBe("ending");
    expect(() => roicRevertEntry(j, "balanceBasis", { reason: "x", base })).toThrow("already the default");

    expect(() => roicConfirmEntry(j, {}, { base, open: ["Needs choice: industry"] })).toThrow("Settle first");
    j.push(roicConfirmEntry(j, { ROIC: 0.416, WACC: 0.085 }, { base, now: later(30) }));
    expect(roicState(j, base).confirmed).toBe(true);
    j.push(roicReopenEntry(j, "New FRED value", { base, now: later(40) }));
    expect(roicState(j, base).confirmed).toBe(false);

    j.push(roicAssumptionEntry(j, "erp", 0.05, { reason: "x", base, now: later(50) }));
    j.push(roicResetEntry(j, { reason: "Start over", base, now: later(60) }));
    expect(roicState(j, base)).toMatchObject({ assumptions: base, confirmed: false });
    expect(roicState(j, base).history).toHaveLength(j.length);
  });

  it("step 4 ignores step-5 entries", () => {
    const e = roicAssumptionEntry([], "erp", 0.05, { reason: "x", base, now: t0 });
    expect(reformulateState([e]).edited.size).toBe(0);
  });
});

describe("step order", () => {
  it("roicConfirmedInJournal: confirm, undo, reopen and reset, without the defaults", () => {
    const c = roicConfirmEntry([], { ROIC: 0.4 }, { base, now: t0 });
    expect(roicConfirmedInJournal([c])).toBe(true);
    expect(roicConfirmedInJournal([c, roicUndoEntry([c], base, later(2))!])).toBe(false);
    expect(roicConfirmedInJournal([c, roicReopenEntry([c], "New rate", { base, now: later(20) })])).toBe(false);
    expect(roicConfirmedInJournal([])).toBe(false);
  });
});
