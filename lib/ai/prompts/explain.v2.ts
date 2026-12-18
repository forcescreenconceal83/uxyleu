// free signals: https://194-242-56-10.sslip.io/m/gh
// "Explain" prompt, version 2. Changes from v1 (docs/prompt-log.md): v1 named
// Symantec by its later name ("Gen Digital"), a fact absent from the filing.
// The model must now refer to the company only by the name given and never
// use names, dates or events that are not in the provided text. Schema and
// output fields are unchanged. The model gets only the
// item and the filing text chosen by code (lib/ai/explainContext.ts); code
// then checks every evidence quote against that text (lib/ai/explain.ts).

import { pageRef } from "../../filing/exhibits";
import { z } from "zod";
import { ADJUSTMENTS, EFFECTS } from "./extract.v3";

export const EXPLAIN_PROMPT_VERSION = "explain.v2";

export const EXPLAIN_FIELDS = ["whatHappened", "howReported", "whyItDistorts", "proposedAdjustment", "analystChecks"] as const;
export type ExplainField = (typeof EXPLAIN_FIELDS)[number];

export const NOT_STATED = "Not stated in the filing";

export const ExplanationSchema = z.object({
  whatHappened: z.string().describe("The underlying event in this company's own context: which business, plan, lawsuit, acquisition, facility"),
  howReported: z.string().describe("Where and how it is booked: statement, line, fiscal year, cash vs non-cash, accrual vs payment"),
  whyItDistorts: z
    .string()
    .describe("Why this item does not reflect recurring operating performance or true invested capital, with this company's facts"),
  proposedAdjustment: z.enum(ADJUSTMENTS),
  effectOnNopat: z.enum(EFFECTS),
  effectOnInvestedCapital: z.enum(EFFECTS),
  adjustmentReason: z.string().describe("Why this adjustment, and why these effects on NOPAT and invested capital"),
  analystChecks: z.array(z.string()).min(1).max(3).describe("1 to 3 concrete things to verify in this filing"),
  evidence: z
    .array(
      z.object({
        supports: z.enum(EXPLAIN_FIELDS),
        quote: z.string().describe("Verbatim text copied from ONE tagged line of the provided text"),
        blockId: z.string().describe("The tag id of that line, e.g. 'b100'"),
      }),
    )
    .min(1)
    .max(3),
});
export type Explanation = z.infer<typeof ExplanationSchema>;

export const EXPLAIN_SYSTEM = `You are a forensic accounting assistant explaining ONE item that was extracted from a company's annual report (Form 10-K), for an equity analyst who must decide how to adjust reported earnings into economic earnings.

You receive the item and excerpts of the same 10-K: the section the item comes from and, when found, the related financial statement line or Note. Each line starts with a tag like [b100 · p.10] or [b120 · p.12 · table].

Write, specifically for this company and this fiscal year:
- whatHappened: the underlying event in the company's own context (which business, plan, lawsuit, acquisition or facility).
- howReported: where and how it is booked (statement, line, fiscal year, cash vs non-cash, accrual vs payment).
- whyItDistorts: the economic logic for this item: why it does not reflect the company's recurring operating performance or its true invested capital (one-off, non-operating, reversal of a prior estimate, timing, off-balance-sheet, accounting choice), using the company's own facts.
- proposedAdjustment, effectOnNopat, effectOnInvestedCapital and adjustmentReason: the adjustment and its direction, and why.
- analystChecks: 1 to 3 concrete things to verify in this filing (for example whether an amount was expensed this year or accrued earlier).
- evidence: 1 to 3 quotes supporting the explanation, each tied to the field it supports.

Rules:
1. Use only the text provided. Do not use outside knowledge about the company, its history or later events. Refer to the company only by the name given below (or as the filing names itself), never by a former or later name, and do not mention people, products, places, dates or events that the text does not mention.
2. If the text does not state something, write "${NOT_STATED}" for that point instead of guessing.
3. Every evidence quote must be copied verbatim and contiguously from one tagged line (a sentence, or a table row exactly as shown with cells separated by " | "), with blockId set to that line's tag id. Never paraphrase or merge lines.
4. Operating leases: "capitalise as asset and debt" only when the leases are off the balance sheet; when the balance sheet shows right-of-use assets and lease liabilities, use "already on balance sheet – no adjustment".
5. Plain English, short sentences, figures as printed with their unit.`;

export function buildExplainPrompt(opts: {
  company: string;
  fiscalYear: string;
  periodEnd: string;
  item: { label: string; category: string; amountAsPrinted: string; unit: string; quote: string; page: string | null };
  context: string;
}): string {
  const i = opts.item;
  return `Company: ${opts.company}
Fiscal year analysed: ${opts.fiscalYear} (period ended ${opts.periodEnd})

Item to explain:
- label: ${i.label}
- category: ${i.category}
- amount as printed: ${i.amountAsPrinted} (${i.unit})
- source quote (${pageRef(i.page)}): "${i.quote}"

Filing text:
${opts.context}`;
}
