// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
// Code rules that override the classifier where they apply (CLAUDE.md rule 2
// and §5). The AI's own answer is kept beside the rule's, and an override
// sends the item to the "To decide" queue. Pure, unit-tested.
// - Leases: the regime detected from the filing (lib/filing/leaseRegime.ts)
//   decides between capitalising (pre-ASC 842) and "already on balance sheet".
// - Income tax items (e.g. a one-time tax charge in the income-taxes Note) are
//   never operating: they are reclassified out of operating income.
// - An item recognized below operating income (lib/classify/belowOperatingIncome.ts)
//   is already outside NOPAT: no adjustment, or it would count twice.

import type { LeaseRegimeResult } from "../filing/leaseRegime";
import type { ClassificationValue } from "../journal";
import type { Treatment } from "../ai/prompts/classify";
import { belowReason, type BelowEvidence } from "./belowOperatingIncome";

export type ClassValue = ClassificationValue & { treatment: Treatment };

export type RuleId = "lease-asc840" | "lease-asc842" | "tax-item" | "below-operating-income";

export interface RuleResult {
  id: RuleId;
  /** The fields the rule sets; the others keep the AI's answer. */
  sets: Partial<ClassValue>;
  reason: string;
}

export interface RuleItem {
  category: string;
  label: string;
  quote: string;
  sectionTitle: string | null;
  /** Evidence that the item is recognized below operating income, found by code (verify.ts). */
  below?: BelowEvidence | null;
}

// Phrases that name an income tax item. "taxes" alone, "net of tax" or
// "pre-tax" do not (they qualify an operating amount).
const TAX_PHRASE =
  /\b(?:income[- ]tax(?:es)?|tax (?:charge|benefit|expense|provision|payable|settlement)s?|provision for (?:income )?taxes|deferred tax(?:es)?|state aid|repatriation tax|transition tax|tax cuts and jobs act|uncertain tax positions?|unrecognized tax benefits?|valuation allowance)\b/i;
const TAX_QUALIFIER = /\b(?:net of (?:income )?tax(?:es)?(?: benefits?)?(?: of \$?[\d.,]+(?: (?:million|billion))?)?|after[- ]tax|pre[- ]tax|before (?:income )?tax(?:es)?)\b/gi;
const TAX_NOTE = /\bincome tax(?:es)?\b/i;

/** The item is an income tax item: it sits in the income-taxes Note, or its label or quote names one. */
export function isTaxItem(item: RuleItem): boolean {
  if (item.category === "operating_leases") return false;
  if (item.category === "tax_item") return true;
  if (item.sectionTitle && TAX_NOTE.test(item.sectionTitle)) return true;
  return [item.label, item.quote].some((t) => TAX_PHRASE.test(t.replace(TAX_QUALIFIER, " ")));
}

/** The rule that applies to this item, if any. */
export function ruleFor(item: RuleItem, lease: LeaseRegimeResult | null): RuleResult | null {
  if (item.category === "operating_leases" && lease) {
    return lease.regime === "asc842"
      ? {
          id: "lease-asc842",
          sets: { operating: "operating", recurring: "recurring", treatment: "already on balance sheet – no adjustment" },
          reason: `Lease rule: ${lease.summary}. Right-of-use assets and lease liabilities are already on the balance sheet; capitalising again would double count.`,
        }
      : {
          id: "lease-asc840",
          sets: { operating: "operating", recurring: "recurring", treatment: "capitalise as asset and debt (pre-ASC 842)" },
          reason: `Lease rule: ${lease.summary}. Operating leases are off the balance sheet, so the commitments are capitalised.`,
        };
  }
  if (isTaxItem(item)) {
    return {
      id: "tax-item",
      sets: { operating: "non-operating", treatment: "reclassify (e.g. tax, not operating)" },
      reason: "Tax rule: an income tax item is not part of operating income (nor operating litigation); it is kept out of NOPAT's operating items.",
    };
  }
  if (item.below) {
    return { id: "below-operating-income", sets: { operating: "non-operating", treatment: "no adjustment" }, reason: belowReason(item.below) };
  }
  return null;
}

/** The AI's answer with the rule applied; `overrode` when the rule changed any field. */
export function applyRule(ai: ClassValue, rule: RuleResult | null): { value: ClassValue; overrode: boolean } {
  if (!rule) return { value: ai, overrode: false };
  const value = { ...ai, ...rule.sets };
  return { value, overrode: value.operating !== ai.operating || value.recurring !== ai.recurring || value.treatment !== ai.treatment };
}
