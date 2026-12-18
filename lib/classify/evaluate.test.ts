// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { ExtractedItem } from "../ai/verify";
import { TESTSET_FILES, TESTSETS } from "../testset";
import { TESTSET_SCHEMA, TestsetFile, TestsetItem, parseTestset } from "../testset/schema";
import { decideEntry } from "../decisions";
import { acceptBothEntries, bulkAcceptEntries, reviewState } from "../review";
import { changeEntry } from "./decisions";
import { calibration, confirmationCounts, evaluateClassifier, matchItem, type EvalRun } from "./evaluate";
import type { Classification } from "./verify";

const ACC = "0000000000-26-000001";
const now = new Date("2026-10-25T10:00:00Z");

const item = (id: string, quote: string, amountM = 10): ExtractedItem => ({
  id,
  label: id,
  category: "restructuring",
  amountAsPrinted: String(amountM),
  unit: "millions",
  amountM,
  negative: false,
  conversion: null,
  sourceType: "sentence",
  quote,
  blockIndex: 1,
  sectionId: "note-1",
  sectionTitle: null,
  page: "10",
  confidence: 1,
  rationale: "",
  status: "ai",
  flags: [],
  alsoFound: [],
  provider: "p",
  model: "m",
  promptVersion: "extract.v4",
  chunkTokens: 60000,
});

const cls = (itemId: string, value: Pick<Classification, "operating" | "recurring" | "treatment">, ai = value, model = "qwen"): Classification => ({
  itemId,
  ...value,
  ai,
  rule: null,
  effectOnNopat: "none",
  effectOnInvestedCapital: "none",
  confidence: 0.9,
  rationale: "r",
  supportingQuote: "q",
  quoteVerified: true,
  blockIndex: 1,
  page: "10",
  sectionId: "note-1",
  flags: [],
  amountM: 10,
  provider: "scaleway",
  model,
  promptVersion: "classify.v1",
  usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
  contextTokens: 0,
  computedAt: now.toISOString(),
});

const label = (over: Partial<TestsetItem>): TestsetItem => ({
  item: "x",
  quote: "A quote of reasonable length",
  page: "10",
  operating: "operating",
  recurring: "non-recurring",
  treatment: "add back to operating income",
  labeller: "Group",
  justification: "Because.",
  ...over,
});

describe("test-set files", () => {
  const dir = path.join(process.cwd(), "data", "testset");

  it("every JSON file in data/testset (but the template) is listed in lib/testset/index.ts and parses", () => {
    const files = readdirSync(dir).filter((f) => f.endsWith(".json") && f !== "template.json");
    expect(files.sort()).toEqual([...TESTSET_FILES].sort());
    expect(TESTSETS).toHaveLength(files.length);
  });

  it("the template is the blank form: right schema, no items, every field of an item", () => {
    const t = JSON.parse(readFileSync(path.join(dir, "template.json"), "utf8"));
    expect(t.schema).toBe(TESTSET_SCHEMA);
    expect(t.items).toEqual([]);
    expect(Object.keys(t.itemTemplate).sort()).toEqual(Object.keys(TestsetItem.shape).sort());
    expect(Object.keys(t.filing).sort()).toEqual(Object.keys(TestsetFile.shape.filing.shape).sort());
  });

  it("names the file and field of a bad label", () => {
    const bad = { schema: TESTSET_SCHEMA, filing: { company: "C", ticker: "C", accession: ACC, fiscalYear: "FY2026" }, items: [label({ treatment: "capitalise" as never })] };
    expect(() => parseTestset("c.json", bad)).toThrow(/c\.json: items\.0\.treatment/);
  });
});

describe("scoring the classifier", () => {
  const items = [item("a", "Restructuring charges of $10 million were recorded."), item("b", "A one-time income tax charge of $20 million.", 20), item("c", "Gain on sale of a building.", 5)];
  const opAdd = { operating: "operating", recurring: "non-recurring", treatment: "add back to operating income" } as const;
  const taxReclass = { operating: "non-operating", recurring: "non-recurring", treatment: "reclassify (e.g. tax, not operating)" } as const;
  const classifications = {
    a: cls("a", opAdd),
    // The AI said operating litigation; the tax rule fixed it.
    b: cls("b", taxReclass, opAdd),
    // The AI's gain treatment is wrong and the analyst changes it.
    c: cls("c", opAdd),
  };
  const sets = [
    {
      schema: TESTSET_SCHEMA,
      filing: { company: "C", ticker: "C", accession: ACC, fiscalYear: "FY2026" },
      items: [
        label({ item: "Restructuring", quote: "Restructuring charges of $10 million were recorded." }),
        label({ item: "Tax charge", quote: "one-time income tax charge of $20 million", ...taxReclass }),
        label({ item: "Gain", quote: "Gain on sale of a building.", operating: "non-operating", treatment: "remove from operating income" }),
        label({ item: "Missing", quote: "An item the AI never extracted at all." }),
      ],
    },
  ] satisfies TestsetFile[];

  it("matches labels by quote", () => {
    expect(matchItem(sets[0].items[1], items)?.id).toBe("b");
    expect(matchItem(sets[0].items[3], items)).toBeNull();
  });

  it("scores AI alone, AI + rules and AI + analyst per model, and lists every disagreement", () => {
    // "a" is confirmed in bulk, "b" (the tax charge, a code-rule override) one by one, "c" with a changed classification.
    const rows = (j: typeof journal) => items.map((i) => ({ item: i, c: classifications[i.id as "a"], state: reviewState(i, classifications[i.id as "a"], j, 0.75) }));
    let journal = bulkAcceptEntries(rows([]).filter((r) => r.item.id === "a"), [], { reviewed: true, now });
    journal = [...journal, ...acceptBothEntries(items[1], classifications.b, journal, { now })];
    journal = [...journal, decideEntry(items[2], journal, "accept", { now }), changeEntry(items[2], classifications.c, journal, { operating: "non-operating", recurring: "non-recurring", treatment: "remove from operating income" }, { reason: "A gain", now })];
    const run: EvalRun = { accession: ACC, company: "C", items, classifications, journal };
    const e = evaluateClassifier([run], sets);
    expect(e).toMatchObject({ labelled: 4, matched: 3, unmatched: [{ item: "Missing", why: "no item" }] });
    expect(e.models).toHaveLength(1);
    const m = e.models[0];
    expect(m.model).toBe("scaleway/qwen");
    expect(m.aiAlone).toEqual({ n: 3, operating: 1, recurring: 3, treatment: 1, all: 1 });
    expect(m.withRules).toEqual({ n: 3, operating: 2, recurring: 3, treatment: 2, all: 2 });
    expect(m.final).toEqual({ n: 3, operating: 3, recurring: 3, treatment: 3, all: 3 });
    expect(m).toMatchObject({ fixedByAnalyst: 1, brokenByAnalyst: 0 });
    expect(e.disagreements.map((d) => [d.item, d.field, d.ai, d.withRules, d.final])).toEqual([
      ["Tax charge", "operating", "operating", "non-operating", "non-operating"],
      ["Tax charge", "treatment", "add back to operating income", "reclassify (e.g. tax, not operating)", "reclassify (e.g. tax, not operating)"],
      ["Gain", "operating", "operating", "operating", "non-operating"],
      ["Gain", "treatment", "add back to operating income", "add back to operating income", "remove from operating income"],
    ]);
    expect(confirmationCounts(run)).toEqual({ oneByOne: 1, bulk: 1, changed: 1, open: 0 });
    // Calibration: every confidence here is 0.9 (extraction 1.0); one classification of three was changed.
    const cal = calibration([run]);
    expect(cal.find((r) => r.band === "0.90–0.94")?.classification).toEqual({ decided: 3, changed: 1 });
    expect(cal.find((r) => r.band === "0.95–1.00")?.extraction).toEqual({ decided: 3, changed: 0 });
  });

  it("an unconfirmed item counts for the AI but not for AI + analyst; a rejected item is not scored", () => {
    const journal = [...acceptBothEntries(items[0], classifications.a, [], { now }), decideEntry(items[2], [], "reject", { now })];
    const run: EvalRun = { accession: ACC, company: "C", items, classifications, journal };
    const m = evaluateClassifier([run], sets).models[0];
    expect(m.aiAlone.n).toBe(2);
    expect(m.final.n).toBe(1);
    expect(confirmationCounts(run)).toEqual({ oneByOne: 1, bulk: 0, changed: 0, open: 1 });
    expect(calibration([run]).find((r) => r.band === "0.95–1.00")?.extraction).toEqual({ decided: 2, changed: 1 });
  });

  it("no labels: nothing to score", () => {
    expect(evaluateClassifier([], [])).toEqual({ labelled: 0, matched: 0, unmatched: [], models: [], disagreements: [] });
  });
});
