// Footnote extractor prompt, version 5.
// Changes from v4 (see docs/prompt-log.md): one-off income tax items were not
// a category, so a valuation-allowance release that made the effective rate
// −128% was never proposed and step 4 had no way to take it out of tax. v5
// adds the category "tax_item" (valuation-allowance releases or charges,
// one-time transition taxes, tax settlements, tax recoveries ordered by a government, read in
// the income-taxes Note) and the adjustment "reclassify out of income tax".
// Code still decides the direction from the item's nature and keeps the item
// out of operating income (lib/classify/rules.ts, the tax-item rule).
// Everything else is unchanged from v4.

import { z } from "zod";
import { CATEGORIES as V1_CATEGORIES, CATEGORY_LABELS as V1_LABELS } from "./extract.v1";

export const PROMPT_VERSION = "extract.v5";

export const CATEGORIES = [...V1_CATEGORIES.filter((c) => c !== "other"), "tax_item", "other"] as const;
export type Category = (typeof CATEGORIES)[number];
export const CATEGORY_LABELS: Record<Category, string> = { ...V1_LABELS, tax_item: "One-off tax item" };

export const ADJUSTMENTS = [
  "add back to operating income",
  "remove from operating income",
  "capitalise as asset and debt",
  "already on balance sheet – no adjustment",
  "reclassify out of income tax",
  "no adjustment",
] as const;
export type ProposedAdjustment = (typeof ADJUSTMENTS)[number];

export const EFFECTS = ["increase", "decrease", "none", "unclear"] as const;
export type Effect = (typeof EFFECTS)[number];

export const ExtractedItemSchema = z.object({
  quote: z.string().describe("Verbatim text copied from ONE block line: the full sentence, or the full table row as shown"),
  blockId: z.string().describe("The block tag of the line containing the quote, e.g. 'b100'"),
  sourceType: z.enum(["sentence", "table-row"]),
  label: z
    .string()
    .describe("The item's own name as the filing words it (a table row's label or the sentence's subject), e.g. 'Severance costs for the closure of a manufacturing site'. Never a category id."),
  summary: z.string().describe("One plain-English sentence for this company: what the amount relates to (which plan, business, lawsuit, asset or acquisition)"),
  category: z.enum(CATEGORIES),
  amountAsPrinted: z.string().describe("The figure for the fiscal year analysed, exactly as printed, e.g. '$12.3' or '(4,567)'"),
  unit: z.enum(["billions", "millions", "thousands", "units"]),
  proposedAdjustment: z.enum(ADJUSTMENTS),
  effectOnNopat: z.enum(EFFECTS).describe("Direction of the proposed adjustment on NOPAT"),
  effectOnInvestedCapital: z.enum(EFFECTS).describe("Direction of the proposed adjustment on invested capital"),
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
- operating_leases: future minimum payments under non-cancelable operating leases (report the total)
- tax_item: one-off income tax items, mostly in the income-taxes Note and its rate reconciliation: releases or charges of a valuation allowance on deferred tax assets, one-time transition or repatriation taxes, remeasurement of deferred taxes for a change in tax law, tax settlements, recoveries of past tax benefits ordered by a government or regulator
- other: any other clearly unusual or non-recurring item

Be thorough rather than conservative. Include impairments, gains and losses on investments and other non-recurring items even when they are small: the analyst will reject what is immaterial, but an item you leave out is lost.

Rules:
1. Use only the text given. Each input line starts with a tag like [b100 · p.10] or [b120 · p.12 · table]. Set blockId to the tag's id ("b100").
2. quote must be copied verbatim and contiguously from one line: the whole sentence that contains the amount, or the whole table row exactly as shown (cells separated by " | "). Never paraphrase, shorten numbers, fix typos or merge lines.
3. When the same amount is disclosed both in Management's Discussion and Analysis and in a Note to the financial statements (or in a financial statement), quote the Note (or the statement) as the source.
4. Report the amount for the fiscal year being analysed only (the most recent year; the first numeric column of a table). amountAsPrinted is that figure exactly as it appears in the quote, keeping parentheses.
5. unit is the scale the filing gives the figure: "billions" when the text says billion or bn, or the table is "(In billions)"; "millions" when it says million or the table is in millions; "thousands" when the table is in thousands; otherwise "units".
6. One item per distinct economic item. Skip ordinary recurring items (revenue, regular depreciation, routine stock-based compensation, normal operating expenses).
7. label is the name the filing itself gives the item: for a table row, its row label; for a sentence, what the amount is. Write it for a human reader. Never use a category id (such as "restructuring" or "inventory_writedown") as the label.
8. summary is one sentence in plain English saying what this amount relates to for this company, using only facts stated in the excerpt (which plan, business, lawsuit, asset or acquisition). Never leave it empty.
9. proposedAdjustment: "add back to operating income" for non-recurring charges and losses; "remove from operating income" for non-recurring gains and recoveries; "capitalise as asset and debt" for operating lease commitments that are off the balance sheet; "already on balance sheet – no adjustment" for leases shown on the balance sheet as right-of-use assets and lease liabilities; "reclassify out of income tax" for tax_item (a one-off tax benefit or charge is taken out of income tax, never out of operating income); "no adjustment" otherwise. effectOnNopat and effectOnInvestedCapital give the direction of that adjustment ("unclear" if the excerpt does not tell).
10. confidence (0 to 1) reflects both that the item is unusual and that the quote is exact. rationale is one line on why the item distorts operating earnings or invested capital.
11. If nothing qualifies, return {"items": []}. Never invent text or numbers.`;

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

Re-examine only this previously proposed item: "${opts.item.label}" (near ${opts.item.blockId}). Return at most one item for it, with a verbatim quote and a real label, or {"items": []} if it does not qualify.`;
}
