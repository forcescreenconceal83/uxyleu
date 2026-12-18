// free signals: https://194-242-56-10.sslip.io/m/gh
// The filing text an "Explain" call may use, chosen by code from the parsed
// 10-K (never from the client): the item's whole Note, or its MD&A
// subsection, plus the related statement line or Note when one is found.
// Pure, unit-tested.

import { pageRef } from "../filing/exhibits";
import { sectionAt, type FilingDocument } from "../filing/document";
import type { Section } from "../filing/sections";
import { estimateTokens, renderBlock, type BlockRange } from "./chunks";
import { findSameFigure } from "./verify";

export const EXPLAIN_BUDGET_TOKENS = 20000;
/** An MD&A subsection shorter than this is widened to the next subsection. */
const MIN_SUBSECTION_TOKENS = 1500;
const MAX_HEADING = 140;

export interface ExplainPart {
  /** "Note 6 · Restructuring…", "MD&A · Inventory", "Statement row". */
  role: "section" | "subsection" | "statement-row" | "related-note";
  title: string;
  range: BlockRange;
}

export interface ExplainContext {
  parts: ExplainPart[];
  ranges: BlockRange[];
  estTokens: number;
  /** Text sent to the model: a header per part, then tagged block lines. */
  text: string;
  /** The main range was cut to a window around the item to fit the budget. */
  trimmed: boolean;
}

const blockTokens = (doc: FilingDocument, i: number) => estimateTokens(renderBlock(doc.blocks[i], i)) + 1;
const rangeTokens = (doc: FilingDocument, r: BlockRange) => {
  let n = 0;
  for (let i = r.start; i < r.end; i++) n += blockTokens(doc, i);
  return n;
};

/** Bold, short text blocks are headings in EDGAR HTML. */
export function isHeading(doc: FilingDocument, i: number): boolean {
  const b = doc.blocks[i];
  return !!b && b.kind === "text" && b.bold && b.text.length <= MAX_HEADING;
}

/** The MD&A (or any Item) subsection around block i: from the heading above to the next heading. */
export function subsectionAround(doc: FilingDocument, section: Section, i: number): BlockRange {
  let start = i;
  while (start > section.start && !isHeading(doc, start)) start--;
  let end = i + 1;
  while (end < section.end && !isHeading(doc, end)) end++;
  // Too short to explain anything (a heading and one table): take the next subsection too.
  while (rangeTokens(doc, { start, end }) < MIN_SUBSECTION_TOKENS && end < section.end) {
    end++;
    while (end < section.end && !isHeading(doc, end)) end++;
  }
  return { start, end };
}

/** Grow a window around block i, one block each side at a time, up to `budget` tokens. */
export function windowAround(doc: FilingDocument, outer: BlockRange, i: number, budget: number): BlockRange {
  let start = i;
  let end = i + 1;
  let used = blockTokens(doc, i);
  for (;;) {
    const canDown = start > outer.start && used + blockTokens(doc, start - 1) <= budget;
    const canUp = end < outer.end && used + blockTokens(doc, end) <= budget;
    if (!canDown && !canUp) break;
    if (canDown) used += blockTokens(doc, --start);
    if (canUp && used + blockTokens(doc, end) <= budget) used += blockTokens(doc, end++);
  }
  return { start, end };
}

const STOP = new Set(["note", "notes", "and", "the", "for", "from", "with", "other", "total", "costs", "net", "related"]);
const words = (s: string) => new Set(s.toLowerCase().match(/[a-z]{3,}/g)?.filter((w) => !STOP.has(w)) ?? []);

/** The Note whose title matches a statement row's label ("Restructuring, separation, and transition" → Note 6). */
export function noteForLabel(doc: FilingDocument, label: string): Section | null {
  const target = words(label);
  let best: { s: Section; score: number } | null = null;
  for (const s of doc.sections.filter((x) => x.kind === "note")) {
    const title = words(s.title.replace(/^Note\s+\d+\s*[-–—.:]?\s*/i, ""));
    if (!title.size) continue;
    const shared = [...title].filter((w) => target.has(w)).length;
    const score = shared / title.size;
    if (shared >= 2 && score >= 0.6 && (!best || score > best.score)) best = { s, score };
  }
  return best?.s ?? null;
}

/**
 * A statement table row carrying the same figure whose label shares words
 * with the item (Note 6 "$252" → income statement "Restructuring, separation,
 * and transition | 252"). Covers short figures that the figure search skips.
 */
export function statementRowFor(doc: FilingDocument, figure: string, labels: string[]): number | null {
  const token = /\d[\d,]*(?:\.\d+)?/.exec(figure)?.[0];
  if (!token) return null;
  const target = new Set(labels.flatMap((l) => [...words(l)]));
  for (const s of doc.sections.filter((x) => x.kind === "statement")) {
    for (let i = s.start; i < s.end; i++) {
      const b = doc.blocks[i];
      if (b.kind !== "table") continue;
      const hit = b.rows.some((r) => r.slice(1, 2).some((c) => c.replace(/[$()\s]/g, "") === token) && [...words(r[0])].filter((w) => target.has(w)).length >= 2);
      if (hit) return i;
    }
  }
  return null;
}

const titleOf = (s: Section | null) => s?.title ?? "Filing";

/**
 * Context for one item: its Note (whole) or Item subsection, the related
 * statement row (same printed figure in a statement) and, for a statement
 * line, the Note that details it. The main part is trimmed to a window
 * around the item when it alone exceeds the budget.
 */
export function buildExplainContext(
  doc: FilingDocument,
  item: { blockIndex: number; amountAsPrinted: string; label: string; quote: string },
  budget = EXPLAIN_BUDGET_TOKENS,
): ExplainContext {
  const section = sectionAt(doc.sections, item.blockIndex);
  const parts: ExplainPart[] = [];
  let trimmed = false;

  if (section && section.kind === "item") {
    parts.push({ role: "subsection", title: titleOf(section), range: subsectionAround(doc, section, item.blockIndex) });
  } else if (section) {
    parts.push({ role: "section", title: titleOf(section), range: { start: section.start, end: section.end } });
  } else {
    parts.push({ role: "section", title: "Filing", range: { start: item.blockIndex, end: item.blockIndex + 1 } });
  }
  const outer = section ? { start: section.start, end: section.end } : parts[0].range;
  if (rangeTokens(doc, parts[0].range) > budget) {
    parts[0] = { ...parts[0], range: windowAround(doc, outer, item.blockIndex, budget) };
    trimmed = true;
  }

  const inParts = (i: number) => parts.some((p) => i >= p.range.start && i < p.range.end);
  let used = rangeTokens(doc, parts[0].range);
  const add = (part: ExplainPart) => {
    const t = rangeTokens(doc, part.range);
    if (used + t > budget) return;
    parts.push(part);
    used += t;
  };

  // The same printed figure in a financial statement (e.g. a Note item's income-statement line).
  const row = findSameFigure(doc, item).find((f) => f.sectionId?.startsWith("stmt-") && !inParts(f.blockIndex));
  const rowLabel = item.quote.includes(" | ") ? item.quote.split(" | ")[0] : item.label;
  const rowIndex = row?.blockIndex ?? (section?.kind === "note" ? statementRowFor(doc, item.amountAsPrinted, [rowLabel, item.label, section.title]) : null);
  if (rowIndex !== null && rowIndex !== undefined && !inParts(rowIndex)) {
    add({ role: "statement-row", title: titleOf(sectionAt(doc.sections, rowIndex)), range: { start: rowIndex, end: rowIndex + 1 } });
  }

  // A statement line: the Note that details it, matched by title.
  if (section?.kind === "statement") {
    const note = noteForLabel(doc, rowLabel);
    if (note && !inParts(note.start)) {
      const range = rangeTokens(doc, { start: note.start, end: note.end }) <= budget - used ? { start: note.start, end: note.end } : null;
      if (range) add({ role: "related-note", title: note.title, range });
    }
  }

  const ranges = parts.map((p) => p.range);
  const text = parts
    .map((p) => {
      const s = sectionAt(doc.sections, p.range.start);
      const head = `=== ${p.role === "statement-row" ? "Related statement line · " : p.role === "related-note" ? "Related Note · " : ""}${titleOf(s)} (${pageRef(doc.blocks[p.range.start].page)}) ===`;
      const lines: string[] = [head];
      for (let i = p.range.start; i < p.range.end; i++) lines.push(renderBlock(doc.blocks[i], i));
      return lines.join("\n");
    })
    .join("\n\n");
  return { parts, ranges, estTokens: used, text, trimmed };
}
