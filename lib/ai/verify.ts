// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
// Code checks every AI proposal (CLAUDE.md rules 2-4): the quote must be in
// the filing, section and page come from our parser, and the amount is parsed
// and converted to M$ here, never taken from the model. Pure, unit-tested.

import { pageRef } from "../filing/exhibits";
import { sectionAt, type FilingDocument } from "../filing/document";
import type { ContentBlock } from "../filing/pages";
import { parsePrinted } from "../units";
import type { Status } from "../status";
import { isExtractSection, type BlockRange } from "./chunks";
import { CATEGORIES, CATEGORY_LABELS, type Category, type Effect, type ModelItem, type ProposedAdjustment } from "./prompts/current";

/**
 * Version of the code checks applied to model output. Part of the extraction
 * cache key: cached items are re-verified when these rules change.
 * v2: units stated by the filing (billions), short figures in Note tables,
 * effects computed from the adjustment. v3: generic row labels ("Total") named after the category.
 */
export const VERIFY_VERSION = "verify.v3";

export type ItemFlag =
  | "block_id_corrected"
  | "quote_not_found"
  | "quote_too_short"
  | "amount_unparsable"
  | "amount_not_in_quote"
  | "unit_conflict"
  | "confidence_out_of_range"
  | "label_missing"
  | "summary_missing"
  | "effect_conflict"
  | "from_xbrl";

export const FLAG_TEXT: Record<ItemFlag, string> = {
  block_id_corrected: "AI cited another block; code found the quote nearby",
  quote_not_found: "Quote not found in the filing",
  quote_too_short: "Quote too short to verify",
  amount_unparsable: "Amount could not be read",
  amount_not_in_quote: "Amount does not appear in the quote",
  unit_conflict: "The AI's unit differs from the one the filing states; code converted with the filing's unit",
  confidence_out_of_range: "Confidence outside 0–1 (clamped)",
  label_missing: "AI gave no real label; name taken from the filing",
  summary_missing: "AI gave no summary; rationale or quote shown",
  effect_conflict: "AI's direction on NOPAT or invested capital differs from its proposed adjustment; code's direction shown",
  from_xbrl: "Proposed by code from an XBRL fact, not quoted from the 10-K: accepting it needs a note",
};

/** v3 fields are optional so runs from older prompt versions still verify and render. */
export type RawItem = Omit<ModelItem, "summary" | "proposedAdjustment" | "effectOnNopat" | "effectOnInvestedCapital"> &
  Partial<Pick<ModelItem, "summary" | "proposedAdjustment" | "effectOnNopat" | "effectOnInvestedCapital">>;

export interface ExtractedItem {
  id: string;
  label: string;
  category: Category;
  amountAsPrinted: string;
  /** The unit used for the conversion: the one the filing states, else the AI's. */
  unit: "billions" | "millions" | "thousands" | "units";
  /** The AI's unit when the filing states another (unit_conflict). */
  modelUnit?: string;
  /** Magnitude in M$, computed by code; null if the printed figure can't be read. */
  amountM: number | null;
  /** Printed in parentheses (negative / deducted as printed). */
  negative: boolean;
  conversion: string | null;
  /** "xbrl": proposed by code from an XBRL fact (no quote in the 10-K: unverified until a human notes it). */
  sourceType: "sentence" | "table-row" | "xbrl";
  quote: string;
  blockIndex: number | null;
  sectionId: string | null;
  sectionTitle: string | null;
  page: string | null;
  /** The document holding the quote when it is not the 10-K itself ("Exhibit 13"). */
  sourceDoc?: string;
  confidence: number;
  rationale: string;
  /** One company-specific sentence (extract v3); a code fallback when the AI left it empty. */
  summary?: string;
  /** The model's own label when code replaced it (label_missing). */
  modelLabel?: string;
  proposedAdjustment?: ProposedAdjustment;
  effectOnNopat?: Effect;
  effectOnInvestedCapital?: Effect;
  /** The AI's own directions when they contradict its proposed adjustment. */
  modelEffects?: { nopat: Effect; investedCapital: Effect };
  status: Status;
  flags: ItemFlag[];
  alsoFound: { page: string | null; sectionId: string | null }[];
  /** Set when code moved the primary source (e.g. to the Note disclosing the same figure). */
  sourceNote?: string;
  /** The model's own citation, kept when code moved the primary source. */
  modelSource?: { quote: string; page: string | null; sectionId: string | null };
  provider: string;
  model: string;
  promptVersion: string;
  chunkTokens: number;
}

// A quote must be long enough to be specific; short table rows qualify when they carry a figure.
const MIN_QUOTE = 15;
const MIN_QUOTE_WITH_FIGURE = 12;
const longEnough = (q: string) => {
  const n = normalize(q);
  return n.length >= MIN_QUOTE || (n.length >= MIN_QUOTE_WITH_FIGURE && /\d[\d,.]{2,}/.test(n));
};

/** Normalise for comparison: case, whitespace, nbsp, curly quotes, dashes, "$ 1" → "$1", table pipes. */
export function normalize(s: string): string {
  return s
    .normalize("NFKC")
    .replace(/[‘’‚‛′]/g, "'")
    .replace(/[“”„″]/g, '"')
    .replace(/[‐-―−]/g, "-")
    .replace(/[   ]/g, " ")
    .replace(/\s*\|\s*/g, " ")
    .replace(/\$\s+/g, "$")
    .replace(/\(\s+/g, "(")
    .replace(/\s+\)/g, ")")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** Text of a block as the model saw it; table rows are separate candidates. */
export function blockCandidates(b: ContentBlock): string[] {
  return b.kind === "text" ? [b.text] : [...b.rows.map((r) => r.join(" | ")), b.rows.map((r) => r.join(" | ")).join("\n")];
}

export function quoteInBlock(b: ContentBlock | undefined, quote: string): boolean {
  if (!b) return false;
  const q = normalize(quote);
  return blockCandidates(b).some((c) => normalize(c).includes(q));
}

export function parseBlockId(id: string): number | null {
  const m = /^b?(\d+)$/i.exec(id.trim());
  return m ? Number(m[1]) : null;
}

/** Find the quote: in the cited block, else anywhere in the chunk's ranges. */
export function locateQuote(
  doc: FilingDocument,
  ranges: BlockRange[],
  blockId: string,
  quote: string,
): { blockIndex: number; corrected: boolean } | null {
  if (!longEnough(quote)) return null;
  const cited = parseBlockId(blockId);
  const inChunk = (i: number) => ranges.some((r) => i >= r.start && i < r.end);
  if (cited !== null && inChunk(cited) && quoteInBlock(doc.blocks[cited], quote)) return { blockIndex: cited, corrected: false };
  for (const r of ranges) {
    for (let i = r.start; i < r.end; i++) if (quoteInBlock(doc.blocks[i], quote)) return { blockIndex: i, corrected: true };
  }
  return null;
}

const CATEGORY_IDS = new Set<string>(CATEGORIES.flatMap((c) => [c, c.replace(/_/g, " ")]));

/** Empty, or a category id ("inventory_writedown", "inventory writedown", "Restructuring"). */
export function isMissingLabel(label: string | undefined): boolean {
  const l = (label ?? "").trim().toLowerCase();
  return !l || CATEGORY_IDS.has(l) || CATEGORY_IDS.has(l.replace(/[-\s]+/g, "_"));
}

/**
 * A name taken from the filing itself: a table row's first cell, else the
 * quote's first clause (up to , ; : or the verb that introduces the amount).
 */
export function nameFromQuote(quote: string): string {
  const q = quote.trim();
  // Table row label, without a trailing footnote marker ("Operating leases (2)").
  if (q.includes(" | ")) return q.split(" | ")[0].replace(/\s*\((?:\d{1,2}|[a-z])\)$/, "").trim();
  const clause = q.split(/[,;:]|\s(?:(?:totaled|totalled|was|were|is|are|amounted to)\s|of \$)/i)[0].trim();
  return clause.length > 80 ? `${clause.slice(0, 79).trimEnd()}…` : clause;
}

// A row label that names nothing on its own ("Total", "Net", "Subtotal, net").
const GENERIC_ROW = /^(?:(?:sub)?total|net|other|amount|balance)\b[\s,.:-]*(?:net)?$/i;

/**
 * The name shown when the AI gave none: the filing's own wording (row label
 * or first clause), or the category's name when that wording is generic
 * ("Total | $241,311" → "Operating leases (total)").
 */
export function fallbackLabel(quote: string, category: Category): string {
  const name = nameFromQuote(quote);
  if (!GENERIC_ROW.test(name.trim())) return name;
  return `${CATEGORY_LABELS[category]}${/total/i.test(name) ? " (total)" : ""}`;
}

/** "$59.4" / "(16,549)" / "241,311 thousand" → number as printed (sign from parentheses). */
export function readPrinted(amountAsPrinted: string): { value: number; negative: boolean } | null {
  const m = /\(?\s*\$?\s*-?\d[\d,]*(?:\.\d+)?\s*\)?/.exec(amountAsPrinted);
  if (!m) return null;
  try {
    const v = parsePrinted(m[0].replace(/\s+/g, ""));
    return v === null ? null : { value: Math.abs(v), negative: v < 0 || /^\s*-/.test(m[0]) };
  } catch {
    return null;
  }
}

export type Unit = ExtractedItem["unit"];
const UNIT_TO_M: Record<Unit, number> = { billions: 1000, millions: 1, thousands: 0.001, units: 0.000001 };
const UNIT_WORD: Record<Unit, string> = { billions: "billion $", millions: "M$", thousands: "thousand $", units: "$" };

export function toMillions(amountAsPrinted: string, unit: Unit) {
  const p = readPrinted(amountAsPrinted);
  if (!p) return null;
  const m = p.value * UNIT_TO_M[unit];
  const printed = p.value.toLocaleString("en-US", { maximumFractionDigits: 3 });
  const inM = m.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const conversion = unit === "millions" ? `${printed} M$` : `${printed} ${UNIT_WORD[unit]} → ${inM} M$`;
  return { amountM: m, negative: p.negative, conversion };
}

const digits = (s: string) => s.replace(/[^\d.]/g, "").replace(/\.$/, "");

const SCALE_WORD: [RegExp, Unit][] = [
  [/^(?:billion|bn)\b/i, "billions"],
  [/^(?:million|mn|mm)\b/i, "millions"],
  [/^thousand\b/i, "thousands"],
];
// "(In billions)", "(Dollars in millions)", "(in thousands, except per share data)", "($ in billions)".
const TABLE_HEADER = /\(\s*(?:(?:dollars|amounts|\$|u\.s\. dollars)\s+)?in\s+(billions|millions|thousands)\b/gi;

/**
 * The unit the filing itself states for this figure: the scale word right
 * after it in the quote ("$10.2 billion"), else the nearest table header
 * above it ("(In billions)"). Null when the text states none.
 */
export function statedUnit(amountAsPrinted: string, quote: string, context: string): Unit | null {
  const token = /\d[\d,]*(?:\.\d+)?/.exec(amountAsPrinted)?.[0];
  if (token) {
    const esc = token.replace(/[.,]/g, (c) => `\\${c}`);
    const after = new RegExp(`(?<![\\d.,])${esc}(?![\\d]|[.,]\\d)\\s*(\\w+)`, "i").exec(quote)?.[1];
    for (const [re, unit] of SCALE_WORD) if (after && re.test(after)) return unit;
  }
  const headers = [...context.matchAll(TABLE_HEADER)];
  const last = headers[headers.length - 1]?.[1]?.toLowerCase();
  return last ? (last as Unit) : null;
}

/** Code-side checks of the amount against the quote and its context. */
export function amountFlags(item: { amountAsPrinted: string; unit: string; quote: string }, context: string): ItemFlag[] {
  const flags: ItemFlag[] = [];
  const p = readPrinted(item.amountAsPrinted);
  if (!p) return ["amount_unparsable"];
  const d = digits(String(item.amountAsPrinted.match(/\d[\d,]*(?:\.\d+)?/)?.[0] ?? ""));
  const quoteDigits = item.quote.replace(/,/g, "");
  if (d && !quoteDigits.includes(d)) flags.push("amount_not_in_quote");
  const stated = statedUnit(item.amountAsPrinted, item.quote, context);
  if (stated && stated !== item.unit) flags.push("unit_conflict");
  return flags;
}

/** Text around a block that may state the table unit ("(In thousands)"). */
function unitContext(doc: FilingDocument, i: number): string {
  const parts: string[] = [];
  for (let k = Math.max(0, i - 6); k <= i; k++) {
    const b = doc.blocks[k];
    parts.push(b.kind === "text" ? b.text : b.rows.slice(0, 4).flat().join(" "));
  }
  return parts.join(" ");
}

/**
 * Direction of each proposed adjustment, by code (CLAUDE.md §5): adding back
 * a charge raises NOPAT, removing a gain lowers it, capitalising off-balance
 * leases raises both NOPAT (the implied interest leaves operating expense)
 * and invested capital. The AI only chooses the adjustment.
 */
export const EFFECTS_OF: Record<ProposedAdjustment, { nopat: Effect; investedCapital: Effect }> = {
  "add back to operating income": { nopat: "increase", investedCapital: "none" },
  "remove from operating income": { nopat: "decrease", investedCapital: "none" },
  "capitalise as asset and debt": { nopat: "increase", investedCapital: "increase" },
  // The direction follows the item's nature (a benefit out of tax lowers NOPAT): code decides it in step 3.
  "reclassify out of income tax": { nopat: "unclear", investedCapital: "none" },
  "already on balance sheet – no adjustment": { nopat: "none", investedCapital: "none" },
  "no adjustment": { nopat: "none", investedCapital: "none" },
};

/** Code's effects; the AI's definite answers are kept when they differ (effect_conflict). */
function effectFields(raw: RawItem, flags: ItemFlag[]) {
  if (!raw.proposedAdjustment) return {};
  const code = EFFECTS_OF[raw.proposedAdjustment];
  const differs = (ai: Effect | undefined, mine: Effect) => !!ai && ai !== "unclear" && ai !== mine;
  const conflict = differs(raw.effectOnNopat, code.nopat) || differs(raw.effectOnInvestedCapital, code.investedCapital);
  if (conflict) flags.push("effect_conflict");
  return {
    effectOnNopat: code.nopat,
    effectOnInvestedCapital: code.investedCapital,
    ...(conflict ? { modelEffects: { nopat: raw.effectOnNopat ?? "unclear", investedCapital: raw.effectOnInvestedCapital ?? "unclear" } } : {}),
  };
}

/** Turn one model proposal into a checked item. */
export function verifyItem(
  doc: FilingDocument,
  ranges: BlockRange[],
  raw: RawItem,
  meta: { provider: string; model: string; promptVersion: string; chunkTokens: number; accession: string },
): ExtractedItem {
  const flags: ItemFlag[] = [];
  const found = locateQuote(doc, ranges, raw.blockId, raw.quote);
  if (!found) flags.push(longEnough(raw.quote) ? "quote_not_found" : "quote_too_short");
  else if (found.corrected) flags.push("block_id_corrected");

  const blockIndex = found?.blockIndex ?? null;
  const section = blockIndex === null ? null : sectionAt(doc.sections, blockIndex);
  // Code converts with the unit the filing states ("$10.2 billion", "(In billions)"); the AI's unit only when the text states none.
  const context = blockIndex === null ? "" : unitContext(doc, blockIndex);
  const unit = statedUnit(raw.amountAsPrinted, raw.quote, context) ?? raw.unit;
  const converted = toMillions(raw.amountAsPrinted, unit);
  flags.push(...amountFlags(raw, context));

  const confidence = Math.min(1, Math.max(0, raw.confidence));
  if (confidence !== raw.confidence) flags.push("confidence_out_of_range");

  const amountM = converted ? Math.round(converted.amountM * 1000) / 1000 : null;
  const labelMissing = isMissingLabel(raw.label);
  if (labelMissing) flags.push("label_missing");
  // v3 asks for a summary; older prompts had none, so no flag for them.
  const asksSummary = raw.summary !== undefined;
  const summaryMissing = asksSummary && !raw.summary?.trim();
  if (summaryMissing) flags.push("summary_missing");
  const summary = asksSummary ? (summaryMissing ? raw.rationale.trim() || nameFromQuote(raw.quote) : raw.summary!.trim()) : undefined;
  return {
    id: `${meta.accession}:${blockIndex ?? "x"}:${raw.category}:${amountM ?? raw.amountAsPrinted}`,
    label: labelMissing ? fallbackLabel(raw.quote, raw.category) : raw.label.trim(),
    ...(labelMissing ? { modelLabel: raw.label } : {}),
    category: raw.category,
    amountAsPrinted: raw.amountAsPrinted,
    unit,
    ...(unit !== raw.unit ? { modelUnit: raw.unit } : {}),
    amountM,
    negative: converted?.negative ?? false,
    conversion: converted?.conversion ?? null,
    sourceType: raw.sourceType,
    quote: raw.quote,
    blockIndex,
    sectionId: section?.id ?? null,
    sectionTitle: section?.title ?? null,
    page: blockIndex === null ? null : doc.blocks[blockIndex].page,
    ...(blockIndex !== null && doc.blocks[blockIndex].source ? { sourceDoc: doc.blocks[blockIndex].source } : {}),
    confidence,
    rationale: raw.rationale,
    ...(summary !== undefined ? { summary } : {}),
    ...(raw.proposedAdjustment ? { proposedAdjustment: raw.proposedAdjustment } : {}),
    ...effectFields(raw, flags),
    status: found ? "ai" : "unverified",
    flags: [...new Set(flags)],
    alsoFound: [],
    provider: meta.provider,
    model: meta.model,
    promptVersion: meta.promptVersion,
    chunkTokens: meta.chunkTokens,
  };
}

const isNote = (sectionId: string | null) => !!sectionId?.startsWith("note-");
/** Notes first, then the statements, then MD&A. */
const sourceRank = (sectionId: string | null) => (isNote(sectionId) ? 0 : sectionId?.startsWith("stmt-") ? 1 : 2);

export interface SameFigure {
  blockIndex: number;
  page: string | null;
  sectionId: string | null;
  sectionTitle: string | null;
  quote: string;
  sourceType: "sentence" | "table-row";
}

/** The printed figure as a search token: "241,311", "16,549", "59.4" (short figures need "million" after them). */
export function figureToken(amountAsPrinted: string): { token: string; needsMillion: boolean } | null {
  const token = /\d[\d,]*(?:\.\d+)?/.exec(amountAsPrinted)?.[0];
  if (!token) return null;
  return { token, needsMillion: token.replace(/\D/g, "").length < 4 };
}

/**
 * Other places in MD&A, the cash flow statement and the Notes where the same
 * printed figure appears (excluding the item's own block). Pure text search
 * by code: no model involved.
 */
const STOP_WORDS = new Set(["the", "and", "for", "from", "with", "under", "other", "net", "our", "total", "costs", "related"]);
/** Content words of a label ("Total minimum future lease payments" → minimum, future, lease, payments). */
export const labelWords = (s: string) => new Set(s.toLowerCase().match(/[a-z]{3,}/g)?.filter((w) => !STOP_WORDS.has(w)).map((w) => w.replace(/s$/, "")) ?? []);
const sharedWords = (a: Set<string>, b: Set<string>) => [...a].filter((w) => b.has(w)).length;

export function findSameFigure(
  doc: FilingDocument,
  item: Pick<ExtractedItem, "amountAsPrinted" | "blockIndex"> & Partial<Pick<ExtractedItem, "label" | "quote">>,
): SameFigure[] {
  const fig = figureToken(item.amountAsPrinted);
  if (!fig) return [];
  const esc = fig.token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`(?<![\\d.,])${esc}(?![\\d]|[.,]\\d)${fig.needsMillion ? "\\s*million" : ""}`, "i");
  // A short figure ("252", "$442") is too common to match on its own; in a table it
  // counts when the row label shares at least two words with the item's own name.
  const name = labelWords(`${item.label ?? ""} ${item.quote?.split(" | ")[0] ?? ""}`);
  const sameCell = (c: string) => c.replace(/[$\s]/g, "") === fig.token || c.replace(/[$()\s]/g, "") === fig.token;
  const shortRow = (r: string[]) => fig.needsMillion && name.size > 0 && r.slice(1).some(sameCell) && sharedWords(labelWords(r[0] ?? ""), name) >= 2;
  const out: SameFigure[] = [];
  const seen = new Set<number>(); // sections can overlap (an Item without a closing heading)
  for (const s of doc.sections.filter(isExtractSection)) {
    for (let i = s.start; i < s.end; i++) {
      if (i === item.blockIndex || seen.has(i)) continue;
      seen.add(i);
      const b = doc.blocks[i];
      let quote: string | null = null;
      if (b.kind === "text") {
        if (re.test(b.text)) quote = b.text.split(/(?<=[.;])\s+(?=[A-Z(])/).find((sentence) => re.test(sentence)) ?? b.text;
      } else {
        const row = b.rows.find((r) => r.some((c) => re.test(c))) ?? b.rows.find(shortRow);
        if (row) quote = row.join(" | ");
      }
      if (quote) {
        const section = sectionAt(doc.sections, i);
        out.push({ blockIndex: i, page: b.page, sectionId: section?.id ?? null, sectionTitle: section?.title ?? null, quote, sourceType: b.kind === "text" ? "sentence" : "table-row" });
      }
    }
  }
  return out;
}

const label = (sectionId: string | null, page: string | null) =>
  `${sectionId === "item-7" ? "MD&A" : sectionId === "stmt-cash-flows" ? "Cash flows" : sectionId?.replace("note-", "Note ") ?? "filing"} ${pageRef(page)}`;

/**
 * Same amount in MD&A and in a Note: the Note becomes the primary source and
 * the MD&A location is listed as "also on". Other matches are added to
 * "also on". The model's own citation is kept in `modelSource`.
 */
export function preferNoteSource(doc: FilingDocument, item: ExtractedItem): ExtractedItem {
  if (item.status === "unverified" || item.blockIndex === null) return item;
  const others = findSameFigure(doc, item);
  if (!others.length) return item;

  const best = [...others].sort((a, b) => sourceRank(a.sectionId) - sourceRank(b.sectionId) || a.blockIndex - b.blockIndex)[0];
  const promote = sourceRank(best.sectionId) < sourceRank(item.sectionId) && isNote(best.sectionId);
  const also = (list: { page: string | null; sectionId: string | null }[]) =>
    list.filter((s, k, all) => all.findIndex((x) => x.page === s.page && x.sectionId === s.sectionId) === k);

  if (!promote) {
    return { ...item, alsoFound: also([...item.alsoFound, ...others.map((o) => ({ page: o.page, sectionId: o.sectionId }))]).filter((s) => s.page !== item.page || s.sectionId !== item.sectionId) };
  }
  const flags = item.flags.filter((f) => f !== "amount_not_in_quote" && f !== "unit_conflict" && f !== "block_id_corrected");
  return {
    ...item,
    quote: best.quote,
    sourceType: best.sourceType,
    blockIndex: best.blockIndex,
    page: best.page,
    sourceDoc: doc.blocks[best.blockIndex].source,
    sectionId: best.sectionId,
    sectionTitle: best.sectionTitle,
    flags: [...flags, ...amountFlags({ ...item, quote: best.quote }, unitContext(doc, best.blockIndex))],
    alsoFound: also([{ page: item.page, sectionId: item.sectionId }, ...item.alsoFound, ...others.filter((o) => o !== best).map((o) => ({ page: o.page, sectionId: o.sectionId }))]),
    sourceNote: `Note preferred: the same figure is also disclosed in ${label(item.sectionId, item.page)}`,
    modelSource: { quote: item.quote, page: item.page, sectionId: item.sectionId },
  };
}

const sameItem = (a: ExtractedItem, b: ExtractedItem) =>
  a.category === b.category && a.amountM !== null && b.amountM !== null && Math.abs(a.amountM - b.amountM) <= 0.05;

/**
 * Merge new items into the list: an item found again (same category, same M$
 * within 0.05) keeps one primary source (a Note over MD&A, else the first in
 * filing order) and records the others as "also on".
 */
export function mergeItems(existing: ExtractedItem[], incoming: ExtractedItem[]): ExtractedItem[] {
  const out = existing.map((i) => ({ ...i, alsoFound: [...i.alsoFound] }));
  for (const item of incoming) {
    const twin = out.find((e) => sameItem(e, item));
    if (!twin) {
      out.push(item);
      continue;
    }
    // Keep a Note over MD&A, then the earlier source; never replace a decided item.
    const better =
      sourceRank(item.sectionId) < sourceRank(twin.sectionId) ||
      (sourceRank(item.sectionId) === sourceRank(twin.sectionId) && (item.blockIndex ?? Infinity) < (twin.blockIndex ?? Infinity));
    const firstIsNew = better && twin.status !== "validated" && twin.status !== "rejected";
    const [keep, other] = firstIsNew ? [item, twin] : [twin, item];
    const merged: ExtractedItem = {
      ...keep,
      alsoFound: [...keep.alsoFound, { page: other.page, sectionId: other.sectionId }, ...other.alsoFound]
        .filter((s) => s.page !== keep.page || s.sectionId !== keep.sectionId)
        .filter((s, k, all) => all.findIndex((x) => x.page === s.page && x.sectionId === s.sectionId) === k),
    };
    out[out.indexOf(twin)] = merged;
  }
  return out.sort((a, b) => (a.blockIndex ?? Infinity) - (b.blockIndex ?? Infinity));
}
