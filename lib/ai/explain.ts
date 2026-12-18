// free signals: https://194-242-56-10.sslip.io/m/gh
// Code check of an AI explanation (CLAUDE.md rules 2-3): every evidence quote
// must be found verbatim in the filing text the model was given, with the same
// normalisation as extraction. Pure, unit-tested.

import { sectionAt, type FilingDocument } from "../filing/document";
import type { BlockRange } from "./chunks";
import { EXPLAIN_FIELDS, NOT_STATED, type ExplainField, type Explanation } from "./prompts/explain";
import { locateQuote, normalize } from "./verify";

export interface CheckedEvidence {
  supports: ExplainField;
  quote: string;
  verified: boolean;
  blockIndex: number | null;
  page: string | null;
  sectionId: string | null;
  /** The model cited another block; code found the quote nearby. */
  corrected: boolean;
}

export interface CheckedExplanation extends Omit<Explanation, "evidence"> {
  evidence: CheckedEvidence[];
  /** "verified": every evidence quote was found; else "partly unverified". */
  status: "verified" | "partly unverified";
  /** Headings whose cited quotes were not found in the filing text. */
  unsupported: ExplainField[];
  /** Headings with no quote cited at all (shown as "no quote cited"). */
  uncited: ExplainField[];
  /** Proper names in the prose that are not in the filing text sent (possible outside knowledge). */
  ungrounded: string[];
  verificationRate: number;
  itemId: string;
  accession: string;
  promptVersion: string;
  provider: string;
  model: string;
  usage: { inputTokens: number; outputTokens: number; totalTokens: number };
  contextTokens: number;
  computedAt: string;
}

// Abbreviations and terms of the analysis itself, not facts about the company.
const ALLOWED_NAMES = new Set(["nopat", "roic", "wacc", "ebit", "ebitda", "gaap", "us gaap", "u.s. gaap", "md&a", "sec", "asc", "asc 840", "asc 842", "not stated in the filing"]);
// Generic names of the financial statements (any filing has them).
const STATEMENT_NAME = /^(?:consolidated )?(?:statements? of [a-z' ]+|balance sheets?|income statements?|cash flow statements?)$/;

// Accounting and financial vocabulary: a capitalised run made only of these
// words ("Operating Income", "Free Cash Flow", "Cost of Revenue", "ASC 842")
// is a generic term, not a proper name, so it is never "outside knowledge".
const FINANCE_WORDS = new Set(
  (
    "operating income net gross margin margins profit profits loss losses gain gains cost costs revenue revenues sales " +
    "free cash flow flows expense expenses total assets asset liabilities liability equity shareholders stockholders " +
    "retained earnings goodwill intangible intangibles accounts receivable payable inventory inventories depreciation " +
    "amortization capital expenditures capex per share shares diluted basic fiscal year years quarter quarters statement statements " +
    "balance sheet sheets comprehensive invested nopat roic wacc roe roa ebit ebitda gaap us u.s. ifrs asc sec fasb note notes item " +
    "form 10-k management's discussion analysis md&a operations results financial consolidated other non-operating nonoperating " +
    "adjusted economic impairment impairments restructuring lease leases right-of-use rou deferred tax taxes income-tax provision " +
    "provisions interest debt dividends contingencies commitments acquisition acquisitions segment segments reportable research " +
    "development r&d general administrative selling marketing working current non-current long-term short-term cash-flow " +
    "accrued accrual accruals reserve reserves allowance write-down write-downs write-off stock-based compensation return " +
    "on of the and & fair value investments investment securities marketable property plant equipment pp&e opex sg&a " +
    // Calendar words are capitalised but name nothing about the company.
    "january february march april may june july august september october november december " +
    "monday tuesday wednesday thursday friday saturday sunday"
  ).split(" "),
);
const isFinanceTerm = (n: string) =>
  n.split(" ").every((w) => FINANCE_WORDS.has(w) || FINANCE_WORDS.has(w.replace(/'s$|s$/, "")) || /^(?:fy|q[1-4])?\d{1,4}$/.test(w));
// A run of capitalised words (or initials such as "U.S."), on one line and
// within one sentence, joined by "of", "and" or "&" inside the name.
const WORD = String.raw`(?:(?:[A-Z]\.){2,}|[A-Z][\w&’'-]*)`;
const NAME = new RegExp(String.raw`\b${WORD}(?:[ \t]+(?:(?:of|and|&)[ \t]+)?${WORD})*`, "g");
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/**
 * Every word of the name within ~120 characters of the first one: the filing
 * may split a name with an abbreviation, e.g. 'Administration ("GSA") Multiple
 * Award Schedule Contract' for "GSA Multiple Award Schedule Contract".
 */
function wordsNearby(n: string, corpus: string): boolean {
  const words = n.split(" ").filter((w) => w.length >= 3);
  if (words.length < 2) return false;
  const re = (w: string) => new RegExp(`\\b${escape(w)}\\b`);
  for (const m of corpus.matchAll(new RegExp(`\\b${escape(words[0])}\\b`, "g"))) {
    const window = corpus.slice(Math.max(0, m.index - 120), m.index + 120);
    if (words.every((w) => re(w).test(window))) return true;
  }
  return false;
}
/** "statement of cash flows" also matches "statements of cash flow": each word's plural is optional. */
const looseName = (n: string) => new RegExp(n.split(" ").map((w) => `${escape(w.replace(/s$/, ""))}s?`).join(" "));

/**
 * Proper names in the explanation that appear nowhere in the text the model
 * was given (nor in the item or the company name): a sign of outside
 * knowledge, e.g. a later company name. A single capitalised word opening a
 * sentence is ordinary prose and is not checked.
 */
export function ungroundedNames(raw: Explanation, sources: string[]): string[] {
  const corpus = normalize(sources.join(" \n "));
  const prose = [raw.whatHappened, raw.howReported, raw.whyItDistorts, raw.adjustmentReason, ...raw.analystChecks];
  const out = new Set<string>();
  for (const text of prose) {
    for (const m of text.matchAll(NAME)) {
      // Drop fiscal-year tokens and a leading article: "the Company", "FY2015".
      const words = m[0].replace(/[’']$/, "").split(/\s+/).filter((w) => !/^FY\d{2,4}$/i.test(w));
      if (/^(?:The|A|An|This|These|Its|Our)$/.test(words[0] ?? "")) words.shift();
      const before = text.slice(0, m.index).trimEnd();
      const opensSentence = before === "" || /[.!?:;(—–-]$/.test(before);
      // A sentence's first word is capitalised anyway: drop it when the filing uses it as an
      // ordinary word ("Review Note 7" → "Note 7", "In April" → "April"); keep it otherwise ("Gen Digital").
      if (opensSentence && words.length > 1 && new RegExp(`\\b${escape(words[0].toLowerCase())}\\b`).test(corpus)) words.shift();
      const name = words.join(" ");
      if (!name || (opensSentence && words.length === 1)) continue;
      // "Compare Operating Income …": a sentence's first word before a generic term is an ordinary word.
      if (opensSentence && words.length > 1 && isFinanceTerm(normalize(words.slice(1).join(" ")))) continue;
      const n = normalize(name);
      if (n.length < 3 || ALLOWED_NAMES.has(n) || STATEMENT_NAME.test(n) || isFinanceTerm(n)) continue;
      if (!corpus.includes(n) && !looseName(n).test(corpus) && !wordsNearby(n, corpus)) out.add(name);
    }
  }
  return [...out];
}

export function verifyExplanation(
  doc: FilingDocument,
  ranges: BlockRange[],
  raw: Explanation,
  sources: string[] = [],
): Pick<CheckedExplanation, "evidence" | "status" | "unsupported" | "uncited" | "ungrounded" | "verificationRate"> {
  const evidence: CheckedEvidence[] = raw.evidence.map((e) => {
    const found = locateQuote(doc, ranges, e.blockId, e.quote);
    const blockIndex = found?.blockIndex ?? null;
    return {
      supports: e.supports,
      quote: e.quote,
      verified: !!found,
      blockIndex,
      page: blockIndex === null ? null : doc.blocks[blockIndex].page,
      sectionId: blockIndex === null ? null : (sectionAt(doc.sections, blockIndex)?.id ?? null),
      corrected: !!found?.corrected,
    };
  });
  const unsupported = [...new Set(evidence.filter((e) => !e.verified).map((e) => e.supports))];
  const cited = new Set(evidence.map((e) => e.supports));
  const uncited = EXPLAIN_FIELDS.filter((f) => !cited.has(f) && !saysNotStated(raw, f));
  const verified = evidence.filter((e) => e.verified).length;
  const ungrounded = sources.length ? ungroundedNames(raw, sources) : [];
  return {
    evidence,
    status: unsupported.length || ungrounded.length ? "partly unverified" : "verified",
    unsupported,
    uncited,
    ungrounded,
    verificationRate: evidence.length ? verified / evidence.length : 0,
  };
}

/** A heading that honestly says the filing is silent needs no quote. */
function saysNotStated(raw: Explanation, field: ExplainField): boolean {
  const text = field === "analystChecks" ? raw.analystChecks.join(" ") : field === "proposedAdjustment" ? raw.adjustmentReason : raw[field];
  return text.trim().toLowerCase().startsWith(NOT_STATED.toLowerCase());
}

export interface ExplainCache<T> {
  get(key: string): Promise<T | null>;
  set(key: string, value: T): Promise<void>;
}

/**
 * Generated once per key: a cached explanation is returned as is; regenerate
 * skips the read and overwrites the entry. Failures are never cached.
 */
export async function cachedExplanation<T>(
  cache: ExplainCache<T>,
  key: string,
  regenerate: boolean,
  compute: () => Promise<T>,
): Promise<{ value: T; cached: boolean }> {
  if (!regenerate) {
    const hit = await cache.get(key);
    if (hit) return { value: hit, cached: true };
  }
  const value = await compute();
  await cache.set(key, value);
  return { value, cached: false };
}

export const explainCacheKey = (parts: {
  parserVersion: string;
  chain: string;
  promptVersion: string;
  accession: string;
  itemId: string;
  blockIndex: number;
  contentHash: string;
}) => ["explain", parts.parserVersion, parts.chain, parts.promptVersion, parts.accession, parts.itemId, parts.blockIndex, parts.contentHash].join("|");
