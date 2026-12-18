// free signals: https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it } from "vitest";
import { analystRun } from "../../test/demoRuns";
import aaplRun from "../../test/fixtures/demo-runs-v4/aapl-fy2024.json";
import nvdaRun from "../../test/fixtures/demo-runs-v4/nvda-fy2015.json";
import aapl from "../../test/fixtures/xbrl/aapl-fy2024.json";
import nvda from "../../test/fixtures/xbrl/nvda-fy2015.json";
import sbux from "../../test/fixtures/xbrl/sbux-fy2024.json";
import { settledRowsFrom } from "../finance/adjustments";
import type { FactSet } from "../finance/facts";
import { computeReformulation } from "../finance/reformulation";
import type { StoredRun } from "../runFile";
import { assumptionBoxes } from "./boxes";
import { REFERENCE_ASSUMPTIONS, assumptionEntry, reformulateState } from "./decisions";
import { dataDefaults } from "./defaults";

// The demo runs with the items outside the reference set decided as an analyst would (test/demoRuns.ts).
const runOf = analystRun;
function boxesOf(run: StoredRun, facts: unknown) {
  const set = facts as FactSet;
  const rows = settledRowsFrom(run);
  const probe = computeReformulation(set, rows, REFERENCE_ASSUMPTIONS);
  const d = dataDefaults({ facts: set, current: probe.current.statements, prior: probe.prior?.statements ?? null, regime: probe.current.lease.regime.regime, capitalise: !!probe.items.capitalise, fred: null });
  const st = reformulateState(run.journal, d.assumptions);
  const r = computeReformulation(set, rows, st.assumptions, st.choices);
  const reasons: Record<string, string> = {};
  for (const h of st.history) if (!h.undone && h.entry.assumption) reasons[h.entry.assumption.key] = h.entry.reason ?? "";
  return { boxes: assumptionBoxes(r, st.assumptions, d, st.edited, reasons), d };
}

describe("assumption boxes", () => {
  it("NVIDIA FY2015: five boxes, the defaults with their sources", () => {
    const { boxes } = boxesOf(runOf(nvdaRun), nvda);
    expect(boxes.map((b) => b.key)).toEqual(["taxMode", "operatingCashPct", "nonOperatingOut", "leaseRate", "thereafterYears"]);
    expect(boxes.map((b) => b.pill)).toEqual(["from the 10-K", "Mauboussin & Callahan, 2022", "Mauboussin & Callahan, 2022", "from the 10-K · pre-tax cost of debt (Damodaran)", "from the 10-K · implied"]);
    expect(boxes.find((b) => b.key === "leaseRate")!.value).toBe("3.32%");
    expect(boxes.find((b) => b.key === "thereafterYears")).toMatchObject({ value: "3 yrs", sub: "27.5 M$ spread" });
    expect(boxes.every((b) => !b.edited)).toBe(true);
    for (const b of boxes) expect(b.line.split(/\s+/).length, b.key).toBeLessThanOrEqual(8);
  });

  it("Apple FY2024 (ASC 842): one lease-interest rate box; no disclosed rate, no interest expense → the 10-year Treasury", () => {
    const { boxes } = boxesOf(runOf(aaplRun), aapl);
    expect(boxes.map((b) => b.key)).toEqual(["taxMode", "operatingCashPct", "nonOperatingOut", "leaseRate"]);
    expect(boxes.at(-1)).toMatchObject({ name: "Lease interest rate", value: "3.75%", sub: "437.8 M$ added back", line: "Interest inside rent, added back.", pill: "Mauboussin & Callahan, 2022" });
  });

  it("Starbucks FY2024 (ASC 842): the disclosed lease rate, the interest added back, Mauboussin & Callahan", () => {
    const { boxes } = boxesOf({ items: [], journal: [] } as unknown as StoredRun, sbux);
    expect(boxes.at(-1)).toMatchObject({ key: "leaseRate", value: "3.40%", sub: "330.4 M$ added back", pill: "Mauboussin & Callahan, 2022" });
  });

  it("Apply: one journal entry; the box turns 'changed by analyst · <reason>'", () => {
    const run = runOf(nvdaRun);
    const { d } = boxesOf(run, nvda);
    const e = assumptionEntry(run.journal, "leaseRate", 0.05, { reason: "Group's borrowing rate", base: d.assumptions });
    run.journal.push(e);
    const { boxes } = boxesOf(run, nvda);
    expect(boxes.find((b) => b.key === "leaseRate")).toMatchObject({ value: "5.00%", edited: true, pill: "changed by analyst · Group's borrowing rate" });
    expect(run.journal.filter((x) => x.tool === "4-reformulate" && x.decision === "set_assumption")).toHaveLength(1);
  });
});
