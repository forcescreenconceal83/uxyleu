import { describe, expect, it, vi } from "vitest";
import aaplRun from "../../test/fixtures/demo-runs-v4/aapl-fy2024.json";
import aapl from "../../test/fixtures/xbrl/aapl-fy2024.json";
import { analystRun } from "../../test/demoRuns";
import { settledRowsFrom } from "../finance/adjustments";
import type { FactSet } from "../finance/facts";
import { computeReformulation } from "../finance/reformulation";
import { REFERENCE_ASSUMPTIONS } from "./decisions";
import { dataDefaults } from "./defaults";

// A fiscal-year end the DGS10 snapshot does not hold, and FRED not answering: "rate needed".
vi.mock("../roic/market", async (orig) => ({ ...(await orig<typeof import("../roic/market")>()), dgs10Snapshot: () => null }));

describe("no market rate at all", () => {
  it("Apple FY2024 (ASC 842): no disclosed lease rate, no interest expense, no FRED, no stored value → rate needed, blocks", () => {
    const set = aapl as unknown as FactSet;
    const probe = computeReformulation(set, settledRowsFrom(analystRun(aaplRun)), REFERENCE_ASSUMPTIONS);
    const d = dataDefaults({ facts: set, current: probe.current.statements, prior: probe.prior?.statements ?? null, regime: "asc842", capitalise: false, fred: null });
    expect(d).toMatchObject({ leaseRateNeeded: true, wantsFred: true, assumptions: { leaseRate: 0 } });
    expect(d.meta.leaseRate).toMatchObject({ pill: "rate needed", sourceId: "mauboussin2022", calc: "no rate available" });
  });
});
