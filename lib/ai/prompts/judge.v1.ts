// free signals: https://194-242-56-10.sslip.io/m/gh
// Independent judge (evaluation only, docs/evaluation-50.md), version 1. A
// second model, never the one that extracted or classified the item, reads
// ONE extracted item, its quote and the filing text chosen by code (the same
// context the classifier saw, lib/ai/explainContext.ts) and answers two
// questions: is it a genuine unusual item, and is the classification right.
// Its verdict is stored apart from the run and never changes a figure, a
// status or the journal. Only public 10-K text is sent. No reference item or
// answer appears here (lib/ai/prompts/leakage.test.ts).

import { z } from "zod";
import { pageRef } from "../../filing/exhibits";
import { TREATMENTS } from "./classify";

export const JUDGE_PROMPT_VERSION = "judge.v1";

const VERDICT = ["yes", "no", "unsure"] as const;

export const JudgeSchema = z.object({
  genuineUnusual: z.enum(VERDICT).describe("yes: the text shows an unusual, non-recurring or distorting item an analyst would review (or an operating-lease commitment); no: an ordinary recurring line, a mislabel, or an amount the quote does not support"),
  classificationCorrect: z.enum(VERDICT).describe("Whether the proposed operating / recurring / treatment fits what the text says"),
  expectedTreatment: z.enum(TREATMENTS).describe("The treatment you would choose from the text"),
  rationale: z.string().describe("One sentence, specific to this company and item, using only facts in the text"),
  supportingQuote: z.string().describe("Verbatim text copied from ONE tagged line of the provided text that supports your verdict"),
  blockId: z.string().describe("The tag id of that line, e.g. 'b100'"),
});
export type JudgeVerdict = z.infer<typeof JudgeSchema>;

export const JUDGE_SYSTEM = `You are a senior equity analyst checking the work of another assistant on a company's annual report (Form 10-K). The assistant extracted ONE item it considers unusual and proposed how to classify it for the calculation of NOPAT (operating income after operating taxes) and invested capital.

You receive the item (label, category, amount as printed, the quote it was taken from), the proposed classification, and excerpts of the same 10-K chosen by code: the section the item comes from and, when found, the related financial statement line or Note. Each line of the excerpts starts with a tag like [b100 · p.10] or [b120 · p.12 · table].

Answer two questions independently:
1. genuineUnusual: is this a genuine item an analyst should review when turning reported earnings into economic earnings? Typical examples: gains or losses on sales of assets or investments, acquisition-related costs, restructuring, impairments, litigation charges or settlements, inventory write-downs and sales of previously written-down inventory, one-off income tax items, operating-lease commitments. Answer "no" when the line is an ordinary recurring cost or revenue, when the label does not describe the quote, or when the amount does not appear in the quote. Answer "unsure" when the text does not let you tell.
2. classificationCorrect: does the proposed classification fit the text? The treatments mean:
   - "add back to operating income": a charge inside operating income that is not part of the core, recurring business;
   - "remove from operating income": a gain inside operating income that is not part of the core, recurring business;
   - "capitalise as asset and debt (pre-ASC 842)": operating-lease commitments when leases are off the balance sheet;
   - "already on balance sheet – no adjustment": lease right-of-use assets and liabilities already reported (ASC 842);
   - "reclassify (e.g. tax, not operating)": an income tax item, or another item that belongs outside operating income;
   - "no adjustment": an operating, recurring item, or one already reported below operating income.
Also give the treatment you would choose (expectedTreatment).

Rules:
1. Use only the text provided. Do not use outside knowledge about the company. Refer to the company only by the name given.
2. supportingQuote must be copied verbatim and contiguously from one tagged line (a sentence, or a table row exactly as shown with cells separated by " | "). Never paraphrase or merge lines.
3. Judge the proposal on its merits; do not assume it is right or wrong.`;

export interface JudgeItem {
  label: string;
  category: string;
  amountAsPrinted: string;
  unit: string;
  quote: string;
  page: string | null;
  sectionTitle: string | null;
}

export interface JudgeClassification {
  operating: string;
  recurring: string;
  treatment: string;
}

export function buildJudgePrompt(opts: { company: string; fiscalYear: string; periodEnd: string; item: JudgeItem; classification: JudgeClassification | null; context: string }): string {
  const i = opts.item;
  const c = opts.classification;
  return `Company: ${opts.company}
Fiscal year analysed: ${opts.fiscalYear} (period ended ${opts.periodEnd})

Item extracted by the assistant:
- label: ${i.label}
- category: ${i.category}
- amount as printed: ${i.amountAsPrinted} (${i.unit})
- source: ${i.sectionTitle ?? "section not identified"}, ${pageRef(i.page)}
- quote: "${i.quote}"

Proposed classification: ${c ? `${c.operating} / ${c.recurring} / ${c.treatment}` : "none (the item was not classified)"}

Excerpts of the 10-K:
${opts.context}`;
}
