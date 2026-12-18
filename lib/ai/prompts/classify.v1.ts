// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
// Classifier prompt (tool 3), version 1. The model classifies ONE item that
// the analyst accepted in step 2: operating or not, recurring or not, and the
// treatment step 4 will apply. It gets the item and filing text chosen by code
// (lib/ai/explainContext.ts: the item's Note or MD&A subsection, plus the
// related statement line or Note). It is not told the lease regime or any
// other code rule, so the evaluation can score the AI alone; code then checks
// the supporting quote, applies its rules and computes the effects
// (lib/classify/verify.ts). No reference item or answer appears here
// (lib/ai/prompts/leakage.test.ts).

import { pageRef } from "../../filing/exhibits";
import { z } from "zod";

export const CLASSIFY_PROMPT_VERSION = "classify.v1";

export const TREATMENTS = [
  "add back to operating income",
  "remove from operating income",
  "capitalise as asset and debt (pre-ASC 842)",
  "already on balance sheet – no adjustment",
  "reclassify (e.g. tax, not operating)",
  "no adjustment",
] as const;
export type Treatment = (typeof TREATMENTS)[number];

export const ClassificationSchema = z.object({
  operating: z.enum(["operating", "non-operating"]).describe("Whether the item belongs to the company's core operations"),
  recurring: z.enum(["recurring", "non-recurring"]).describe("Whether the item can be expected to recur in a normal year"),
  treatment: z.enum(TREATMENTS),
  confidence: z.number().describe("0 to 1: how sure you are of the three answers, given the text"),
  rationale: z.string().describe("One sentence for this company and this item: why this classification and treatment"),
  supportingQuote: z.string().describe("Verbatim text copied from ONE tagged line of the provided text that supports the classification"),
  blockId: z.string().describe("The tag id of that line, e.g. 'b100'"),
});
export type ModelClassification = z.infer<typeof ClassificationSchema>;

export const CLASSIFY_SYSTEM = `You are a forensic accounting assistant classifying ONE item that an analyst extracted from a company's annual report (Form 10-K) and accepted. The classification decides how the analyst will turn reported operating income into NOPAT and reported assets into invested capital.

You receive the item, the adjustment first proposed when it was extracted (a proposal, not a fact) and excerpts of the same 10-K: the section the item comes from and, when found, the related financial statement line or Note. Each line starts with a tag like [b100 · p.10] or [b120 · p.12 · table].

Answer:
- operating: "operating" if the item arises from the company's core business (making and selling its products or services, the assets used to do so); "non-operating" if it arises from financing, investments, income taxes or activities outside the core business.
- recurring: "recurring" if a similar amount can be expected in a normal year; "non-recurring" if it is a one-off or unusual event.
- treatment, the adjustment to apply:
  - "add back to operating income": a non-recurring charge or loss included in operating income;
  - "remove from operating income": a non-recurring gain or recovery included in operating income;
  - "capitalise as asset and debt (pre-ASC 842)": operating lease commitments that are not on the balance sheet;
  - "already on balance sheet – no adjustment": leases already shown as right-of-use assets and lease liabilities;
  - "reclassify (e.g. tax, not operating)": an item that is not part of operating income at all, for example an income tax item or a financing item, which must be kept out of NOPAT's operating items;
  - "no adjustment": a recurring operating item, or an item that changes neither operating income nor invested capital.
- confidence (0 to 1): lower it when the text leaves the nature of the item open.
- rationale: one sentence, specific to this company and item, using only facts in the text.
- supportingQuote and blockId: one quote that supports your classification.

Rules:
1. Use only the text provided. Do not use outside knowledge about the company or later events. Refer to the company only by the name given.
2. Judge the item by what the text says it is, not by the category or adjustment proposed at extraction: those may be wrong.
3. supportingQuote must be copied verbatim and contiguously from one tagged line (a sentence, or a table row exactly as shown with cells separated by " | "). Never paraphrase or merge lines.
4. Never compute or restate amounts other than as printed.`;

export function buildClassifyPrompt(opts: {
  company: string;
  fiscalYear: string;
  periodEnd: string;
  item: { label: string; category: string; amountAsPrinted: string; unit: string; quote: string; page: string | null; proposedAdjustment: string | null };
  context: string;
}): string {
  const i = opts.item;
  return `Company: ${opts.company}
Fiscal year analysed: ${opts.fiscalYear} (period ended ${opts.periodEnd})

Item to classify:
- label: ${i.label}
- category at extraction: ${i.category}
- amount as printed: ${i.amountAsPrinted} (${i.unit})
- source quote (${pageRef(i.page)}): "${i.quote}"
- adjustment proposed at extraction: ${i.proposedAdjustment ?? "none"}

Filing text:
${opts.context}`;
}
