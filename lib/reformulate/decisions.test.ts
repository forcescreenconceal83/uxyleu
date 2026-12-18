// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it } from "vitest";
import nvdaRun from "../../test/fixtures/demo-runs-v4/nvda-fy2015.json";
import nvda from "../../test/fixtures/xbrl/nvda-fy2015.json";
import { settledRowsFrom } from "../finance/adjustments";
import type { FactSet } from "../finance/facts";
import { computeReformulation } from "../finance/reformulation";
import { DecisionError, type JournalEntry } from "../journal";
import type { RunFile, StoredRun } from "../runFile";
import { parseRunFile } from "../runFile";
import { REFERENCE_ASSUMPTIONS, assumptionEntry, confirmStepEntry, mappingEntry, reformulateState, reopenStepEntry, undoReformulateEntry } from "./decisions";

const T0 = new Date("2026-10-25T17:00:00.000Z");
const later = (s: number) => new Date(T0.getTime() + s * 1000);
const run = () => structuredClone((nvdaRun as unknown as RunFile).run) as StoredRun;
const nopatOf = (r: StoredRun) => {
  const st = reformulateState(r.journal);
  return computeReformulation(nvda as FactSet, settledRowsFrom(r), st.assumptions, st.choices).current.nopat.topDownM;
};

describe("step 4 journal", () => {
  it("folds over a base: the reference assumptions unless the desk passes the data-driven defaults", () => {
    const base = { ...REFERENCE_ASSUMPTIONS, leaseRate: 0.0332, thereafterYears: 4 };
    expect(reformulateState([], base).assumptions).toEqual(base);
    const e = assumptionEntry([], "leaseRate", 0.04, { reason: "x", base });
    expect(e.assumption).toMatchObject({ from: 0.0332, to: 0.04 });
    expect(reformulateState([e], base).assumptions).toMatchObject({ leaseRate: 0.04, thereafterYears: 4 });
  });

  it("starts from the reference assumptions", () => {
    expect(reformulateState([]).assumptions).toEqual(REFERENCE_ASSUMPTIONS);
    expect(REFERENCE_ASSUMPTIONS).toMatchObject({ taxMode: "effective", operatingCashPct: 0.05, leaseRate: 0.0507, thereafterYears: 3 });
  });

  it("an assumption change is logged with its reason, tool 4-reformulate, from → to", () => {
    const e = assumptionEntry([], "leaseRate", 0.06, { reason: "Group's borrowing rate", now: T0 });
    expect(e).toMatchObject({ tool: "4-reformulate", decision: "set_assumption", reason: "Group's borrowing rate", assumption: { key: "leaseRate", from: 0.0507, to: 0.06 } });
    expect(reformulateState([e]).assumptions.leaseRate).toBe(0.06);
    expect(reformulateState([e]).edited.has("leaseRate")).toBe(true);
  });

  it("every change needs a reason and a valid value", () => {
    expect(() => assumptionEntry([], "leaseRate", 0.06, { reason: " " })).toThrow(DecisionError);
    expect(() => assumptionEntry([], "operatingCashPct", 1.5, { reason: "x" })).toThrow(DecisionError);
    expect(() => assumptionEntry([], "thereafterYears", 2.5, { reason: "x" })).toThrow(DecisionError);
    expect(() => assumptionEntry([], "leaseRate", 0.0507, { reason: "x" })).toThrow("already the value");
    expect(() => mappingEntry({ kind: "residual", period: "current", section: "ca", side: "operating" }, "x", {})).toThrow(DecisionError);
  });

  it("undo restores the previous value within 10 s, not after", () => {
    const e = assumptionEntry([], "operatingCashPct", 0.02, { reason: "test", now: T0 });
    const u = undoReformulateEntry([e], later(5))!;
    expect(u).toMatchObject({ decision: "undo", undoes: e.id });
    expect(reformulateState([e, u]).assumptions.operatingCashPct).toBe(0.05);
    expect(undoReformulateEntry([e], later(11))).toBeNull();
  });

  it("a reload replays the journal to the same NOPAT", () => {
    const r = run();
    const before = nopatOf(r);
    const j: JournalEntry[] = r.journal;
    j.push(assumptionEntry(j, "taxMode", "statutory", { reason: "Compare with the statutory rate", now: T0 }));
    j.push(assumptionEntry(j, "leaseRate", 0.06, { reason: "test", now: later(1) }));
    const after = nopatOf(r);
    expect(after).not.toBeCloseTo(before, 3);
    // Export → import (the run file), then fold again.
    const reloaded = parseRunFile(JSON.stringify({ ...(nvdaRun as unknown as RunFile), run: r })).run;
    expect(nopatOf(reloaded)).toBe(after);
    // Undo the last change: the lease rate goes back, the tax mode stays.
    j.push(undoReformulateEntry(j, later(3))!);
    expect(reformulateState(j).assumptions).toMatchObject({ taxMode: "statutory", leaseRate: 0.0507 });
  });

  it("confirm keeps the figures; change decision needs a reason; open questions block the confirmation", () => {
    expect(() => confirmStepEntry([], { nopatM: 1 }, { open: ["Revenue: no tag found"] })).toThrow("Settle first");
    const c = confirmStepEntry([], { nopatM: 683 }, { now: T0 });
    expect(c).toMatchObject({ decision: "confirm_step", snapshot: { nopatM: 683 } });
    expect(reformulateState([c]).confirmed).toBe(true);
    expect(() => reopenStepEntry([c], "")).toThrow(DecisionError);
    const o = reopenStepEntry([c], "New lease rate", later(20));
    expect(reformulateState([c, o]).confirmed).toBe(false);
  });

  it("a mapping choice is folded by its key; the latest wins", () => {
    const a = mappingEntry({ kind: "residual", period: "current", section: "ca", side: "operating" }, "Unclassified current assets", { reason: "Deferred commissions", now: T0 });
    const b = mappingEntry({ kind: "residual", period: "current", section: "ca", side: "financial" }, "Unclassified current assets", { reason: "Restricted cash", now: later(1) });
    expect(reformulateState([a, b]).choices).toEqual([b.mapping]);
  });
});

describe("assumption text", () => {
  it("reads as the analyst sees it", async () => {
    const { formatAssumption } = await import("./decisions");
    expect(formatAssumption("leaseRate", 0.0507)).toBe("5.07%");
    expect(formatAssumption("operatingCashPct", 0.1)).toBe("10%");
    expect(formatAssumption("taxMode", "statutory")).toBe("statutory rate");
    expect(formatAssumption("thereafterYears", 3)).toBe("3 years");
  });
});
