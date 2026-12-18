// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
// The demo runs in data/demo-runs, as the presentation laptop loads them ("Import runs" on /evaluate):
// read with the prompt in force, only the group's reference items decided, every other item open for
// the analyst (CLAUDE.md §7b). The formula tests use frozen copies (test/fixtures/demo-runs-v4).
import { describe, expect, it } from "vitest";
import aapl from "../data/demo-runs/aapl-fy2024.json";
import abnb from "../data/demo-runs/abnb-fy2023.json";
import nvda from "../data/demo-runs/nvda-fy2015.json";
import symc from "../data/demo-runs/symc-fy2015.json";
import { PROMPT_VERSION } from "./ai/prompts/current";
import { settledRowsFrom } from "./finance/adjustments";
import { parseRunFile, type RunFile } from "./runFile";

const runOf = (f: unknown) => parseRunFile(JSON.stringify(f)).run;
const rows = (f: unknown) => settledRowsFrom(runOf(f));
const decided = (f: unknown) => rows(f).filter((r) => r.state.decided).map((r) => r.item.amountAsPrinted);

describe("demo runs", () => {
  it("all four load, read with the extraction prompt in force", () => {
    for (const f of [nvda, symc, aapl, abnb]) {
      expect(runOf(f).promptVersion).toBe(PROMPT_VERSION);
      expect((f as unknown as RunFile).filing.accession).toMatch(/^\d{10}-\d{2}-\d{6}$/);
    }
  });

  it("NVIDIA FY2015: the five reference items, inventory provisions 59.4 still to decide in step 3", () => {
    const r = rows(nvda);
    expect(r.map((x) => x.item.amountM).sort((a, b) => a! - b!)).toEqual([16.549, 32.4, 37.355, 59.4, 241.311]);
    const inv = r.find((x) => x.item.amountM === 59.4)!;
    expect(inv.state.status).toBe("to_decide");
    expect(r.filter((x) => x !== inv).every((x) => x.state.decided)).toBe(true);
  });

  it("Symantec FY2015: the two reference items decided; litigation and the tax settlement left open", () => {
    expect(decided(symc).sort()).toEqual(["252", "442"]);
    expect(rows(symc).filter((r) => !r.state.decided)).toHaveLength(3);
  });

  it("Apple FY2024 and Airbnb FY2023 (no reference set): nothing decided by script", () => {
    for (const f of [aapl, abnb]) {
      expect(decided(f)).toEqual([]);
      expect(runOf(f).journal.filter((e) => e.decision !== "explain" && e.tool !== "4-reformulate")).toEqual([]);
    }
    // The one-off tax items are found by the v5 category.
    expect(rows(aapl).some((r) => r.item.category === "tax_item")).toBe(true);
    expect(rows(abnb).find((r) => r.item.category === "tax_item")!.item.label).toMatch(/valuation allowance/i);
  });
});
