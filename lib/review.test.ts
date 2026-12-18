// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it } from "vitest";
import type { ExtractedItem } from "./ai/verify";
import { changeEntry, thresholdEntry } from "./classify/decisions";
import type { Classification } from "./classify/verify";
import { UNDO_WINDOW_MS, decideEntry } from "./decisions";
import { DecisionError, type JournalEntry } from "./journal";
import {
  acceptBothEntries,
  bulkAcceptEntries,
  disagreement,
  rejectItemEntries,
  reopenItemEntries,
  reviewReasons,
  reviewState,
  stepFourUnlocked,
  undoItemEntries,
} from "./review";

const t0 = Date.parse("2026-10-25T10:00:00Z");
const at = (s: number) => new Date(t0 + s * 1000);
const T = 0.75;

const item = (id: string, over: Partial<ExtractedItem> = {}): ExtractedItem => ({
  id,
  label: `Item ${id}`,
  category: "restructuring",
  amountAsPrinted: "252",
  unit: "millions",
  amountM: 252,
  negative: false,
  conversion: "252 M$",
  sourceType: "table-row",
  quote: `Restructuring | 252 | ${id}`,
  blockIndex: 10,
  sectionId: "note-6",
  sectionTitle: "Note 6",
  page: "62",
  confidence: 0.95,
  rationale: "One-off.",
  proposedAdjustment: "add back to operating income",
  status: "ai",
  flags: [],
  alsoFound: [],
  provider: "scaleway",
  model: "qwen",
  promptVersion: "extract.v4",
  chunkTokens: 60000,
  ...over,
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
  confidence: 0.95,
  rationale: "One-off.",
  supportingQuote: "q",
  quoteVerified: true,
  blockIndex: 10,
  page: "62",
  sectionId: "note-6",
  flags: [],
  amountM: 252,
  provider: "scaleway",
  model: "qwen",
  promptVersion: "classify.v1",
  usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
  contextTokens: 0,
  computedAt: "2026-10-25T09:00:00Z",
  ...over,
});

describe("why an item is sent to review (code signals, not only the model's confidence)", () => {
  it("nothing to flag: Proposed by AI", () => {
    expect(reviewReasons(item("a"), cls("a"), T)).toEqual([]);
    expect(reviewState(item("a"), cls("a"), [], T).status).toBe("ai");
  });

  it("extraction and classification disagree (NVIDIA FY2015 inventory: add back vs operating, recurring, no adjustment)", () => {
    const i = item("inv", { category: "inventory_writedown" });
    const c = cls("inv", { recurring: "recurring", treatment: "no adjustment" });
    expect(disagreement(i, c)).toEqual({ extraction: "add back to operating income", classification: "no adjustment" });
    expect(reviewReasons(i, c, T)).toEqual(["disagreement", "ambiguous_category"]);
    expect(reviewState(i, c, [], T).status).toBe("to_decide");
    // Same treatment under the classifier's longer name: no disagreement.
    expect(disagreement(item("l", { proposedAdjustment: "capitalise as asset and debt" }), cls("l", { treatment: "capitalise as asset and debt (pre-ASC 842)" }))).toBeNull();
  });

  it("each signal on its own", () => {
    expect(reviewReasons(item("a"), cls("a", { rule: { id: "tax-item", reason: "", overrode: true } }), T)).toEqual(["rule_override"]);
    expect(reviewReasons(item("a", { blockIndex: null }), null, T)).toEqual(["quote_not_found"]);
    expect(reviewReasons(item("a"), cls("a", { quoteVerified: false }), T)).toEqual(["supporting_quote_not_found"]);
    expect(reviewReasons(item("a", { flags: ["unit_conflict"] }), cls("a"), T)).toEqual(["extraction_check"]);
    expect(reviewReasons(item("a", { flags: ["block_id_corrected"] }), cls("a"), T)).toEqual([]);
    expect(reviewReasons(item("a"), cls("a", { flags: ["treatment_conflict"] }), T)).toEqual(["treatment_conflict"]);
    for (const category of ["litigation", "acquisition_costs", "other", "inventory_recovery"] as const) expect(reviewReasons(item("a", { category }), cls("a"), T)).toEqual(["ambiguous_category"]);
    expect(reviewReasons(item("a"), cls("a"), T, { status: "partly unverified" })).toEqual(["explanation_check"]);
    expect(reviewReasons(item("a"), cls("a"), T, { status: "verified" })).toEqual([]);
    expect(reviewReasons(item("a", { confidence: 0.5 }), cls("a", { confidence: 0.6 }), T)).toEqual(["extraction_low_confidence", "classification_low_confidence"]);
  });

  it("the threshold still applies to both parts and is read from the journal", () => {
    const j = [thresholdEntry(0.97, at(0))];
    expect(reviewState(item("a"), cls("a"), j, 0.97).reasons).toEqual(["extraction_low_confidence", "classification_low_confidence"]);
  });

  it("an item not classified yet waits for the AI", () => {
    expect(reviewState(item("a"), null, [], T).status).toBe("classifying");
  });
});

describe("one review, two journal entries", () => {
  const a = item("a");
  const c = cls("a");

  it("“Accept both” writes one 2-extract and one 3-classify entry and settles the item", () => {
    const entries = acceptBothEntries(a, c, [], { now: at(0) });
    expect(entries.map((e) => [e.tool, e.decision])).toEqual([
      ["2-extract", "accept"],
      ["3-classify", "accept"],
    ]);
    expect(new Set(entries.map((e) => e.id)).size).toBe(2);
    const s = reviewState(a, c, entries, T);
    expect(s).toMatchObject({ status: "accepted", decided: true, bulk: false });
    expect(() => acceptBothEntries(a, c, entries)).toThrow(/already accepted/);
  });

  it("after an amount edit only the classification is left: “Accept both” writes that one", () => {
    const edit = decideEntry(a, [], "modify", { reason: "Note 6 total", newAmountM: 250, now: at(0) });
    const s = reviewState(a, c, [edit], T);
    expect(s).toMatchObject({ status: "ai", decided: false });
    expect(s.extract.amountM).toBe(250);
    expect(acceptBothEntries(a, c, [edit], { now: at(1) }).map((e) => e.tool)).toEqual(["3-classify"]);
  });

  it("“Change classification” then “Accept both” keeps the analyst's classification", () => {
    const decided = { operating: "non-operating" as const, recurring: "non-recurring" as const, treatment: "reclassify (e.g. tax, not operating)" as const };
    const j: JournalEntry[] = [changeEntry(a, c, [], decided, { reason: "Tax item", now: at(0) })];
    j.push(...acceptBothEntries(a, c, j, { now: at(1) }));
    expect(j.map((e) => [e.tool, e.decision])).toEqual([
      ["3-classify", "modify"],
      ["2-extract", "accept"],
    ]);
    expect(reviewState(a, c, j, T)).toMatchObject({ status: "accepted" });
    expect(reviewState(a, c, j, T).classify.value).toEqual(decided);
  });

  it("refuses to accept before the classification exists, or a quote not found without a note", () => {
    expect(() => acceptBothEntries(a, null, [])).toThrow(/not ready/);
    const u = item("u", { blockIndex: null });
    expect(() => acceptBothEntries(u, null, [])).toThrow(DecisionError);
    // Not classifiable: accepting the extraction (with a note) settles it.
    const j = acceptBothEntries(u, null, [], { reason: "Found it on p.12 by hand", now: at(0) });
    expect(j.map((e) => e.tool)).toEqual(["2-extract"]);
    expect(reviewState(u, null, j, T)).toMatchObject({ status: "accepted", classifiable: false });
  });

  it("“Reject item” rejects the extraction and drops its classification", () => {
    const j = rejectItemEntries(a, [], { reason: "Recurring", now: at(0) });
    expect(j.map((e) => [e.tool, e.decision])).toEqual([["2-extract", "reject"]]);
    expect(reviewState(a, c, j, T)).toMatchObject({ status: "rejected", decided: true });
    expect(() => acceptBothEntries(a, c, j)).toThrow(/rejected/);
  });

  it("“Change decision” reopens both parts with one reason; Undo reverses the whole last action", () => {
    const j: JournalEntry[] = acceptBothEntries(a, c, [], { now: at(0) });
    const undo = undoItemEntries(a, c, j, j.map((e) => e.id), at(5));
    expect(undo.map((e) => [e.tool, e.decision])).toEqual([
      ["2-extract", "undo"],
      ["3-classify", "undo"],
    ]);
    expect(reviewState(a, c, [...j, ...undo], T).status).toBe("ai");
    expect(undoItemEntries(a, c, j, j.map((e) => e.id), new Date(t0 + UNDO_WINDOW_MS + 1))).toEqual([]);

    expect(() => reopenItemEntries(a, c, j, " ")).toThrow(/why/);
    const reopen = reopenItemEntries(a, c, j, "Check the Note again", at(60));
    expect(reopen.map((e) => [e.tool, e.decision])).toEqual([
      ["2-extract", "reopen"],
      ["3-classify", "reopen"],
    ]);
    expect(reviewState(a, c, [...j, ...reopen], T).status).toBe("ai");
    expect(() => reopenItemEntries(a, c, [], "why")).toThrow(/Nothing is decided/);
  });
});

describe("Confirm all and step 4", () => {
  const items = [item("a"), item("b", { category: "litigation" }), item("c")];
  const cs: Record<string, Classification> = { a: cls("a"), b: cls("b"), c: cls("c") };
  const rows = (j: JournalEntry[]) => items.map((i) => ({ item: i, c: cs[i.id], state: reviewState(i, cs[i.id], j, T) }));

  it("needs the “I reviewed” tick; both parts of each “Proposed by AI” item, every entry marked bulk", () => {
    expect(() => bulkAcceptEntries(rows([]), [], { reviewed: false })).toThrow(/reviewed these 2 items/);
    const j = bulkAcceptEntries(rows([]), [], { reviewed: true, now: at(0) });
    expect(j.map((e) => [e.itemId, e.tool, e.bulk])).toEqual([
      ["a", "2-extract", true],
      ["a", "3-classify", true],
      ["c", "2-extract", true],
      ["c", "3-classify", true],
    ]);
    expect(j.every((e) => e.reason === "Bulk confirmation: 2 items reviewed together")).toBe(true);
    expect(reviewState(items[0], cs.a, j, T)).toMatchObject({ status: "accepted", bulk: true });
    expect(stepFourUnlocked(rows(j).map((r) => r.state))).toBe(false); // "b" (litigation) waits in To decide
    const all = [...j, ...rejectItemEntries(items[1], j, { now: at(1) })];
    expect(stepFourUnlocked(rows(all).map((r) => r.state))).toBe(true);
    const allRejected = items.flatMap((i) => rejectItemEntries(i, [], { now: at(2) }));
    expect(stepFourUnlocked(rows(allRejected).map((r) => r.state))).toBe(false);
  });
});
