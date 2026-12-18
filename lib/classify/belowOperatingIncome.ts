// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
// Evidence that an item is recognized below operating income (docs/decisions.md, "Step 3: rule below
// operating income"): it is already outside operating income and NOPAT, so adding it back or removing it
// would count it twice. Two kinds of evidence, found by code:
//   - wording: a sentence that says the item is recognized in other income (expense), interest and other,
//     non-operating income or below operating income — the item's own quote, the AI's verified supporting
//     quote, or a sentence of its Note that names the same thing (a shared word with the item's label);
//   - XBRL: the item's amount is this year's value of a non-operating element of the 10-K
//     (gains and losses on investments, other non-operating income).
// Pure, unit-tested.

const VERB = String.raw`(?:recogni[sz]ed|recorded|included|reported|presented|classified|reflected)`;
const WHERE = String.raw`(?:in|within|as (?:a )?(?:part|component) of|under)`;
/** A line outside operating income; "other operating income" never matches (no "operating" right after "other"). */
const LINE = String.raw`(?:(?:interest(?:,)? and )?other income(?: \(expense\)| and expense| \(loss\))?(?:, net)?|interest and other(?: income)?(?: \(expense\))?, net|non-?operating (?:income|expense|items)(?: \(expense\)| \(income\))?(?:, net)?|below operating income)`;
const SAYS_BELOW = new RegExp(String.raw`\b${VERB}\b[^.;]{0,40}?\b(?:${WHERE}\s+(?:the line\s+|our\s+|the\s+)?[“"']?(${LINE})|(below operating income))`, "i");

/** Elements whose value is outside operating income: gains and losses on investments, other non-operating income. */
export const NONOPERATING_TAGS = [
  "GainLossOnInvestments",
  "EquitySecuritiesFvNiGainLoss",
  "EquitySecuritiesFvNiRealizedGainLoss",
  "EquitySecuritiesFvNiUnrealizedGainLoss",
  "DebtAndEquitySecuritiesGainLoss",
  "MarketableSecuritiesRealizedGainLossExcludingOtherThanTemporaryImpairments",
  "GainLossOnSaleOfOtherInvestments",
  "OtherNonoperatingIncomeExpense",
  "NonoperatingIncomeExpense",
];

export interface NonoperatingFact {
  tag: string;
  /** This year's value, M$ (as reported). */
  valueM: number;
}

export interface BelowEvidence {
  via: "wording" | "xbrl";
  /** The line named ("Other income, net") or the element ("us-gaap:GainLossOnInvestments"). */
  line: string;
  /** The sentence (wording), or the element and its value (XBRL). */
  text: string;
  source: "extraction quote" | "supporting quote" | "Note" | "XBRL";
}

export interface BelowInput {
  label: string;
  amountM: number | null;
  /** The item's own quote (step 2). */
  quote: string;
  /** The AI's supporting quote, only when code found it in the filing. */
  supportingQuote: string | null;
  /** The text of the item's Note or section, sentence by sentence or block by block. */
  noteText: string[];
}

const STOP = new Set(["about", "after", "amount", "amounts", "based", "certain", "other", "their", "these", "those", "which", "within", "years", "fiscal", "income", "expense", "expenses", "total", "under", "related", "including", "investments"]);
/** Content words of a text (5+ letters, singular-ish): what a sentence must share with the item's label. */
const words = (t: string) => new Set((t.toLowerCase().match(/[a-z][a-z-]{4,}/g) ?? []).map((w) => w.replace(/(?:ies)$/, "y").replace(/s$/, "")).filter((w) => !STOP.has(w)));

/** The line a sentence says the item is recognized in, or null. */
export function saysBelow(sentence: string): string | null {
  const m = SAYS_BELOW.exec(sentence);
  return m ? (m[1] ?? m[2]) : null;
}

const sentences = (text: string) => text.split(/(?<=[.;])\s+(?=[A-Z(“"])/);

/** Why the item is recognized below operating income, or null when nothing says so. */
export function belowOperatingIncome(item: BelowInput, facts: NonoperatingFact[] = []): BelowEvidence | null {
  const labelWords = words(item.label);
  const shares = (s: string) => [...words(s)].some((w) => labelWords.has(w));
  const own = sentences(item.quote).map((s) => ({ s, line: saysBelow(s) })).find((x) => x.line);
  if (own) return { via: "wording", line: own.line!, text: own.s.trim(), source: "extraction quote" };
  if (item.supportingQuote) {
    const x = sentences(item.supportingQuote).map((s) => ({ s, line: saysBelow(s) })).find((y) => y.line && shares(y.s));
    if (x) return { via: "wording", line: x.line!, text: x.s.trim(), source: "supporting quote" };
  }
  for (const block of item.noteText) {
    const x = sentences(block).map((s) => ({ s, line: saysBelow(s) })).find((y) => y.line && shares(y.s));
    if (x) return { via: "wording", line: x.line!, text: x.s.trim(), source: "Note" };
  }
  if (item.amountM !== null && item.amountM !== 0) {
    const a = Math.abs(item.amountM);
    const tol = Math.max(0.5, a * 0.0005);
    const f = facts.find((x) => Math.abs(Math.abs(x.valueM) - a) <= tol);
    if (f) return { via: "xbrl", line: `us-gaap:${f.tag}`, text: `us-gaap:${f.tag} = ${f.valueM.toLocaleString("en-US", { maximumFractionDigits: 1 })} M$ this year in the 10-K's XBRL`, source: "XBRL" };
  }
  return null;
}

/** The rule's reason, with its evidence. */
export const belowReason = (e: BelowEvidence) =>
  `Below-operating-income rule: recognized below operating income (${e.via === "xbrl" ? e.text : `${e.source}: “${e.text.length > 220 ? `${e.text.slice(0, 217)}…` : e.text}”`}): already outside NOPAT; adjusting it would count it twice.`;
