// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it } from "vitest";
import type { ExtractedItem } from "./ai/verify";
import { decideEntry, reopenEntry } from "./decisions";
import type { Classification } from "./classify/verify";
import { RunFileError, exportRun, parseRunFile, type StoredRun } from "./runFile";

const item: ExtractedItem = {
  id: "0000849399-15-000007:769:restructuring:252",
  label: "Restructuring, separation, and transition",
  category: "restructuring",
  amountAsPrinted: "$252",
  unit: "millions",
  amountM: 252,
  negative: false,
  conversion: "252 M$",
  sourceType: "table-row",
  quote: "Total restructuring, separation, and transition costs | $252",
  blockIndex: 769,
  sectionId: "note-6",
  sectionTitle: "Restructuring, Separation, and Transition",
  page: "62",
  confidence: 0.9,
  rationale: "One-off.",
  summary: "Costs of the separation plan.",
  status: "ai",
  flags: [],
  alsoFound: [{ page: "48", sectionId: "stmt-income" }],
  provider: "scaleway",
  model: "qwen3.6-35b-a3b",
  promptVersion: "extract.v4",
  chunkTokens: 60000,
};
const accept = decideEntry(item, [], "accept", { now: new Date("2026-10-21T10:00:00Z") });
const run: StoredRun = {
  chunkTokens: 60000,
  promptVersion: "extract.v4",
  chunks: [{ id: "k60-bbb8c8fb", ranges: [{ start: 0, end: 900 }], sectionIds: ["item-7"], estTokens: 45000, label: "MD&A … Note 13", status: "done", usage: { inputTokens: 45120, outputTokens: 5488, totalTokens: 50608 } }],
  items: [item],
  journal: [accept, reopenEntry(item, [accept], "check again", new Date("2026-10-21T10:01:00Z"))],
  usage: { inputTokens: 45120, outputTokens: 5488, totalTokens: 50608 },
  newSinceLastRun: [],
};
const filing = { ticker: "GEN", cik: "849399", accession: "0000849399-15-000007", doc: "symc4315-10k.htm", company: "SYMANTEC CORP", fiscalYear: "FY2015" };

describe("run files", () => {
  it("round-trips a run exactly, journal included", () => {
    const file = exportRun(filing, run, new Date("2026-10-21T12:00:00Z"));
    const back = parseRunFile(JSON.stringify(file));
    expect(back).toEqual(file);
    expect(back.run.journal.map((e) => e.decision)).toEqual(["accept", "reopen"]);
  });

  it("rejects a file that is not JSON or not a run file, with a clear message", () => {
    expect(() => parseRunFile("not json")).toThrow(/not JSON/);
    expect(() => parseRunFile(JSON.stringify({ schema: "footnote.journal.v1" }))).toThrow(/not a Footnote run file.*footnote.journal.v1/);
    expect(() => parseRunFile(JSON.stringify({ hello: 1 }))).toThrow(RunFileError);
  });

  it("rejects incomplete or inconsistent runs", () => {
    const file = exportRun(filing, run);
    const noAccession = { ...file, filing: { ...file.filing, accession: "123" } };
    expect(() => parseRunFile(JSON.stringify(noAccession))).toThrow(/filing\.accession/);
    const badItem = { ...file, run: { ...file.run, items: [{ ...item, status: "maybe" }] } };
    expect(() => parseRunFile(JSON.stringify(badItem))).toThrow(/run\.items\.0\.status/);
    const twice = { ...file, run: { ...file.run, journal: [accept, accept] } };
    expect(() => parseRunFile(JSON.stringify(twice))).toThrow(/repeats journal entry/);
  });
});

describe("run files with step 3", () => {
  const classification = {
    itemId: item.id,
    operating: "operating",
    recurring: "non-recurring",
    treatment: "add back to operating income",
    ai: { operating: "operating", recurring: "non-recurring", treatment: "add back to operating income" },
    rule: null,
    effectOnNopat: "increase",
    effectOnInvestedCapital: "none",
    confidence: 0.92,
    rationale: "The separation plan is a one-off.",
    supportingQuote: "Total restructuring, separation, and transition costs | $252",
    quoteVerified: true,
    blockIndex: 769,
    page: "62",
    sectionId: "note-6",
    flags: [],
    amountM: 252,
    provider: "scaleway",
    model: "qwen3.6-35b-a3b",
    promptVersion: "classify.v1",
    usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
    contextTokens: 3000,
    computedAt: "2026-10-25T10:00:00Z",
  } satisfies Classification;

  it("round-trips classifications and step-3 journal entries", async () => {
    const { confirmEntry, thresholdEntry } = await import("./classify/decisions");
    const validated = { ...item, status: "validated" as const };
    const journal = [...run.journal, thresholdEntry(0.8, new Date("2026-10-25T10:00:00Z")), confirmEntry(validated, classification, [], { now: new Date("2026-10-25T10:01:00Z") })];
    const file = exportRun(filing, { ...run, journal, classifications: { [item.id]: classification } });
    const back = parseRunFile(JSON.stringify(file));
    expect(back).toEqual(file);
    expect(back.run.journal.map((e) => [e.tool, e.decision])).toEqual([
      ["2-extract", "accept"],
      ["2-extract", "reopen"],
      ["3-classify", "set_threshold"],
      ["3-classify", "accept"],
    ]);
  });

  it("still reads runs saved before step 3 (no classifications)", () => {
    expect(parseRunFile(JSON.stringify(exportRun(filing, run))).run.classifications).toBeUndefined();
  });

  it("rejects a malformed classification", () => {
    const file = exportRun(filing, { ...run, classifications: { [item.id]: { ...classification, operating: "maybe" } as never } });
    expect(() => parseRunFile(JSON.stringify(file))).toThrow(/classifications/);
  });
});
