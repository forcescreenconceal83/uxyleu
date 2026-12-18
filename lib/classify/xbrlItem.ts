// A one-off tax item proposed by code from XBRL (lib/finance/taxItems.ts), as
// a step-3 item with its classification by the tax rule: no model call. It has
// no quote in the 10-K, so it starts "unverified" and can only be accepted with
// a note (CLAUDE.md rule 3); then step 4 takes it out of tax like any tax item.
// Pure, unit-tested.

import type { ExtractedItem } from "../ai/verify";
import type { TaxItemProposal } from "../finance/taxItems";
import type { Classification } from "./verify";

export const XBRL_TAX_VERSION = "xbrl-tax.v1";

const num = (n: number) => `${n < 0 ? "−" : ""}${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`;

export const xbrlItemId = (accession: string, p: TaxItemProposal) => `xbrl:${accession}:${p.tag}`;

export function xbrlTaxItem(p: TaxItemProposal, accession: string): { item: ExtractedItem; classification: Classification } {
  const benefit = p.amountM < 0;
  const id = xbrlItemId(accession, p);
  const label = `${p.label} (tax ${benefit ? "benefit" : "charge"})`;
  const quote = `XBRL ${p.tag}, accession ${accession}: ${p.calc} M$ (income-taxes Note, rate reconciliation)`;
  const amountM = Math.abs(p.amountM);
  const item: ExtractedItem = {
    id,
    label,
    category: "tax_item",
    amountAsPrinted: num(p.amountM),
    unit: "millions",
    amountM,
    negative: benefit,
    conversion: p.derived ? `${p.calc} M$ (derived by code)` : null,
    sourceType: "xbrl",
    quote,
    blockIndex: null,
    sectionId: null,
    sectionTitle: "Income taxes (XBRL)",
    page: null,
    confidence: 1,
    rationale: `A one-off tax ${benefit ? "benefit" : "charge"} in the rate reconciliation: it distorts the effective rate, so it is taken out of income tax.`,
    summary: `${p.label}, from the company's XBRL rate reconciliation (${p.tag}).`,
    proposedAdjustment: "reclassify out of income tax",
    effectOnNopat: benefit ? "decrease" : "increase",
    effectOnInvestedCapital: "none",
    status: "unverified",
    flags: ["from_xbrl"],
    alsoFound: [],
    provider: "code",
    model: "xbrl",
    promptVersion: XBRL_TAX_VERSION,
    chunkTokens: 0,
  };
  const value = { operating: "non-operating", recurring: "non-recurring", treatment: "reclassify (e.g. tax, not operating)" } as const;
  const classification: Classification = {
    itemId: id,
    ...value,
    ai: value,
    rule: { id: "tax-item", reason: "Tax rule: an income tax item is not part of operating income; it is kept out of NOPAT's operating items.", overrode: false },
    effectOnNopat: benefit ? "decrease" : "increase",
    effectOnInvestedCapital: "none",
    confidence: 1,
    rationale: "Proposed by code from the XBRL rate reconciliation (no model call).",
    supportingQuote: quote,
    quoteVerified: false,
    blockIndex: null,
    page: null,
    sectionId: null,
    flags: [],
    amountM,
    provider: "code",
    model: "xbrl",
    promptVersion: XBRL_TAX_VERSION,
    usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
    contextTokens: 0,
    computedAt: new Date(0).toISOString(),
  };
  return { item, classification };
}
