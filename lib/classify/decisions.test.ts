// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it } from "vitest";
import type { ExtractedItem } from "../ai/verify";
import { UNDO_WINDOW_MS, decideEntry, itemState } from "../decisions";
import { DecisionError, type JournalEntry } from "../journal";
import {
  DEFAULT_THRESHOLD,
  changeEntry,
  classifyState,
  confirmEntry,
  queueReasons,
  reopenClassification,
  resetClassifications,
  thresholdEntry,
  thresholdOf,
  undoClassification,
} from "./decisions";
import type { Classification } from "./verify";

const t0 = Date.parse("2026-10-25T10:00:00Z");
const at = (s: number) => new Date(t0 + s * 1000);

const item = (id: string): ExtractedItem => ({
  id,
  label: `Item ${id}`,
  category: "restructuring",
  amountAsPrinted: "18",
  unit: "millions",
  amountM: 18,
  negative: false,
  conversion: "18 M$",
  sourceType: "table-row",
  quote: `Restructuring | 18 | ${id}`,
  blockIndex: 3,
  sectionId: "note-5",
  sectionTitle: "Note 5",
  page: "60",
  confidence: 0.9,
  rationale: "",
  status: "validated",
  flags: [],
  alsoFound: [],
  provider: "scaleway",
  model: "qwen",
  promptVersion: "extract.v4",
  chunkTokens: 60000,
});

const cls = (itemId: string, over: Partial<Classification> = {}): Classification => ({
  itemId,
  operating: "operating",
  recurring: "non-recurring",
  treatment: "add back to operating income",
  ai: { operating: "operating", recurring: "non-recurring", treatment: "add back to operating income" },
  rule: null,
  effectOnNopat: "increase",
  effectOnInvestedCapital: "none",
  confidence: 0.9,
  rationale: "One-off.",
  supportingQuote: "q",
  quoteVerified: true,
  blockIndex: 3,
  page: "60",
  sectionId: "note-5",
  flags: [],
  amountM: 18,
  provider: "scaleway",
  model: "qwen",
  promptVersion: "classify.v1",
  usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
  contextTokens: 0,
  computedAt: "2026-10-25T09:00:00Z",
  ...over,
});

describe("the queue", () => {
  it("sends low confidence, rule overrides, unverified quotes and conflicts to “To decide”", () => {
    expect(queueReasons(cls("a"), 0.75)).toEqual([]);
    expect(queueReasons(cls("a", { confidence: 0.6 }), 0.75)).toEqual(["low_confidence"]);
    expect(queueReasons(cls("a", { rule: { id: "tax-item", reason: "", overrode: true } }), 0.75)).toEqual(["rule_override"]);
    expect(queueReasons(cls("a", { rule: { id: "lease-asc840", reason: "", overrode: false } }), 0.75)).toEqual([]);
    expect(queueReasons(cls("a", { quoteVerified: false, flags: ["treatment_conflict"] }), 0.75)).toEqual(["quote_not_found", "treatment_conflict"]);
  });

  it("the threshold defaults to 0.75 and changing it is journaled and re-partitions the queue", () => {
    const c = cls("a", { confidence: 0.8 });
    expect(thresholdOf([])).toBe(DEFAULT_THRESHOLD);
    expect(classifyState("a", c, []).status).toBe("ai");
    const j = [thresholdEntry(0.85, at(0))];
    expect(thresholdOf(j)).toBe(0.85);
    expect(classifyState("a", c, j).status).toBe("to_decide");
    expect(() => thresholdEntry(1.5)).toThrow(DecisionError);
    expect(classifyState("a", null, j).status).toBe("unclassified");
  });
});

describe("step 3 decisions", () => {
  const a = item("a");
  const c = cls("a");

  it("confirm, change (reason required, must differ), reopen", () => {
    const confirm = confirmEntry(a, c, [], { now: at(0) });
    expect(confirm).toMatchObject({ tool: "3-classify", decision: "accept" });
    expect(classifyState("a", c, [confirm])).toMatchObject({ status: "confirmed", decided: true, changed: false, bulk: false });
    expect(() => confirmEntry(a, c, [confirm])).toThrow(/already confirmed/);

    const decided = { operating: "non-operating" as const, recurring: "non-recurring" as const, treatment: "reclassify (e.g. tax, not operating)" as const };
    expect(() => changeEntry(a, c, [], decided, { reason: " " })).toThrow(/why/);
    expect(() => changeEntry(a, c, [], { ...c.ai }, { reason: "same" })).toThrow(/Confirm/);
    const change = changeEntry(a, c, [], decided, { reason: "It is a tax item", now: at(0) });
    expect(classifyState("a", c, [change])).toMatchObject({ status: "confirmed", changed: true, value: decided });

    const j: JournalEntry[] = [change];
    expect(() => reopenClassification(a, c, j, "")).toThrow(/why/);
    j.push(reopenClassification(a, c, j, "Check again", at(60)));
    expect(classifyState("a", c, j)).toMatchObject({ status: "ai", decided: false, value: c.ai });
    expect(classifyState("a", c, j).history.map((h) => [h.entry.decision, h.from, h.to])).toEqual([
      ["modify", "ai", "confirmed"],
      ["reopen", "confirmed", "ai"],
    ]);
  });

  it("an unverified supporting quote needs a note to confirm", () => {
    const u = cls("a", { quoteVerified: false });
    expect(() => confirmEntry(a, u, [])).toThrow(/note/);
    expect(confirmEntry(a, u, [], { reason: "Checked in Note 5" }).reason).toBe("Checked in Note 5");
  });

  it("undo within 10 s only", () => {
    const j = [confirmEntry(a, c, [], { now: at(0) })];
    const undo = undoClassification(a, c, j, at(5))!;
    expect(classifyState("a", c, [...j, undo]).status).toBe("ai");
    expect(undoClassification(a, c, j, new Date(t0 + UNDO_WINDOW_MS + 1))).toBeNull();
    expect(undoClassification(a, c, [...j, undo], at(6))).toBeNull();
  });

  it("reset puts every item back to the AI proposal", () => {
    const j = [confirmEntry(a, c, [], { now: at(0) }), resetClassifications(at(1))];
    expect(classifyState("a", c, j).status).toBe("ai");
  });

  it("never touches step 2: a step-3 confirm leaves the extraction decision as it was", () => {
    const extracted = { ...a, status: "ai" as const };
    const reject = decideEntry(extracted, [], "reject", { now: at(0) });
    const j = [reject, confirmEntry(a, c, [], { now: at(1) }), resetClassifications(at(2))];
    expect(itemState(extracted, j).status).toBe("rejected");
    expect(itemState(extracted, j).history).toHaveLength(1);
  });
});
