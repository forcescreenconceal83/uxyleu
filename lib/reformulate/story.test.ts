// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it } from "vitest";
import { analystRun } from "../../test/demoRuns";
import aaplRun from "../../test/fixtures/demo-runs-v4/aapl-fy2024.json";
import nvdaRun from "../../test/fixtures/demo-runs-v4/nvda-fy2015.json";
import symcRun from "../../test/fixtures/demo-runs-v4/symc-fy2015.json";
import aapl from "../../test/fixtures/xbrl/aapl-fy2024.json";
import nvda from "../../test/fixtures/xbrl/nvda-fy2015.json";
import symc from "../../test/fixtures/xbrl/symc-fy2015.json";
import { changeEntry } from "../classify/decisions";
import { itemAdjustments, settledRowsFrom } from "../finance/adjustments";
import type { FactSet } from "../finance/facts";
import { computeReformulation } from "../finance/reformulation";
import type { StoredRun } from "../runFile";
import { REFERENCE_ASSUMPTIONS, reformulateState } from "./decisions";
import { big, groupOf, headline, sensitivities, shortName, stepReason, type StoryInput } from "./story";

// The demo runs with the items outside the reference set decided as an analyst would (test/demoRuns.ts).
const runOf = analystRun;
function story(run: StoredRun, facts: unknown): StoryInput {
  const st = reformulateState(run.journal, REFERENCE_ASSUMPTIONS);
  const rows = settledRowsFrom(run);
  return { facts: facts as FactSet, rows, assumptions: st.assumptions, choices: st.choices, r: computeReformulation(facts as FactSet, rows, st.assumptions, st.choices) };
}
function settleInventory(run: StoredRun) {
  const item = run.items.find((i) => i.label.includes("inventory provisions"))!;
  run.journal.push(changeEntry({ ...item, status: "validated" }, run.classifications![item.id], run.journal, { operating: "operating", recurring: "non-recurring", treatment: "add back to operating income" }, { reason: "test" }));
  return run;
}

describe("headline", () => {
  it("NVIDIA with 59.4 open: provisional, both outcomes (683.0 if added back, 633.3 if not)", () => {
    const h = headline(story(runOf(nvdaRun), nvda), "NVIDIA");
    expect(h.provisional).toBe(true);
    expect(h.reportedM).toBeCloseTo(758.989, 3);
    expect(h.nopatM).toBeCloseTo(633.3, 1);
    expect(h.open).toHaveLength(1);
    const o = h.open[0];
    expect(o).toMatchObject({ label: "Charges to cost of sales for inventory provisions", amountM: 59.4 });
    expect(o.outcomes.map((x) => x.treatment)).toEqual(["add back to operating income", "no adjustment"]);
    expect(o.outcomes[0].proposedBy).toEqual(["extraction"]);
    expect(o.outcomes[0].nopatM).toBeCloseTo(683.0, 1);
    expect(o.outcomes[1].nopatM).toBeCloseTo(633.3, 1);
    expect(h.range![0]).toBeCloseTo(633.3, 1);
    expect(h.range![1]).toBeCloseTo(683.0, 1);
    expect(h.banner).toBe("1 decision left before these numbers are final: Charges to cost of sales for inventory provisions (59.4 M$)");
    expect(h.rangeText).toBe("provisional: 633.3 – 683.0 depending on 1 decision");
  });

  it("settled: not provisional, and the sentence reads from the numbers", () => {
    const h = headline(story(settleInventory(runOf(nvdaRun)), nvda), "NVIDIA");
    expect(h.provisional).toBe(false);
    expect(h.banner).toBeNull();
    expect(h.rangeText).toBeNull();
    expect(h.sentence).toBe("NVIDIA's business earned 683.0 M$ after tax on 1,642.2 M$ of operating capital.");
  });

  it("large amounts read in B$ above 10,000 M$; NVIDIA stays in M$", () => {
    const h = headline(story(runOf(aaplRun), aapl), "Apple");
    // Includes the ASC 842 lease interest at the reference lease rate (5.07% × 11,676.0 M$).
    expect(h.sentence).toBe("Apple's business earned 104.2 B$ after tax on 38.9 B$ of operating capital.");
    expect(big(9_999.9)).toBe("9,999.9 M$");
    expect(big(10_000.1)).toBe("10.0 B$");
    expect(big(1_642.21)).toBe("1,642.2 M$");
  });

  it("company names in plain words", () => {
    expect(shortName("NVIDIA CORP", "NVDA")).toBe("NVIDIA");
    expect(shortName("SYMANTEC CORP", "GEN")).toBe("Symantec");
    expect(shortName("Apple Inc.", "AAPL")).toBe("Apple");
    expect(shortName("EXXON MOBIL CORP")).toBe("Exxon Mobil");
  });
});

describe("steps and assumptions", () => {
  it("every demo item gets a plain group and a short reason", () => {
    for (const [f, facts] of [[nvdaRun, nvda], [symcRun, symc], [aaplRun, aapl]] as const) {
      const { applied } = itemAdjustments(story(runOf(f), facts).rows);
      for (const a of applied) {
        const words = stepReason(a).split(/\s+/).length;
        expect(words, a.label).toBeGreaterThanOrEqual(3);
        expect(words, a.label).toBeLessThanOrEqual(8);
        expect(groupOf(a)).toBeTruthy();
      }
    }
    const { applied } = itemAdjustments(story(runOf(nvdaRun), nvda).rows);
    expect(groupOf(applied.find((a) => a.label.startsWith("Net gain"))!)).toBe("One-off gains removed");
    expect(groupOf(applied.find((a) => a.label.startsWith("Acquisition"))!)).toBe("One-off costs added back");
    const apple = itemAdjustments(story(runOf(aaplRun), aapl).rows).applied;
    expect(groupOf(apple.find((a) => a.kind === "tax")!)).toBe("Tax on operations");
  });

  // Tax-shield form (docs/decisions.md): reported tax stays as it is; the rate applies to the
  // non-operating items X (62.7 M$ for NVIDIA), so +1 point moves NOPAT by −0.01 × X.
  it("sensitivities: more tax lowers NOPAT through the non-operating items, more operating cash raises NOA", () => {
    const s = sensitivities(story(settleInventory(runOf(nvdaRun)), nvda));
    const tax = s.find((x) => x.key === "tax")!;
    expect(tax.dNopatM).toBeLessThan(0);
    expect(tax.dNopatM).toBeCloseTo(-(47.806 + 10.731 + 18.043 - 13.89) * 0.01, 3);
    expect(tax.text).toBe("+1 point of tax → NOPAT −0.6");
    expect(s.find((x) => x.key === "cash")!.dNoaM).toBeCloseTo(46.815, 2);
    expect(s.map((x) => x.key)).toEqual(["tax", "cash", "leaseRate", "years", "nonop"]);
    // ASC 842: the lease rate moves the interest inside rent (NOPAT only, not NOA).
    const aaplS = sensitivities(story(runOf(aaplRun), aapl));
    expect(aaplS.map((x) => x.key)).toEqual(["tax", "cash", "leaseRate", "nonop"]);
    expect(aaplS.find((x) => x.key === "leaseRate")!.dNoaM).toBe(0);
  });
});
