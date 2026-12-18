// free signals: https://194-242-56-10.sslip.io/m/gh
// Which parts of the filing the extractor sends, and how they are packed into
// calls. Only Item 7 (MD&A), the cash flow statement and the Notes are sent;
// whole sections are packed together up to a token budget, and a section is
// split at block boundaries only when it alone exceeds the budget. Pure.

import { pageRef } from "../filing/exhibits";
import type { FilingDocument } from "../filing/document";
import type { ContentBlock } from "../filing/pages";
import type { Section } from "../filing/sections";

export const DEFAULT_CHUNK_TOKENS = 60000;
export const CHUNK_SIZES = [60000, 30000, 15000] as const;

export interface BlockRange {
  start: number;
  end: number; // exclusive
}

export interface Chunk {
  id: string;
  ranges: BlockRange[];
  sectionIds: string[];
  estTokens: number;
}

// "full" is the whole filing when no section was recognised: it is planned
// only when the analyst confirms reading all of it (planChunks `full`).
export const isExtractSection = (s: Section) => s.id === "item-7" || s.id === "stmt-cash-flows" || s.kind === "note" || s.kind === "full";

/** No Item, statement or note heading was recognised: the only section is the whole filing. */
export const isUnrecognised = (doc: FilingDocument) => doc.sections.every((s) => s.kind === "full");

/** ~4 characters per token: good enough for budgeting, not for billing. */
export const estimateTokens = (text: string) => Math.ceil(text.length / 4);

export function renderBlock(b: ContentBlock, i: number): string {
  const page = pageRef(b.page);
  if (b.kind === "text") return `[b${i} · ${page}] ${b.text}`;
  return b.rows.map((r) => `[b${i} · ${page} · table] ${r.join(" | ")}`).join("\n");
}

/** FNV-1a 32-bit, hex: a stable, dependency-free content hash. */
export function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

const sectionOf = (doc: FilingDocument, i: number) =>
  doc.sections.filter(isExtractSection).find((s) => i >= s.start && i < s.end) ?? null;

/** The text sent to the model: section headers + tagged block lines. */
export function renderChunk(doc: FilingDocument, ranges: BlockRange[]): string {
  const out: string[] = [];
  for (const r of ranges) {
    const s = sectionOf(doc, r.start);
    if (s) out.push(`=== ${s.title} (${pageRef(s.pageFrom)}–${s.pageTo ?? "—"}) ===`);
    for (let i = r.start; i < r.end; i++) out.push(renderBlock(doc.blocks[i], i));
  }
  return out.join("\n");
}

const rangeTokens = (doc: FilingDocument, r: BlockRange) => {
  let n = 0;
  for (let i = r.start; i < r.end; i++) n += estimateTokens(renderBlock(doc.blocks[i], i)) + 1;
  return n;
};

/** Split one range into pieces of at most `budget` tokens, at block boundaries. */
function splitRange(doc: FilingDocument, r: BlockRange, budget: number): BlockRange[] {
  const pieces: BlockRange[] = [];
  let start = r.start;
  let used = 0;
  for (let i = r.start; i < r.end; i++) {
    const t = estimateTokens(renderBlock(doc.blocks[i], i)) + 1;
    if (used + t > budget && i > start) {
      pieces.push({ start, end: i });
      start = i;
      used = 0;
    }
    used += t;
  }
  pieces.push({ start, end: r.end });
  return pieces;
}

function makeChunk(doc: FilingDocument, ranges: BlockRange[], budget: number): Chunk {
  const sectionIds = [...new Set(ranges.map((r) => sectionOf(doc, r.start)?.id).filter((x): x is string => !!x))];
  const estTokens = ranges.reduce((n, r) => n + rangeTokens(doc, r), 0);
  const key = ranges.map((r) => `${r.start}-${r.end}`).join(",");
  return { id: `k${budget / 1000}-${hash(key)}`, ranges, sectionIds, estTokens };
}

/** Pack the extract sections into calls of at most `budget` estimated tokens. */
export function planChunks(doc: FilingDocument, budget = DEFAULT_CHUNK_TOKENS, opts: { full?: boolean } = {}): Chunk[] {
  const pieces = doc.sections
    .filter((s) => isExtractSection(s) && (s.kind !== "full" || !!opts.full))
    .sort((a, b) => a.start - b.start)
    .flatMap((s) => {
      const r = { start: s.start, end: s.end };
      return rangeTokens(doc, r) > budget ? splitRange(doc, r, budget) : [r];
    });

  const chunks: Chunk[] = [];
  let current: BlockRange[] = [];
  let used = 0;
  for (const p of pieces) {
    const t = rangeTokens(doc, p);
    if (current.length && used + t > budget) {
      chunks.push(makeChunk(doc, current, budget));
      current = [];
      used = 0;
    }
    current.push(p);
    used += t;
  }
  if (current.length) chunks.push(makeChunk(doc, current, budget));
  return chunks;
}

/** Halve a chunk that was too slow: between ranges first, else inside its single range. */
export function splitChunk(doc: FilingDocument, chunk: Chunk, budget: number): Chunk[] | null {
  if (chunk.ranges.length > 1) {
    const total = chunk.estTokens;
    let acc = 0;
    let cut = 1;
    for (let k = 0; k < chunk.ranges.length - 1; k++) {
      acc += rangeTokens(doc, chunk.ranges[k]);
      cut = k + 1;
      if (acc >= total / 2) break;
    }
    return [makeChunk(doc, chunk.ranges.slice(0, cut), budget), makeChunk(doc, chunk.ranges.slice(cut), budget)];
  }
  const r = chunk.ranges[0];
  if (r.end - r.start < 2) return null;
  const halves = splitRange(doc, r, Math.ceil(rangeTokens(doc, r) / 2));
  if (halves.length < 2) return null;
  const mid = halves[Math.floor(halves.length / 2)].start;
  return [makeChunk(doc, [{ start: r.start, end: mid }], budget), makeChunk(doc, [{ start: mid, end: r.end }], budget)];
}

/** Server-side guard: ranges sent by the client must lie inside an extract section. */
export function validateRanges(doc: FilingDocument, ranges: BlockRange[]): string | null {
  if (!ranges.length || ranges.length > 60) return "ranges must list 1 to 60 block ranges";
  for (const r of ranges) {
    if (!Number.isInteger(r.start) || !Number.isInteger(r.end) || r.start < 0 || r.end <= r.start || r.end > doc.blocks.length) {
      return `invalid range ${r.start}-${r.end}`;
    }
    const s = sectionOf(doc, r.start);
    if (!s || r.end > s.end) return `range ${r.start}-${r.end} is outside MD&A, the cash flow statement and the Notes`; // or the whole filing, when nothing was recognised
  }
  return null;
}
