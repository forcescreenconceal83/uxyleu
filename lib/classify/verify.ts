// Code check of one AI classification (CLAUDE.md rules 2-3): the supporting
// quote must be in the filing text the model was given, the code rules
// override the AI where they apply, and the effects on NOPAT and invested
// capital are computed here from the treatment, never taken from the model.
// Pure, unit-tested.

import { sectionAt, type FilingDocument } from "../filing/document";
import type { LeaseRegimeResult } from "../filing/leaseRegime";
import { itemNature } from "../format";
import type { BlockRange } from "../ai/chunks";
import type { ModelClassification, Treatment } from "../ai/prompts/classify";
import type { Effect } from "../ai/prompts/current";
import type { ExtractedItem } from "../ai/verify";
import { locateQuote } from "../ai/verify";
import { belowOperatingIncome, type BelowEvidence, type NonoperatingFact } from "./belowOperatingIncome";
import { RECURRENCE_REASON, severalYears } from "./recurrence";
import { applyRule, ruleFor, type ClassValue, type RuleId } from "./rules";

export type ClassifyFlag = "supporting_quote_not_found" | "block_id_corrected" | "line_tag_removed" | "confidence_out_of_range" | "rule_override" | "treatment_conflict" | "rationale_missing" | "reported_several_years";

export const CLASSIFY_FLAG_TEXT: Record<ClassifyFlag, string> = {
  supporting_quote_not_found: "The supporting quote was not found in the filing text sent",
  block_id_corrected: "AI cited another block; code found the quote nearby",
  line_tag_removed: "AI copied the line tag (e.g. “[b849 · p.76 · table]”) into the quote; code removed it before checking",
  confidence_out_of_range: "Confidence outside 0–1 (clamped)",
  rule_override: "A code rule replaced the AI's answer",
  treatment_conflict: "The treatment does not fit the classification",
  rationale_missing: "AI gave no rationale",
  reported_several_years: "Non-recurring, but the quote reports the item for several years: sent to the analyst",
};

export interface Classification extends ClassValue {
  itemId: string;
  /** The model's own answer, before code rules. */
  ai: ClassValue;
  /** `below`: the evidence of the below-operating-income rule (step 4 locates the item with it). */
  rule: { id: RuleId; reason: string; overrode: boolean; below?: BelowEvidence } | null;
  /**
   * Recurrence rule (lib/classify/recurrence.ts): the classification is non-recurring but the item's quote
   * reports it for several years. Nothing is changed; its confidence counts as below the threshold, so the
   * item is reviewed. Absent on classifications made before the rule.
   */
  recurrence?: { years: string[]; text: string; reason: string } | null;
  effectOnNopat: Effect;
  effectOnInvestedCapital: Effect;
  confidence: number;
  rationale: string;
  supportingQuote: string;
  quoteVerified: boolean;
  blockIndex: number | null;
  page: string | null;
  sectionId: string | null;
  flags: ClassifyFlag[];
  /** The step-2 amount (M$) the item had when it was classified. */
  amountM: number | null;
  provider: string;
  model: string;
  promptVersion: string;
  usage: { inputTokens: number; outputTokens: number; totalTokens: number };
  contextTokens: number;
  computedAt: string;
}

/** The item fields the classifier and its rules use. */
export type ClassifyItem = Pick<ExtractedItem, "id" | "label" | "category" | "amountAsPrinted" | "amountM" | "quote" | "blockIndex" | "page" | "sectionId" | "negative"> & {
  unit: string;
  sectionTitle: string | null;
  proposedAdjustment: string | null;
};

const FIXED: Record<Exclude<Treatment, "reclassify (e.g. tax, not operating)">, { nopat: Effect; investedCapital: Effect }> = {
  "add back to operating income": { nopat: "increase", investedCapital: "none" },
  "remove from operating income": { nopat: "decrease", investedCapital: "none" },
  "capitalise as asset and debt (pre-ASC 842)": { nopat: "increase", investedCapital: "increase" },
  "already on balance sheet – no adjustment": { nopat: "none", investedCapital: "none" },
  "no adjustment": { nopat: "none", investedCapital: "none" },
};

/**
 * Direction of each treatment (docs/decisions.md). Reclassifying moves the
 * item out of the operating items: a charge or loss out of NOPAT raises it,
 * a gain or benefit lowers it; "unclear" when code cannot tell which it is.
 */
export function treatmentEffects(treatment: Treatment, item: Parameters<typeof itemNature>[0], context = ""): { nopat: Effect; investedCapital: Effect } {
  if (treatment !== "reclassify (e.g. tax, not operating)") return FIXED[treatment];
  const nature = itemNature(item, context);
  const text = `${item.label} ${item.quote}`;
  // A valuation allowance released is a tax benefit; one established or increased is a charge.
  if (/\breleas(?:e|ed|es|ing)\b[^.]*\bvaluation allowance|valuation allowance[^.]*\breleas(?:e|ed|es|ing)\b/i.test(text)) return { nopat: "decrease", investedCapital: "none" };
  const charge = nature === "charge" || nature === "loss" || (nature === "unclear" && /\b(?:charges?|expenses?)\b/i.test(text) && !/\bbenefits?\b/i.test(text));
  const gain = nature === "gain" || nature === "recovery" || (nature === "unclear" && /\bbenefits?\b/i.test(text) && !/\bcharges?\b/i.test(text));
  return { nopat: charge ? "increase" : gain ? "decrease" : "unclear", investedCapital: "none" };
}

/** A treatment that contradicts the classification (or the item's kind). */
export function treatmentConflict(v: ClassValue, category: string): boolean {
  const adjusts = v.treatment === "add back to operating income" || v.treatment === "remove from operating income";
  if (v.operating === "operating" && v.recurring === "recurring" && adjusts) return true;
  const leaseTreatment = v.treatment === "capitalise as asset and debt (pre-ASC 842)" || v.treatment === "already on balance sheet – no adjustment";
  return leaseTreatment && category !== "operating_leases";
}

/** The text blocks of the item's Note or section near the item (±40 blocks): where the filing may say where it is recognized. */
function noteText(doc: FilingDocument, blockIndex: number | null): string[] {
  if (blockIndex === null) return [];
  const s = sectionAt(doc.sections, blockIndex);
  const from = Math.max(s?.start ?? 0, blockIndex - 40);
  const to = Math.min(s?.end ?? doc.blocks.length, blockIndex + 41);
  return doc.blocks.slice(from, to).flatMap((b) => (b.kind === "text" ? [b.text] : []));
}

/** "[b849 · p.76 · table] " at the start of a quote: the tag of the line, as rendered for the model. */
const LINE_TAG = /^\s*\[b(\d+)(?:\s*·[^\]]*)?\]\s*/;

export function verifyClassification(
  doc: FilingDocument,
  ranges: BlockRange[],
  raw: ModelClassification,
  item: ClassifyItem,
  lease: LeaseRegimeResult | null,
  meta: { provider: string; model: string; promptVersion: string; usage: Classification["usage"]; contextTokens: number; computedAt: string; signContext?: string; nonoperating?: NonoperatingFact[] },
): Classification {
  const flags: ClassifyFlag[] = [];
  // The input lines start with a tag; a quote that copies it is verbatim after the tag.
  const tag = LINE_TAG.exec(raw.supportingQuote);
  const quote = tag ? raw.supportingQuote.slice(tag[0].length) : raw.supportingQuote;
  const blockId = tag ? `b${tag[1]}` : raw.blockId;
  if (tag) flags.push("line_tag_removed");
  const found = locateQuote(doc, ranges, blockId, quote);
  if (!found) flags.push("supporting_quote_not_found");
  else if (found.corrected) flags.push("block_id_corrected");
  const confidence = Math.min(1, Math.max(0, raw.confidence));
  if (confidence !== raw.confidence) flags.push("confidence_out_of_range");
  if (!raw.rationale.trim()) flags.push("rationale_missing");

  const ai: ClassValue = { operating: raw.operating, recurring: raw.recurring, treatment: raw.treatment };
  const below = belowOperatingIncome(
    { label: item.label, amountM: item.amountM, quote: item.quote, supportingQuote: found ? quote : null, noteText: noteText(doc, item.blockIndex) },
    meta.nonoperating ?? [],
  );
  const rule = ruleFor({ ...item, below }, lease);
  const { value, overrode } = applyRule(ai, rule);
  if (overrode) flags.push("rule_override");
  if (treatmentConflict(value, item.category)) flags.push("treatment_conflict");
  const several = value.recurring === "non-recurring" ? severalYears(item.quote) : null;
  if (several) flags.push("reported_several_years");
  const effects = treatmentEffects(value.treatment, item, meta.signContext);
  const blockIndex = found?.blockIndex ?? null;

  return {
    itemId: item.id,
    ...value,
    ai,
    rule: rule ? { id: rule.id, reason: rule.reason, overrode, ...(rule.id === "below-operating-income" && below ? { below } : {}) } : null,
    recurrence: several ? { ...several, reason: RECURRENCE_REASON } : null,
    effectOnNopat: effects.nopat,
    effectOnInvestedCapital: effects.investedCapital,
    confidence,
    rationale: raw.rationale.trim(),
    supportingQuote: quote,
    quoteVerified: !!found,
    blockIndex,
    page: blockIndex === null ? null : doc.blocks[blockIndex].page,
    sectionId: blockIndex === null ? null : (sectionAt(doc.sections, blockIndex)?.id ?? null),
    flags,
    amountM: item.amountM,
    provider: meta.provider,
    model: meta.model,
    promptVersion: meta.promptVersion,
    usage: meta.usage,
    contextTokens: meta.contextTokens,
    computedAt: meta.computedAt,
  };
}
