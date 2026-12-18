// free signals: https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it } from "vitest";
import type { ExtractedItem } from "./ai/verify";
import { DecisionError, decide, exportJournal, logExplain } from "./journal";

const now = new Date("2026-10-21T10:00:00Z");
const base: ExtractedItem = {
  id: "acc:12:inventory_writedown:59.4",
  label: "Inventory provisions",
  category: "inventory_writedown",
  amountAsPrinted: "$59.4",
  unit: "millions",
  amountM: 59.4,
  negative: false,
  conversion: "59.4 M$",
  sourceType: "sentence",
  quote: "Charges to cost of sales for inventory provisions totaled $59.4 million…",
  blockIndex: 12,
  sectionId: "item-7",
  sectionTitle: "MD&A",
  page: "29",
  confidence: 0.9,
  rationale: "Distorts gross margin.",
  status: "ai",
  flags: [],
  alsoFound: [],
  provider: "gemini",
  model: "gemini-3.5-flash",
  promptVersion: "extract.v1",
  chunkTokens: 60000,
};

describe("decide", () => {
  it("accept → validated, with the AI proposal kept in the journal", () => {
    const { entry, item } = decide(base, "accept", { now });
    expect(item.status).toBe("validated");
    expect(entry).toMatchObject({
      at: "2026-10-21T10:00:00.000Z",
      tool: "2-extract",
      itemId: base.id,
      decision: "accept",
      reason: null,
      aiProposal: { amountM: 59.4, page: "29", status: "ai", quote: base.quote },
      provider: "gemini",
      model: "gemini-3.5-flash",
      promptVersion: "extract.v1",
      chunkTokens: 60000,
    });
  });

  it("modify needs a reason and a number, and records both", () => {
    expect(() => decide(base, "modify", { newAmountM: 60 })).toThrow(DecisionError);
    expect(() => decide(base, "modify", { reason: "typo", newAmountM: Number.NaN })).toThrow(DecisionError);
    const { entry, item } = decide(base, "modify", { reason: "Use the p.34 figure", newAmountM: 60, now });
    expect(item).toMatchObject({ status: "validated", amountM: 60 });
    expect(entry).toMatchObject({ decision: "modify", reason: "Use the p.34 figure", newAmountM: 60, aiProposal: { amountM: 59.4 } });
  });

  it("reject → rejected, reason optional", () => {
    expect(decide(base, "reject").item.status).toBe("rejected");
    expect(decide(base, "reject", { reason: "  recurring  " }).entry.reason).toBe("recurring");
  });

  it("an unverified item can only be accepted with a note (rule 3)", () => {
    const unverified = { ...base, status: "unverified" as const };
    expect(() => decide(unverified, "accept")).toThrow(/needs a note/);
    expect(decide(unverified, "accept", { reason: "Checked on EDGAR p.29" }).item.status).toBe("validated");
  });

  it("regenerate only logs; the item is unchanged until the new proposal arrives", () => {
    const { entry, item } = decide(base, "regenerate");
    expect(entry.decision).toBe("regenerate");
    expect(item).toBe(base);
  });
});

describe("exportJournal", () => {
  it("wraps entries with a schema tag and the run", () => {
    const { entry } = decide(base, "accept", { now });
    expect(exportJournal({ company: "NVIDIA CORP", accession: "0001045810-15-000036", fiscalYear: "FY2015" }, [entry], now)).toEqual({
      schema: "footnote.journal.v1",
      exportedAt: "2026-10-21T10:00:00.000Z",
      run: { company: "NVIDIA CORP", accession: "0001045810-15-000036", fiscalYear: "FY2015" },
      entries: [entry],
    });
  });
});

describe("explain requests in the journal", () => {
  const explanation = { promptVersion: "explain.v1", status: "partly unverified" as const, verificationRate: 0.5, unsupported: ["whyItDistorts"], provider: "scaleway", model: "qwen3.6-35b-a3b" };

  it("logs an Explain request with what the analyst received, leaving the item unchanged", () => {
    const entry = logExplain(base, false, explanation, false, now);
    expect(entry).toMatchObject({
      at: "2026-10-21T10:00:00.000Z",
      tool: "2-extract",
      itemId: base.id,
      itemLabel: "Inventory provisions",
      decision: "explain",
      reason: null,
      newAmountM: null,
      aiProposal: { amountM: 59.4, page: "29" },
      explanation: { promptVersion: "explain.v1", status: "partly unverified", verificationRate: 0.5, unsupported: ["whyItDistorts"], cached: false, model: "qwen3.6-35b-a3b" },
    });
  });

  it("logs a regeneration separately, and a cached answer as cached", () => {
    expect(logExplain(base, true, explanation, false, now).decision).toBe("explain_regenerate");
    expect(logExplain(base, false, explanation, true, now).explanation?.cached).toBe(true);
  });

  it("exports explain entries with the decisions", () => {
    const entries = [decide(base, "accept", { now }).entry, logExplain(base, false, explanation, false, now)];
    expect(exportJournal({ company: "X", accession: "a", fiscalYear: "FY2015" }, entries, now).entries.map((e) => e.decision)).toEqual(["accept", "explain"]);
  });
});
