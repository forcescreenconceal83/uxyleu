import { describe, expect, it } from "vitest";
import type { ExtractedItem } from "./ai/verify";
import { UNDO_WINDOW_MS, carryOver, currentItem, decideEntry, itemState, reopenEntry, resetEntry, undoEntry } from "./decisions";
import { DecisionError, decide, logExplain, type JournalEntry } from "./journal";

const t0 = Date.parse("2026-10-21T10:00:00Z");
const at = (s: number) => new Date(t0 + s * 1000);

const make = (id: string, over: Partial<ExtractedItem> = {}): ExtractedItem => ({
  id,
  label: `Item ${id}`,
  category: "restructuring",
  amountAsPrinted: "252",
  unit: "millions",
  amountM: 252,
  negative: false,
  conversion: "252 M$",
  sourceType: "table-row",
  quote: `Restructuring, separation, and transition | 252 | ${id}`,
  blockIndex: 10,
  sectionId: "note-6",
  sectionTitle: "Note 6",
  page: "62",
  confidence: 0.9,
  rationale: "One-off.",
  status: "ai",
  flags: [],
  alsoFound: [],
  provider: "scaleway",
  model: "qwen3.6-35b-a3b",
  promptVersion: "extract.v4",
  chunkTokens: 60000,
  ...over,
});

const run = { promptVersion: "extract.v4", chunkTokens: 60000 };

describe("folding decisions from the journal", () => {
  const item = make("a");

  it("starts from the AI proposal (unverified when the quote was not found)", () => {
    expect(itemState(item, [])).toMatchObject({ status: "ai", amountM: 252, decided: false });
    expect(itemState(make("u", { blockIndex: null }), []).status).toBe("unverified");
  });

  it("accept, edit and reject set the status; an edit sets the amount", () => {
    const accept = decideEntry(item, [], "accept", { now: at(0) });
    expect(itemState(item, [accept])).toMatchObject({ status: "validated", decided: true });
    const edit = decideEntry(item, [], "modify", { reason: "Use Note 6", newAmountM: 250, now: at(0) });
    expect(itemState(item, [edit])).toMatchObject({ status: "validated", amountM: 250 });
    expect(decideEntry(item, [], "accept", { now: at(0) }).previousStatus).toBe("ai");
  });

  it("refuses to decide a decided item until the decision is changed", () => {
    const j = [decideEntry(item, [], "accept", { now: at(0) })];
    expect(() => decideEntry(item, j, "reject", { now: at(1) })).toThrow(DecisionError);
  });

  it("change decision: reopens with a reason, then the analyst decides again", () => {
    const j: JournalEntry[] = [decideEntry(item, [], "modify", { reason: "typo", newAmountM: 25.2, now: at(0) })];
    expect(() => reopenEntry(item, j, "  ", at(60))).toThrow(/why/);
    j.push(reopenEntry(item, j, "The AI amount was right", at(60)));
    expect(itemState(item, j)).toMatchObject({ status: "ai", amountM: 252, decided: false });
    j.push(decideEntry(item, j, "reject", { reason: "recurring", now: at(70) }));
    const s = itemState(item, j);
    expect(s.status).toBe("rejected");
    expect(s.history.map((h) => [h.entry.decision, h.from, h.to])).toEqual([
      ["modify", "ai", "validated"],
      ["reopen", "validated", "ai"],
      ["reject", "ai", "rejected"],
    ]);
  });

  it("an item that is not decided cannot be reopened", () => {
    expect(() => reopenEntry(item, [], "why", at(0))).toThrow(DecisionError);
  });
});

describe("undo", () => {
  const item = make("a");

  it("reverses the latest decision within 10 s", () => {
    const j = [decideEntry(item, [], "reject", { now: at(0) })];
    const undo = undoEntry(item, j, at(9))!;
    expect(undo).toMatchObject({ decision: "undo", undoes: j[0].id, previousStatus: "rejected" });
    expect(itemState(item, [...j, undo])).toMatchObject({ status: "ai", decided: false });
    expect(itemState(item, [...j, undo]).history[0].undone).toBe(true);
  });

  it("is refused after the window, or when nothing is left to undo", () => {
    const j = [decideEntry(item, [], "accept", { now: at(0) })];
    expect(undoEntry(item, j, new Date(t0 + UNDO_WINDOW_MS + 1))).toBeNull();
    const undone = [...j, undoEntry(item, j, at(5))!];
    expect(undoEntry(item, undone, at(6))).toBeNull();
    expect(undoEntry(item, [], at(0))).toBeNull();
  });

  it("can undo a change of decision", () => {
    const j: JournalEntry[] = [decideEntry(item, [], "accept", { now: at(0) })];
    j.push(reopenEntry(item, j, "second thoughts", at(100)));
    j.push(undoEntry(item, j, at(103))!);
    expect(itemState(item, j)).toMatchObject({ status: "validated", decided: true });
  });

  it("ignores explain entries when looking for the decision to undo", () => {
    const j: JournalEntry[] = [decideEntry(item, [], "accept", { now: at(0) })];
    j.push(logExplain(item, false, { promptVersion: "explain.v2", status: "verified", verificationRate: 1, unsupported: [], provider: "p", model: "m" }, true, at(2)));
    expect(undoEntry(item, j, at(4))?.undoes).toBe(j[0].id);
  });
});

describe("reset all decisions", () => {
  it("sets every item back to the AI proposal and keeps the history", () => {
    const a = make("a");
    const b = make("b", { blockIndex: null });
    const j: JournalEntry[] = [decideEntry(a, [], "accept", { now: at(0) }), decideEntry(b, [], "accept", { reason: "checked by hand", now: at(1) })];
    j.push(resetEntry(run, at(2)));
    expect(itemState(a, j)).toMatchObject({ status: "ai", decided: false });
    expect(itemState(b, j)).toMatchObject({ status: "unverified" });
    expect(itemState(a, j).history.map((h) => h.entry.decision)).toEqual(["accept", "reset"]);
    // Decisions after a reset count again.
    j.push(decideEntry(a, j, "reject", { now: at(3) }));
    expect(itemState(a, j).status).toBe("rejected");
  });
});

describe("re-run carry-over", () => {
  const prev = [make("a"), make("b", { amountM: 30, quote: "Settlement of $30 million" }), make("c", { amountM: 17, quote: "Verdict of $17 million" })];
  const journal: JournalEntry[] = [
    decideEntry(prev[0], [], "accept", { now: at(0) }),
    decideEntry(prev[1], [], "modify", { reason: "net of insurance", newAmountM: 28, now: at(1) }),
  ];

  it("carries each decision to the matching new item and marks the rest new", () => {
    const next = [
      make("a2", { quote: prev[0].quote.replace("|", " | ") }), // same quote after normalisation
      make("b2", { amountM: 30.04, quote: "Settlement of $30 million" }), // amount within 0.05
      make("d2", { amountM: 9, quote: "A new item" }),
    ];
    const r = carryOver(prev, journal, next, at(10));
    expect(r.entries.map((e) => [e.itemId, e.carried?.fromItemId, e.carried?.status, e.carried?.amountM])).toEqual([
      ["a2", "a", "validated", 252],
      ["b2", "b", "validated", 28],
    ]);
    expect(r.newSinceLastRun).toEqual(["d2"]);
    expect(r.dropped.map((d) => d.id)).toEqual(["c"]);
    const j = [...journal, ...r.entries];
    expect(itemState(next[1], j)).toMatchObject({ status: "validated", amountM: 28 });
    expect(itemState(next[2], j).status).toBe("ai");
  });

  it("treats a changed amount as a new item", () => {
    const r = carryOver(prev, journal, [make("b3", { amountM: 31, quote: "Settlement of $30 million" })], at(10));
    expect(r.entries).toEqual([]);
    expect(r.newSinceLastRun).toEqual(["b3"]);
  });

  it("adds nothing when the new item has the same id (the journal already applies)", () => {
    const r = carryOver(prev, journal, [make("a")], at(10));
    expect(r.entries).toEqual([]);
    expect(r.newSinceLastRun).toEqual([]);
  });
});

describe("older journals", () => {
  it("fold to the statuses that older runs stored on the items", () => {
    const original = make("a");
    const { entry, item: stored } = decide(original, "modify", { reason: "typo", newAmountM: 25.2, now: at(0) });
    // v1 runs saved the edited item; the journal still holds the AI amount.
    expect(currentItem(stored, [entry])).toMatchObject({ status: "validated", amountM: 25.2 });
    expect(itemState(stored, [entry, reopenEntry(stored, [entry], "back to AI", at(5))]).amountM).toBe(252);
  });
});

describe("the journal is append-only", () => {
  it("never shrinks and never changes an earlier entry, whatever the sequence of actions", () => {
    const items = [make("a"), make("b"), make("c", { blockIndex: null })];
    let seed = 7;
    const rand = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
    const journal: JournalEntry[] = [];
    for (let step = 0; step < 400; step++) {
      const before = structuredClone(journal);
      const item = items[Math.floor(rand() * items.length)];
      const now = at(step * 3);
      const pick = rand();
      try {
        let entry: JournalEntry | null = null;
        if (pick < 0.3) entry = decideEntry(item, journal, rand() < 0.5 ? "accept" : "reject", { reason: "checked", now });
        else if (pick < 0.45) entry = decideEntry(item, journal, "modify", { reason: "edit", newAmountM: Math.round(rand() * 100), now });
        else if (pick < 0.65) entry = reopenEntry(item, journal, "changed my mind", now);
        else if (pick < 0.85) entry = undoEntry(item, journal, now);
        else if (pick < 0.9) entry = resetEntry(run, now);
        else entry = logExplain(item, false, { promptVersion: "explain.v2", status: "verified", verificationRate: 1, unsupported: [], provider: "p", model: "m" }, true, now);
        if (entry) journal.push(entry);
      } catch (e) {
        if (!(e instanceof DecisionError)) throw e;
      }
      expect(journal.length).toBeGreaterThanOrEqual(before.length);
      expect(journal.slice(0, before.length)).toEqual(before);
      for (const it of items) {
        const s = itemState(it, journal);
        expect(s.decided).toBe(s.status === "validated" || s.status === "rejected");
      }
    }
    expect(new Set(journal.map((e) => e.decision)).size).toBeGreaterThanOrEqual(5);
  });
});
