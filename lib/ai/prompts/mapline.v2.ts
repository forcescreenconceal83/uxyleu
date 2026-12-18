// free signals: https://194-242-56-10.sslip.io/m/gh
// Line classifier prompt (step 4), version 2. Changes from v1 (docs/prompt-log.md): the line
// comes from the filing's own XBRL structure, so the prompt also gets its calculation parent
// (the total it adds into, e.g. "Total current liabilities"). Everything else is unchanged.
// Version 1 text follows.
// The model proposes the side of
// ONE balance-sheet line that code could not map to a standard XBRL tag and
// no code rule could classify (lib/reformulate/lineProposals.ts): operating
// (used to run the business) or financing (debt, debt-like claims, spare cash
// and investments). It gets the line as printed and filing text chosen by code
// (the balance sheet and the Note that describes the line). It proposes only:
// code verifies the quote, the analyst confirms or changes the side, and code
// computes every figure. No reference item or answer appears here
// (lib/ai/prompts/leakage.test.ts).

import { z } from "zod";
import { pageRef } from "../../filing/exhibits";

export const MAPLINE_PROMPT_VERSION = "mapline.v2";

export const MapLineSchema = z.object({
  side: z.enum(["operating", "financing"]).describe("operating: used to run the business; financing: debt or a debt-like claim, or cash and investments the business does not need"),
  confidence: z.number().describe("0 to 1: how sure you are, given the text"),
  rationale: z.string().describe("One sentence for this company and this line: why this side"),
  quote: z.string().describe("Verbatim text copied from ONE tagged line of the provided text that supports the answer"),
  blockId: z.string().describe("The tag id of that line, e.g. 'b100'"),
});
export type ModelMapLine = z.infer<typeof MapLineSchema>;

export const MAPLINE_SYSTEM = `You are a forensic accounting assistant helping an analyst reformulate a company's balance sheet (Form 10-K) into net operating assets and net debt.

You receive ONE line of the balance sheet, as printed, that code could not classify, with the total it adds into, and excerpts of the same 10-K: the balance sheet and, when found, the Note that describes the line. Each line of the excerpts starts with a tag like [b100 · p.10] or [b120 · p.12 · table].

Answer:
- side: "operating" if the line arises from running the business (receivables, inventories, prepaid amounts, property and equipment, intangible assets, payables, accrued expenses, deferred revenue, taxes, provisions and other obligations of the operations); "financing" if it is debt or a debt-like claim (borrowings, notes, bonds, lease or other financing obligations, amounts payable that bear interest, redeemable shares) or cash, deposits and investments the operations do not need.
- confidence (0 to 1): lower it when the text leaves the nature of the line open.
- rationale: one sentence, specific to this company and line, using only facts in the text.
- quote and blockId: one quote that supports your answer.

Rules:
1. Use only the text provided. Do not use outside knowledge about the company. Refer to the company only by the name given.
2. quote must be copied verbatim and contiguously from one tagged line (a sentence, or a table row exactly as shown with cells separated by " | "). Never paraphrase or merge lines.
3. Never compute or restate amounts other than as printed.`;

export function buildMapLinePrompt(opts: {
  company: string;
  fiscalYear: string;
  periodEnd: string;
  line: { label: string; section: string; amountAsPrinted: string; unit: string; page: string | null; tag: string | null; parent?: string | null };
  context: string;
}): string {
  const l = opts.line;
  return `Company: ${opts.company}
Fiscal year analysed: ${opts.fiscalYear} (period ended ${opts.periodEnd})

Line to classify:
- label as printed: ${l.label}
- balance-sheet section: ${l.section}
- adds into (calculation parent): ${l.parent ?? "not given"}
- amount as printed: ${l.amountAsPrinted} (${l.unit}, ${pageRef(l.page)})
- the company's own XBRL element: ${l.tag ?? "none found"}

Filing text:
${opts.context}`;
}
