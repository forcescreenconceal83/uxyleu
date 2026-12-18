// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
// "Explain" prompt, version 3. Changes from v2 (docs/prompt-log.md): the model also gets the item's
// classification in force when there is one (the AI's, a code rule's with its reason, or the analyst's),
// and must not propose an adjustment that contradicts it — e.g. no add back for an item a rule found
// recognized below operating income, which would count it twice. Schema and output fields unchanged.
// No company, reference item or answer appears here (lib/ai/prompts/leakage.test.ts).

import { buildExplainPrompt as buildV2, EXPLAIN_SYSTEM as V2_SYSTEM } from "./explain.v2";

export { EXPLAIN_FIELDS, ExplanationSchema, NOT_STATED, type ExplainField, type Explanation } from "./explain.v2";

export const EXPLAIN_PROMPT_VERSION = "explain.v3";

/** The item's classification in force, as step 3 shows it. */
export interface ExplainClassification {
  operating: string;
  recurring: string;
  treatment: string;
  /** Who set it: the classifier, a code rule (with its reason) or the analyst. */
  by: "ai" | "rule" | "analyst";
  rule?: string | null;
}

export const EXPLAIN_SYSTEM = `${V2_SYSTEM}
6. When the item already has a classification (given below the item), proposedAdjustment must not contradict its treatment, and adjustmentReason must follow it. When a code rule says the item is recognized below operating income, it is already outside operating income and NOPAT: propose "no adjustment" and say so, since adding it back or removing it would count it twice.`;

const BY: Record<ExplainClassification["by"], string> = { ai: "proposed by the classifier", rule: "set by a code rule", analyst: "decided by the analyst" };

export function buildExplainPrompt(opts: Parameters<typeof buildV2>[0] & { classification?: ExplainClassification | null }): string {
  const c = opts.classification;
  const text = buildV2(opts);
  if (!c) return text;
  const at = text.indexOf("\n\nFiling text:");
  const block = `\n\nClassification in force (${BY[c.by]}):\n- operating: ${c.operating}\n- recurring: ${c.recurring}\n- treatment: ${c.treatment}${c.rule ? `\n- code rule: ${c.rule}` : ""}`;
  return at < 0 ? `${text}${block}` : `${text.slice(0, at)}${block}${text.slice(at)}`;
}
