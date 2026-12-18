// Guard against evaluation leakage: nothing the model receives besides the
// filing itself (system prompt, JSON schema with its descriptions, prompt
// template) may contain reference amounts, labels, quotes or pages — for the
// NVIDIA and the Symantec reference sets alike.

import { describe, expect, it } from "vitest";
import { REFERENCE_ITEMS, type ReferenceItem } from "../../reference/nvda-fy2015";
import { SYMC_REFERENCE_ITEMS } from "../../reference/symc-fy2015";
import { toProviderSchema } from "../llm";
import * as current from "./current";
import * as v1 from "./extract.v1";
import * as v2 from "./extract.v2";
import * as v3 from "./extract.v3";
import * as v4 from "./extract.v4";
import * as v5 from "./extract.v5";
import * as explain from "./explain";
import * as classify from "./classify";
import * as classifyV1 from "./classify.v1";
import * as classifyV2 from "./classify.v2";
import * as mapline from "./mapline.v1";
import * as mapline2 from "./mapline.v2";
import * as judge from "./judge.v1";

interface PromptModule {
  SYSTEM: string;
  ExtractOutputSchema: Parameters<typeof toProviderSchema>[0];
  buildPrompt: typeof v2.buildPrompt;
  buildRegeneratePrompt: typeof v2.buildRegeneratePrompt;
}

/** Everything sent to the provider for one call, except the filing excerpt. */
function sentText(p: PromptModule): string {
  return [
    p.SYSTEM,
    JSON.stringify(toProviderSchema(p.ExtractOutputSchema)),
    p.buildPrompt({ company: "X", fiscalYear: "FYX", periodEnd: "X", excerpt: "" }),
    p.buildRegeneratePrompt({ company: "X", fiscalYear: "FYX", periodEnd: "X", excerpt: "", item: { label: "X", blockId: "b0" } }),
  ].join("\n");
}

/** The Explain prompt with an empty item and context: only its own template is checked. */
function explainText(): string {
  return [
    explain.EXPLAIN_SYSTEM,
    JSON.stringify(toProviderSchema(explain.ExplanationSchema)),
    explain.buildExplainPrompt({
      company: "X",
      fiscalYear: "FYX",
      periodEnd: "X",
      item: { label: "X", category: "other", amountAsPrinted: "0", unit: "units", quote: "X", page: null },
      context: "",
    }),
  ].join("\n");
}

/** The Classify prompt with an empty item and context: only its own template is checked. */
function classifyText(p: classify.ClassifyPrompts = classify): string {
  return [
    p.CLASSIFY_SYSTEM,
    JSON.stringify(toProviderSchema(p.ClassificationSchema)),
    p.buildClassifyPrompt({
      company: "X",
      fiscalYear: "FYX",
      periodEnd: "X",
      item: { label: "X", category: "other", amountAsPrinted: "0", unit: "units", quote: "X", page: null, proposedAdjustment: null },
      context: "",
    }),
  ].join("\n");
}

// Apple FY2024 (0000320193-24-000123), the tax case the classifier is validated on.
const AAPL_WORDING = ["State Aid", "European Commission", "Ireland", "10,246", "10.2 billion", "15.8 billion", "Apple"];

// Airbnb FY2023 (0001559720-24-000006), the unusual-tax case step 4 is validated on.
const ABNB_WORDING = ["Airbnb", "2,690", "2,102", "2,871", "2.9 billion", "128", "136.6"];

// NVIDIA FY2026 (0001045810-26-000021): the provision release classify.v2 was written for.
const NVDA_FY2026_WORDING = ["NVIDIA", "H20", "1.5 billion", "689", "7.2 billion", "provision release of", "excess inventory purchase obligations", "previously reserved inventory", "2026"];

// Symantec wording the validation scores or explains (restructuring, the two litigation items, leases).
const SYMC_WORDING = ["separation and transition", "separation, and transition", "Restructuring, separation", "noncancelable operating leases"];

function leaks(text: string, reference: ReferenceItem[] = [...REFERENCE_ITEMS, ...SYMC_REFERENCE_ITEMS]): string[] {
  const needles = new Set<string>(reference === REFERENCE_ITEMS ? [] : SYMC_WORDING);
  for (const r of reference) {
    needles.add(r.label);
    needles.add(r.short);
    needles.add(r.amount.toFixed(1));
    needles.add(`p.${r.page}`);
    for (const src of [r.source, r.supporting, r.detail]) {
      if (!src) continue;
      if (src.kind === "sentence") needles.add(src.text.slice(0, 40));
      else {
        needles.add(src.raw.replace(/[()$]/g, ""));
        src.rows.filter((row) => row.highlight).forEach((row) => needles.add(row.label));
      }
    }
  }
  return [...needles].filter((n) => text.includes(n));
}

describe("prompt leakage", () => {
  it("v2 contains no NVIDIA reference values", () => {
    // v2 predates the Symantec set; its schema example "Restructuring charges"
    // shares only the generic word with the Symantec short label.
    expect(leaks(sentText(v2), REFERENCE_ITEMS)).toEqual([]);
  });

  it("v3, the current prompt and the Explain prompt contain no NVIDIA or Symantec reference values or wording", () => {
    expect(leaks(sentText(v3))).toEqual([]);
    expect(leaks(sentText(v4))).toEqual([]);
    expect(leaks(sentText(v5))).toEqual([]);
    expect(leaks(sentText(current))).toEqual([]);
    expect(leaks(explainText())).toEqual([]);
  });

  it("the Classify prompt contains no reference values, no Apple State Aid wording and no answers", () => {
    for (const text of [classifyText(), classifyText(classifyV1), classifyText(classifyV2)]) {
      expect(leaks(text)).toEqual([]);
      expect(AAPL_WORDING.filter((w) => text.includes(w))).toEqual([]);
    }
  });

  it("explain.v3 (told the classification) names no reference, Apple or NVIDIA FY2026 wording or figures", () => {
    const withClass = [
      explain.EXPLAIN_SYSTEM,
      explain.buildExplainPrompt({
        company: "X",
        fiscalYear: "FYX",
        periodEnd: "X",
        item: { label: "X", category: "other", amountAsPrinted: "0", unit: "units", quote: "X", page: null },
        context: "",
        classification: { operating: "non-operating", recurring: "recurring", treatment: "no adjustment", by: "rule", rule: "X" },
      }),
    ].join("\n");
    expect(explain.EXPLAIN_PROMPT_VERSION).toBe("explain.v3");
    for (const text of [withClass, explainText()]) {
      expect(leaks(text)).toEqual([]);
      expect(AAPL_WORDING.filter((w) => text.includes(w))).toEqual([]);
      expect(NVDA_FY2026_WORDING.filter((w) => text.toLowerCase().includes(w.toLowerCase()))).toEqual([]);
    }
  });

  it("classify.v2 (recurrence) names no NVIDIA FY2026 wording or figures", () => {
    for (const text of [classifyText(), classifyText(classifyV2)]) expect(NVDA_FY2026_WORDING.filter((w) => text.toLowerCase().includes(w.toLowerCase()))).toEqual([]);
  });

  it("v5 (the tax_item category) names no Apple or Airbnb wording or figures", () => {
    for (const text of [sentText(v5), sentText(current)]) {
      expect(AAPL_WORDING.filter((w) => text.includes(w))).toEqual([]);
      expect(ABNB_WORDING.filter((w) => text.includes(w))).toEqual([]);
    }
  });

  it("the line classifier (mapline.v1) names no company, line or figure of the validation filings", () => {
    const text = [
      mapline.MAPLINE_SYSTEM,
      JSON.stringify(toProviderSchema(mapline.MapLineSchema)),
      mapline.buildMapLinePrompt({ company: "X", fiscalYear: "FYX", periodEnd: "X", line: { label: "X", section: "X", amountAsPrinted: "0", unit: "units", page: null, tag: null }, context: "" }),
    ].join("\n");
    const text2 = [mapline2.MAPLINE_SYSTEM, JSON.stringify(toProviderSchema(mapline2.MapLineSchema)), mapline2.buildMapLinePrompt({ company: "X", fiscalYear: "FYX", periodEnd: "X", line: { label: "X", section: "X", amountAsPrinted: "0", unit: "units", page: null, tag: null, parent: null }, context: "" })].join(" ");
    expect(leaks(text2)).toEqual([]);
    for (const w of ["PTC", "129,528", "Tesla", "Digital assets", "Hormel"]) expect(text2.includes(w), w).toBe(false);
    expect(leaks(text)).toEqual([]);
    for (const w of [...AAPL_WORDING, ...ABNB_WORDING, "PTC", "129,528", "129.5", "Accrued expenses and other current liabilities", "AccruedExpensesAndOtherLiabilityCurrent", "Starbucks"]) expect(text.includes(w), w).toBe(false);
  });

  it("the evaluation judge (judge.v1) names no reference, Apple, Airbnb or NVIDIA FY2026 wording or figures", () => {
    const text = [
      judge.JUDGE_SYSTEM,
      JSON.stringify(toProviderSchema(judge.JudgeSchema)),
      judge.buildJudgePrompt({ company: "X", fiscalYear: "FYX", periodEnd: "X", item: { label: "X", category: "other", amountAsPrinted: "0", unit: "units", quote: "X", page: null, sectionTitle: null }, classification: { operating: "X", recurring: "X", treatment: "X" }, context: "" }),
    ].join("\n");
    expect(leaks(text)).toEqual([]);
    expect(AAPL_WORDING.filter((w) => text.includes(w))).toEqual([]);
    expect(ABNB_WORDING.filter((w) => text.includes(w))).toEqual([]);
    expect(NVDA_FY2026_WORDING.filter((w) => text.toLowerCase().includes(w.toLowerCase()))).toEqual([]);
  });

  it("would catch the Symantec figures and wording", () => {
    expect(leaks("Restructuring, separation, and transition | 252 and $442")).toEqual(
      expect.arrayContaining(["separation, and transition", "Restructuring, separation", "252", "442"]),
    );
  });

  it("documents v1's leak (kept unchanged for reproducibility)", () => {
    expect(leaks(sentText(v1), REFERENCE_ITEMS).sort()).toEqual(["16,549", "59.4", "Inventory provisions", "Inventory provisions charged to cost of sales", "p.29", "p.51"].sort());
  });
});
