// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it } from "vitest";
import { analystRun, demoRun } from "../../test/demoRuns";
import aaplRun from "../../test/fixtures/demo-runs-v4/aapl-fy2024.json";
import nvdaRun from "../../test/fixtures/demo-runs-v4/nvda-fy2015.json";
import symcRun from "../../test/fixtures/demo-runs-v4/symc-fy2015.json";
import aapl from "../../test/fixtures/xbrl/aapl-fy2024.json";
import nvda from "../../test/fixtures/xbrl/nvda-fy2015.json";
import symc from "../../test/fixtures/xbrl/symc-fy2015.json";
import { changeEntry } from "../classify/decisions";
import type { ClassValue } from "../classify/rules";
import { decideEntry, reopenEntry } from "../decisions";
import { reopenItemEntries } from "../review";
import type { JournalEntry } from "../journal";
import { STEP4_REFERENCE } from "../reference/step4-reference";
import { REFERENCE_ASSUMPTIONS, reformulateState } from "../reformulate/decisions";
import type { RunFile, StoredRun } from "../runFile";
import { itemAdjustments, settledRowsFrom } from "./adjustments";
import type { FactSet } from "./facts";
import { checkReference, type ReferenceCheck } from "./referenceCheck";
import { computeReformulation } from "./reformulation";

// Step 4 on the demo runs (data/demo-runs, steps 2–3 decided as the group's
// reference item set) and the trimmed XBRL fixtures, against the figures the
// group computed outside the app. A gap is reported with its cause; the code
// is not tuned to the numbers.

const R = "Validation decision — to be redone by the group";
// The demo runs with the items outside the reference set decided as an analyst would (test/demoRuns.ts).
const runOf = analystRun;
const accessionOf = (f: unknown) => (f as RunFile).filing.accession;

/** The presenter settles NVIDIA's open item (inventory provisions, 59.4 M$) as an add-back. */
function settleInventory(run: StoredRun): StoredRun {
  const item = run.items.find((i) => i.label.includes("inventory provisions"))!;
  const value: ClassValue = { operating: "operating", recurring: "non-recurring", treatment: "add back to operating income" };
  run.journal.push(changeEntry({ ...item, status: "validated" }, run.classifications![item.id], run.journal, value, { reason: "Distorts gross margin: added back, as the group decided" }));
  return run;
}

function compute(run: StoredRun, facts: unknown) {
  const st = reformulateState(run.journal, REFERENCE_ASSUMPTIONS);
  return { st, r: computeReformulation(facts as FactSet, settledRowsFrom(run), st.assumptions, st.choices) };
}

const report = (c: ReferenceCheck) =>
  Object.values(c.badges)
    .filter((b) => !b!.ok)
    .map((b) => `${c.refKey} ${c.variant} ${b!.key}: ${b!.ours.toFixed(3)} vs ${b!.reference} (${((b!.relative ?? 0) * 100).toFixed(2)}%) — ${b!.causes.join("; ")}`);

describe("demo runs", () => {
  it("all three load; only the reference items are decided: every other item is left open for the analyst", () => {
    for (const f of [nvdaRun, symcRun, aaplRun]) expect(settledRowsFrom(demoRun(f)).length).toBeGreaterThan(0);
    const openLabels = (f: unknown) => settledRowsFrom(demoRun(f)).filter((r) => !r.state.decided).map((r) => r.item.label);
    // NVIDIA: the 59.4 reference item is the demo's open decision; the 3dfx legal expenses are not a reference item.
    expect(openLabels(nvdaRun)).toEqual(["Charges to cost of sales for inventory provisions", "Legal expenses for 3dfx litigation"]);
    expect(openLabels(symcRun)).toEqual(["Litigation accrual"]);
    // Apple has no reference set: nothing is decided by script.
    expect(openLabels(aaplRun)).toHaveLength(2);
    expect(demoRun(aaplRun).journal.filter((e: JournalEntry) => e.decision !== "explain")).toEqual([]);
  });

  it("every pre-filled step-3 and step-4 entry carries its reason", () => {
    for (const f of [nvdaRun, symcRun]) {
      const prefilled = demoRun(f).journal.filter((e: JournalEntry) => e.tool === "3-classify" || e.tool === "4-reformulate" || (e.decision === "accept" && e.at >= "2026-10-25T16:00:00.000Z"));
      expect(prefilled.length).toBeGreaterThan(0);
      for (const e of prefilled) expect(e.reason, `${e.tool} ${e.itemLabel}`).toBe(e.assumption?.key === "operatingCashPct" ? "Reference assumption" : R);
    }
    const symcCash = runOf(symcRun).journal.find((e: JournalEntry) => e.assumption?.key === "operatingCashPct");
    expect(symcCash?.assumption).toMatchObject({ from: 0.05, to: 0.02 });
    expect(runOf(symcRun).journal.some((e: JournalEntry) => e.decision === "confirm_step")).toBe(false);
  });

  it("NVIDIA FY2015: after the 59.4 item is settled as add back, every reference badge is ✓", () => {
    const { st, r } = compute(settleInventory(runOf(nvdaRun)), nvda);
    expect(r.items.notApplied).toEqual([]);
    expect(r.blocking).toEqual([]);
    const c = checkReference(accessionOf(nvdaRun), "current", r.current, r.items, st.assumptions)!;
    expect(c).toMatchObject({ refKey: "NVDA2015", variant: "adjusted" });
    expect(Object.keys(c.badges).length).toBeGreaterThanOrEqual(17);
    expect(report(c)).toEqual([]);
  });

  it("NVIDIA FY2015 before the item is settled: footnote items and NOPAT show a gap explained by that item", () => {
    const { st, r } = compute(runOf(nvdaRun), nvda);
    const c = checkReference(accessionOf(nvdaRun), "current", r.current, r.items, st.assumptions)!;
    expect(c.badges.footnote_items!.ok).toBe(false);
    expect(c.badges.footnote_items!.causes.join(" ")).toContain("Charges to cost of sales for inventory provisions");
    expect(r.items.notApplied.map((n) => n.reason)).toEqual(["to decide"]);
  });

  it("Symantec FY2015: every reference badge is ✓ as loaded", () => {
    const { st, r } = compute(runOf(symcRun), symc);
    expect(st.assumptions.operatingCashPct).toBe(0.02);
    const c = checkReference(accessionOf(symcRun), "current", r.current, r.items, st.assumptions)!;
    expect(report(c)).toEqual([]);
    // The reference books the restructuring line on the income statement: compared on the sum.
    expect(c.badges.footnote_items!.note).toContain("Compared on");
  });

  it("the basic variant matches for both companies, FY2015", () => {
    for (const [f, facts] of [[nvdaRun, nvda], [symcRun, symc]] as const) {
      const { st, r } = compute(runOf(f), facts);
      const c = checkReference(accessionOf(f), "current", r.basic.current, r.items, { ...st.assumptions, operatingCashPct: 0, nonOperatingOut: false })!;
      expect(c.variant).toBe("basic");
      expect(report(c)).toEqual([]);
    }
  });

  it("prior years (FY2014): gaps reported with their cause, not asserted", () => {
    const lines: string[] = [];
    for (const [f, facts] of [[nvdaRun, nvda], [symcRun, symc]] as const) {
      const { st, r } = compute(f === nvdaRun ? settleInventory(runOf(f)) : runOf(f), facts);
      const adj = checkReference(accessionOf(f), "prior", r.prior!, r.items, st.assumptions)!;
      const basic = checkReference(accessionOf(f), "prior", r.basic.prior!, r.items, { ...st.assumptions, operatingCashPct: 0, nonOperatingOut: false })!;
      expect(adj.skipped.map((s) => s.key)).toEqual(expect.arrayContaining(["footnote_items", "NOPAT"]));
      lines.push(...report(adj), ...report(basic));
    }
    // Known at the time of writing (docs/decisions.md): NVDA2014 net interest rounding;
    // Symantec FY2014 at 2% operating cash (the reference uses 5% for that year); a 13 M$ item in SYMC2014 net debt.
    console.log(lines.join("\n"));
    expect(lines.every((l) => !l.includes("undefined"))).toBe(true);
  });

  it("other companies have no reference: nothing is shown", () => {
    const { st, r } = compute(runOf(aaplRun), aapl);
    expect(checkReference(accessionOf(aaplRun), "current", r.current, r.items, st.assumptions)).toBeNull();
  });

  it("the reference file is unchanged", () => {
    expect(STEP4_REFERENCE.NVDA2015.adjusted.lease_PV).toBe(211.65);
    expect(STEP4_REFERENCE.SYMC2015.adjusted.NOPAT).toBe(1140.68);
  });
});

describe("item treatments", () => {
  const base = () => settleInventory(runOf(nvdaRun));
  const nopatWith = (run: StoredRun) => compute(run, nvda).r.current.nopat.topDownM;
  /** Change decision on an item, then accept it again with another treatment (the real builders). */
  const reclassify = (run: StoredRun, label: string, treatment: ClassValue["treatment"]) => {
    const item = run.items.find((i) => i.label.includes(label))!;
    const c = run.classifications![item.id];
    run.journal.push(...reopenItemEntries(item, c, run.journal, "test"));
    run.journal.push(decideEntry(item, run.journal, "accept", {}));
    run.journal.push(changeEntry({ ...item, status: "validated" }, c, run.journal, { operating: "non-operating", recurring: "non-recurring", treatment }, { reason: "test" }));
    return run;
  };

  it("add back raises NOPAT, remove lowers it, no adjustment leaves it", () => {
    const before = nopatWith(base());
    expect(nopatWith(reclassify(base(), "3dfx", "add back to operating income"))).toBeGreaterThan(before);
    expect(nopatWith(reclassify(base(), "3dfx", "remove from operating income"))).toBeLessThan(before);
    expect(nopatWith(reclassify(base(), "Acquisition-related", "no adjustment"))).toBeLessThan(before);
    expect(nopatWith(reclassify(base(), "Net gain on sale", "no adjustment"))).toBeGreaterThan(before);
  });

  it("a rejected or open item is excluded and listed as not applied", () => {
    const run = base();
    const item = run.items.find((i) => i.label.includes("Acquisition-related"))!;
    run.journal.push(reopenEntry(item, run.journal, "test"));
    const open = itemAdjustments(settledRowsFrom(run));
    expect(open.notApplied).toEqual([expect.objectContaining({ itemId: item.id, reason: "to decide" })]);
    expect(open.applied.some((a) => a.itemId === item.id)).toBe(false);
  });

  it("Apple FY2024: the State Aid tax charge changes the tax rate (15.8%), not operating income; ASC 842 capitalises nothing", () => {
    const { r } = compute(runOf(aaplRun), aapl);
    expect(r.items.reclassifiedTaxM).toBe(10200);
    expect(r.items.operatingM).toBe(0);
    expect(r.current.nopat.taxRate).toBeCloseTo(0.158, 3);
    expect(r.current.nopat.checkM).toBeCloseTo(0, 6);
    expect(r.current.lease).toMatchObject({ capitalised: false, pv: null });
    expect(r.current.lease.regime.regime).toBe("asc842");
    // The right-of-use asset stays in NOA; the lease liabilities are in net debt.
    expect(r.current.bs.debtM).toBeCloseTo(10912 + 9967 + 144 + 1488 + 85750 + 752 + 10046, 6);
    expect(r.current.bs.tieOut.ok).toBe(true);
  });
});
