// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
// Footnote extractor prompt, version 1. The model only proposes items; code
// verifies every quote, page and amount (lib/ai/verify.ts). Record each
// version's accuracy in docs/prompt-log.md.

import { z } from "zod";

export const PROMPT_VERSION = "extract.v1";

export const CATEGORIES = [
  "inventory_writedown",
  "inventory_recovery",
  "gain_loss_sale",
  "acquisition_costs",
  "restructuring",
  "impairment",
  "litigation",
  "operating_leases",
  "other",
] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABELS: Record<Category, string> = {
  inventory_writedown: "Inventory write-down",
  inventory_recovery: "Inventory recovery",
  gain_loss_sale: "Gain / loss on sale",
  acquisition_costs: "Acquisition costs",
  restructuring: "Restructuring",
  impairment: "Impairment",
  litigation: "Litigation",
  operating_leases: "Operating leases",
  other: "Other",
};

// Plain JSON-Schema-friendly shapes only (no min/max): every provider's
// structured-output mode accepts them. Ranges are enforced in code.
export const ExtractedItemSchema = z.object({
  label: z.string().describe("Short name of the item, e.g. 'Inventory provisions charged to cost of sales'"),
  category: z.enum(CATEGORIES),
  amountAsPrinted: z.string().describe("The figure for the fiscal year analysed, exactly as printed, e.g. '$59.4' or '(16,549)'"),
  unit: z.enum(["thousands", "millions", "units"]),
  sourceType: z.enum(["sentence", "table-row"]),
  quote: z.string().describe("Verbatim text copied from ONE block line: the full sentence, or the full table row as shown"),
  blockId: z.string().describe("The block tag of the line containing the quote, e.g. 'b412'"),
  confidence: z.number().describe("0 to 1"),
  rationale: z.string().describe("One line: why this item distorts operating earnings or invested capital"),
});

export const ExtractOutputSchema = z.object({ items: z.array(ExtractedItemSchema) });
export type ModelItem = z.infer<typeof ExtractedItemSchema>;

export const SYSTEM = `You are a forensic accounting assistant reading one excerpt of a company's annual report (Form 10-K).

Your task: list the unusual or non-recurring items that distort operating earnings or invested capital, so an analyst can adjust reported earnings into economic earnings. Look for:
- inventory_writedown: inventory provisions, write-downs or reserves charged to cost of sales
- inventory_recovery: sales of inventory that was previously written off or written down
- gain_loss_sale: gains or losses on the sale or disposal of assets, businesses or investments
- acquisition_costs: acquisition-related costs, transaction and integration expenses
- restructuring: restructuring, severance, exit or relocation charges
- impairment: impairment of goodwill, intangibles, investments or long-lived assets
- litigation: litigation, settlement or legal charges and accruals
- operating_leases: future minimum payments under non-cancelable operating leases (report the TOTAL)
- other: any other clearly unusual or non-recurring item

Rules:
1. Use only the text given. Each input line starts with a tag like [b412 · p.29] or [b498 · p.51 · table]. Set blockId to the tag's id ("b412").
2. quote must be copied verbatim and contiguously from one line: the whole sentence that contains the amount, or the whole table row exactly as shown (cells separated by " | "). Never paraphrase, shorten numbers, fix typos or merge lines.
3. Report the amount for the fiscal year being analysed only (the most recent year; the first numeric column of a table). amountAsPrinted is that figure exactly as it appears in the quote, keeping parentheses.
4. unit is "millions" when the text says million, "thousands" when the table is in thousands, otherwise "units".
5. One item per distinct economic item. Skip ordinary recurring items (revenue, regular depreciation, routine stock-based compensation, normal operating expenses).
6. confidence (0 to 1) reflects both that the item is unusual and that the quote is exact.
7. If nothing qualifies, return {"items": []}. Never invent text or numbers.`;

export function buildPrompt(opts: { company: string; fiscalYear: string; periodEnd: string; excerpt: string }): string {
  return `Company: ${opts.company}
Fiscal year analysed: ${opts.fiscalYear} (period ended ${opts.periodEnd})

Excerpt:
${opts.excerpt}`;
}

export function buildRegeneratePrompt(opts: {
  company: string;
  fiscalYear: string;
  periodEnd: string;
  excerpt: string;
  item: { label: string; blockId: string };
}): string {
  return `${buildPrompt(opts)}

Re-examine only this previously proposed item: "${opts.item.label}" (near ${opts.item.blockId}). Return at most one item for it, with a verbatim quote, or {"items": []} if it does not qualify.`;
}
