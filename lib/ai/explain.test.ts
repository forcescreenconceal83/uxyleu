import { describe, expect, it, vi } from "vitest";
import { parseFiling } from "../filing/document";
import { completeJson, type LlmAdapter } from "./llm";
import { cachedExplanation, explainCacheKey, ungroundedNames, verifyExplanation } from "./explain";
import { buildExplainContext, isHeading, noteForLabel, statementRowFor, subsectionAround } from "./explainContext";
import { ExplanationSchema, type Explanation } from "./prompts/explain";

// A miniature 10-K shaped like a pre-ASC 842 filer: MD&A with bold
// subsection headings, an income statement, a restructuring Note and a lease
// Note. Invented company and figures (not a reference set).
const HR = '<hr style="page-break-after:always">';
const page = (label: string, body: string) => `${body}<div>${label}</div>${HR}`;
const filler = (n: number, tag: string) => Array.from({ length: n }, (_, k) => `<div>${tag} paragraph ${k} about the market and products of the company, with no figures of interest at all.</div>`).join("");
const HTML = [
  page("2", "<div>Cover</div>"),
  page(
    "30",
    "<div><b>Item 7. Management’s Discussion and Analysis of Financial Condition and Results of Operations</b></div>" +
      "<div><b>Overview</b></div>" +
      filler(70, "Overview") +
      "<div><b>Operating expenses</b></div>" +
      "<div>Restructuring and exit costs were $18 million in fiscal 2020, related to the closure of the Leeds plant announced in the first quarter.</div>" +
      filler(70, "Expenses") +
      "<div><b>Liquidity</b></div>" +
      filler(70, "Liquidity"),
  ),
  page("44", "<div><b>Item 7A. Quantitative and Qualitative Disclosures about Market Risk</b></div><div>Rates.</div>"),
  page(
    "50",
    "<div>CONSOLIDATED STATEMENTS OF INCOME</div>" +
      "<table><tr><td>(In millions)</td></tr><tr><td>Research and development</td><td>410</td><td>395</td></tr>" +
      "<tr><td>Restructuring and exit costs</td><td>18</td><td>7</td></tr><tr><td>Operating income</td><td>900</td><td>870</td></tr></table>",
  ),
  page(
    "60",
    "<div><b>Note 5. Restructuring and Exit Costs</b></div>" +
      "<div>In the first quarter of fiscal 2020 we announced the closure of our Leeds plant. Severance and facility exit costs are recognized when incurred.</div>" +
      "<table><tr><td>(Dollars in millions)</td></tr><tr><td>Severance</td><td>$12</td></tr><tr><td>Facilities</td><td>6</td></tr><tr><td>Total restructuring and exit costs</td><td>$18</td></tr></table>",
  ),
  page(
    "61",
    "<div><b>Note 6. Commitments</b></div>" +
      "<div>The minimum future rentals on our operating leases are as follows:</div>" +
      "<table><tr><td>(Dollars in millions)</td></tr><tr><td>2021</td><td>$40</td></tr><tr><td>Total minimum lease payments</td><td>$120</td></tr></table>",
  ),
].join("");
const doc = parseFiling(HTML);
const at = (needle: string) => doc.blocks.findIndex((b) => (b.kind === "text" ? b.text.includes(needle) : b.rows.some((r) => r.join(" | ").includes(needle))));
const section = (id: string) => doc.sections.find((s) => s.id === id)!;

describe("explain context (filing text chosen by code)", () => {
  it("takes the MD&A subsection between bold headings, widened when short", () => {
    const i = at("Leeds plant announced");
    expect(isHeading(doc, at("Operating expenses"))).toBe(true);
    const r = subsectionAround(doc, section("item-7"), i);
    expect(r.start).toBe(at("Operating expenses"));
    expect(r.end).toBeGreaterThan(i);
    expect(r.end).toBeLessThanOrEqual(at("Liquidity") + 72);
    const ctx = buildExplainContext(doc, { blockIndex: i, amountAsPrinted: "$18", label: "Restructuring and exit costs", quote: "" });
    expect(ctx.parts[0].role).toBe("subsection");
    expect(ctx.text).not.toContain("Overview paragraph"); // the Overview subsection is not sent
  });

  it("sends a Note whole, plus the income-statement line with the same figure", () => {
    const i = at("Total restructuring and exit costs");
    const ctx = buildExplainContext(doc, { blockIndex: i, amountAsPrinted: "$18", label: "Total restructuring and exit costs", quote: "Total restructuring and exit costs | $18" });
    expect(ctx.parts.map((p) => p.role)).toEqual(["section", "statement-row"]);
    expect(ctx.parts[0].range).toEqual({ start: section("note-5").start, end: section("note-5").end });
    expect(ctx.text).toMatch(/Related statement line · CONSOLIDATED STATEMENTS OF INCOME/i);
    expect(ctx.text).toContain("Restructuring and exit costs | 18 | 7");
  });

  it("adds the Note that details a statement line", () => {
    const i = at("Restructuring and exit costs | 18");
    expect(noteForLabel(doc, "Restructuring and exit costs")?.id).toBe("note-5");
    expect(noteForLabel(doc, "Research and development")).toBeNull();
    const ctx = buildExplainContext(doc, { blockIndex: i, amountAsPrinted: "18", label: "Restructuring and exit costs", quote: "Restructuring and exit costs | 18 | 7" });
    expect(ctx.parts.map((p) => p.role)).toEqual(["section", "related-note"]);
    expect(ctx.text).toContain("Leeds plant");
  });

  it("finds a statement row by label and figure, not by figure alone", () => {
    expect(statementRowFor(doc, "$18", ["Total restructuring and exit costs"])).toBe(at("Restructuring and exit costs | 18"));
    expect(statementRowFor(doc, "$18", ["Total minimum lease payments"])).toBeNull();
  });

  it("cuts a section larger than the budget to a window around the item", () => {
    const i = at("Leeds plant announced");
    const ctx = buildExplainContext(doc, { blockIndex: i, amountAsPrinted: "$18", label: "x", quote: "" }, 600);
    expect(ctx.trimmed).toBe(true);
    expect(ctx.estTokens).toBeLessThanOrEqual(600);
    expect(ctx.ranges[0].start).toBeLessThanOrEqual(i);
    expect(ctx.ranges[0].end).toBeGreaterThan(i);
  });
});

const explanation = (evidence: Explanation["evidence"], over: Partial<Explanation> = {}): Explanation => ({
  whatHappened: "The company closed its Leeds plant in fiscal 2020.",
  howReported: "Expensed in the income statement as restructuring and exit costs.",
  whyItDistorts: "A one-off plant closure, not part of recurring operations.",
  proposedAdjustment: "add back to operating income",
  effectOnNopat: "increase",
  effectOnInvestedCapital: "none",
  adjustmentReason: "Removing a one-off charge shows the recurring operating profit.",
  analystChecks: ["Is any part of the charge a cash payment in a later year?"],
  evidence,
  ...over,
});

describe("evidence verification", () => {
  const note = section("note-5");
  const ranges = [{ start: note.start, end: note.end }];

  it("verifies quotes found verbatim in the text sent, with their page", () => {
    const r = verifyExplanation(doc, ranges, explanation([{ supports: "whatHappened", quote: "In the first quarter of fiscal 2020 we announced the closure of our Leeds plant.", blockId: `b${at("Leeds plant.")}` }]));
    expect(r).toMatchObject({ status: "verified", verificationRate: 1, unsupported: [] });
    expect(r.evidence[0]).toMatchObject({ verified: true, page: "60", sectionId: "note-5" });
  });

  it("uses the extraction normalisation (curly quotes, spaces, table pipes, $ 1)", () => {
    const r = verifyExplanation(doc, ranges, explanation([{ supports: "howReported", quote: "Total restructuring and exit costs   $ 18", blockId: "b0" }]));
    expect(r.evidence[0]).toMatchObject({ verified: true, corrected: true });
  });

  it("marks the explanation partly unverified and names the unsupported heading", () => {
    const r = verifyExplanation(
      doc,
      ranges,
      explanation([
        { supports: "whatHappened", quote: "In the first quarter of fiscal 2020 we announced the closure of our Leeds plant.", blockId: "b1" },
        { supports: "whyItDistorts", quote: "Management considers the closure a one-time event outside normal operations.", blockId: "b1" },
      ]),
    );
    expect(r).toMatchObject({ status: "partly unverified", unsupported: ["whyItDistorts"], verificationRate: 0.5 });
  });

  it("does not accept a quote from outside the text sent to the model", () => {
    const r = verifyExplanation(doc, ranges, explanation([{ supports: "howReported", quote: "Restructuring and exit costs | 18 | 7", blockId: `b${at("Restructuring and exit costs | 18")}` }]));
    expect(r.status).toBe("partly unverified");
  });

  it("lists headings with no quote, except those that say the filing is silent", () => {
    const r = verifyExplanation(
      doc,
      ranges,
      explanation([{ supports: "whatHappened", quote: "In the first quarter of fiscal 2020 we announced the closure of our Leeds plant.", blockId: "b1" }], {
        howReported: "Not stated in the filing.",
      }),
    );
    expect(r.uncited).toEqual(["whyItDistorts", "proposedAdjustment", "analystChecks"]);
  });
});

describe("explanation schema", () => {
  const ok = explanation([{ supports: "whatHappened", quote: "q", blockId: "b1" }]);

  it("accepts 1–3 checks and 1–3 evidence quotes with known headings", () => {
    expect(ExplanationSchema.safeParse(ok).success).toBe(true);
    expect(ExplanationSchema.safeParse({ ...ok, analystChecks: [] }).success).toBe(false);
    expect(ExplanationSchema.safeParse({ ...ok, analystChecks: ["a", "b", "c", "d"] }).success).toBe(false);
    expect(ExplanationSchema.safeParse({ ...ok, evidence: [] }).success).toBe(false);
    expect(ExplanationSchema.safeParse({ ...ok, evidence: [{ supports: "summary", quote: "q", blockId: "b1" }] }).success).toBe(false);
    expect(ExplanationSchema.safeParse({ ...ok, proposedAdjustment: "write it off" }).success).toBe(false);
  });

  it("retries once when the model's answer breaks the schema", async () => {
    const answers = [JSON.stringify({ ...ok, effectOnNopat: "up" }), JSON.stringify(ok)];
    const adapter: LlmAdapter = {
      provider: "scaleway",
      model: "mock",
      configured: true,
      complete: vi.fn(async () => ({ text: answers.shift()!, usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 } })),
    };
    const r = await completeJson(adapter, { system: "s", prompt: "p", schema: ExplanationSchema, schemaName: "footnote_explain" });
    expect(r.attempts).toBe(2);
    expect(r.data.effectOnNopat).toBe("increase");
  });
});

describe("explanation cache", () => {
  const memory = () => {
    const m = new Map<string, string>();
    return { get: vi.fn(async (k: string) => m.get(k) ?? null), set: vi.fn(async (k: string, v: string) => void m.set(k, v)) };
  };

  it("generates once, then serves the cached copy", async () => {
    const cache = memory();
    const compute = vi.fn(async () => "explanation 1");
    expect(await cachedExplanation(cache, "k", false, compute)).toEqual({ value: "explanation 1", cached: false });
    expect(await cachedExplanation(cache, "k", false, compute)).toEqual({ value: "explanation 1", cached: true });
    expect(compute).toHaveBeenCalledTimes(1);
  });

  it("regenerates on request and overwrites the cached copy", async () => {
    const cache = memory();
    await cachedExplanation(cache, "k", false, async () => "old");
    expect(await cachedExplanation(cache, "k", true, async () => "new")).toEqual({ value: "new", cached: false });
    expect(await cachedExplanation(cache, "k", false, async () => "unused")).toEqual({ value: "new", cached: true });
  });

  it("never caches a failure", async () => {
    const cache = memory();
    await expect(cachedExplanation(cache, "k", false, () => Promise.reject(new Error("rate limited")))).rejects.toThrow();
    expect(cache.set).not.toHaveBeenCalled();
  });

  it("keys by accession, item and prompt version", () => {
    const base = { parserVersion: "filing.v2", chain: "scaleway:qwen3.6-35b-a3b", promptVersion: "explain.v1", accession: "0000000000-20-000001", itemId: "i1", blockIndex: 4, contentHash: "abc" };
    const key = explainCacheKey(base);
    expect(explainCacheKey({ ...base, promptVersion: "explain.v2" })).not.toBe(key);
    expect(explainCacheKey({ ...base, itemId: "i2" })).not.toBe(key);
    expect(explainCacheKey({ ...base, accession: "0000000000-20-000002" })).not.toBe(key);
    expect(explainCacheKey({ ...base })).toBe(key);
  });
});

describe("grounding of names in the prose", () => {
  const filing = "In fiscal 2015, we announced plans to separate our business into two independent publicly-traded companies. The lawsuit alleged violations of California’s Unfair Competition Law. Restructuring costs are managed at the corporate level.";
  const x = (whatHappened: string) => explanation([{ supports: "whatHappened", quote: "q", blockId: "b1" }], { whatHappened });

  it("flags a company name that is not in the filing text (outside knowledge)", () => {
    expect(ungroundedNames(x("Gen Digital announced a plan to separate its business."), [filing, "SYMANTEC CORP"])).toEqual(["Gen Digital"]);
  });

  it("accepts names found in the filing, the item or the company name, whatever the case or apostrophe", () => {
    expect(ungroundedNames(x("Symantec faced a claim under California's Unfair Competition Law."), [filing, "SYMANTEC CORP"])).toEqual([]);
  });

  it("ignores sentence-opening words and the analysis' own terms", () => {
    expect(ungroundedNames(x("Booked as an expense. Verify the NOPAT effect under ASC 840 for FY2015."), [filing])).toEqual([]);
  });

  it("makes the explanation partly unverified even when every quote is found", () => {
    const note = section("note-5");
    const r = verifyExplanation(
      doc,
      [{ start: note.start, end: note.end }],
      explanation([{ supports: "whatHappened", quote: "In the first quarter of fiscal 2020 we announced the closure of our Leeds plant.", blockId: "b1" }], {
        whatHappened: "Acme Holdings closed the Leeds plant.",
      }),
      ["In the first quarter of fiscal 2020 we announced the closure of our Leeds plant."],
    );
    expect(r).toMatchObject({ status: "partly unverified", unsupported: [], ungrounded: ["Acme Holdings"], verificationRate: 1 });
  });
});

describe("grounding: generic statement names", () => {
  it("does not flag the names of the financial statements", () => {
    const x = explanation([{ supports: "whatHappened", quote: "q", blockId: "b1" }], { whatHappened: "Check the Statement of Cash Flows and the Consolidated Balance Sheets." });
    expect(ungroundedNames(x, ["unrelated text"])).toEqual([]);
  });
});

describe("grounding: sentence openers", () => {
  const filing = "Refer to Note 7 for details. In April 2015 the court ruled. Review the accounting under U.S. GAAP. We agreed with the plaintiffs.";
  const x = (whatHappened: string) => explanation([{ supports: "whatHappened", quote: "q", blockId: "b1" }], { whatHappened });

  it("drops an ordinary first word before checking the name after it", () => {
    expect(ungroundedNames(x("Review Note 7 for the accrual. In April the court ruled. Prepared under US GAAP."), [filing])).toEqual([]);
  });

  it("still flags a name that opens a sentence when its first word is not ordinary text in the filing", () => {
    expect(ungroundedNames(x("Gen Digital agreed with the plaintiffs."), [filing])).toEqual(["Gen Digital"]);
  });
});

describe("grounding: generic financial terms are not names", () => {
  const x = (whatHappened: string) => explanation([{ supports: "whatHappened", quote: "q", blockId: "b1" }], { whatHappened });
  const filing = "The company sells GPUs. Revenue grew in fiscal 2025.";

  it("ignores accounting terms however they are capitalised", () => {
    expect(
      ungroundedNames(
        x("It lowers Operating Income and Net Income, not Gross Margin or Cost of Revenue. Free Cash Flow is unchanged under GAAP and ASC 842, per the Consolidated Balance Sheets and Note 12 for FY2025."),
        [filing],
      ),
    ).toEqual([]);
  });

  it("still flags real proper names that the filing text does not contain", () => {
    expect(ungroundedNames(x("The charge was approved by Jensen Huang in Santa Clara under the Sarbanes-Oxley Act."), [filing]).sort()).toEqual(
      ["Jensen Huang", "Santa Clara", "Sarbanes-Oxley Act"].sort(),
    );
  });

  it("does not flag a word capitalised only because it opens a bullet or heading", () => {
    const e = explanation([{ supports: "whatHappened", quote: "q", blockId: "b1" }], {
      whatHappened: "The company closed a plant.",
      analystChecks: ["Verify the accrual in Note 7.", "Compare Operating Income with the prior year."],
    });
    expect(ungroundedNames(e, [filing])).toEqual([]);
  });
});

describe("grounding: calendar words", () => {
  it("does not flag months or weekdays", () => {
    const x = explanation([{ supports: "whatHappened", quote: "q", blockId: "b1" }], { whatHappened: "The costs were booked in fiscal 2025, ending in late January, and paid on a Friday." });
    expect(ungroundedNames(x, ["unrelated"])).toEqual([]);
  });
});
