// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
// The filing text a line-classification call may use (step 4, mapline.v1),
// chosen by code from the parsed 10-K: the printed balance-sheet table that
// holds the line, and the Note that describes it (by its title, else the Note
// whose text names the line). Pure, unit-tested.

import { pageRef } from "../filing/exhibits";
import { sectionAt, type FilingDocument } from "../filing/document";
import type { Section } from "../filing/sections";
import { estimateTokens, renderBlock, type BlockRange } from "./chunks";
import { noteForLabel } from "./explainContext";

export const MAPLINE_BUDGET_TOKENS = 12000;

const STOP = new Set(["and", "the", "other", "current", "noncurrent", "non", "net", "total", "long", "term", "short"]);

/** The Note whose text names the line ("accrued expenses and other current liabilities"), most mentions first. */
export function noteMentioning(doc: FilingDocument, label: string): Section | null {
  const phrase = label.toLowerCase().replace(/\s+/g, " ").trim();
  const words = phrase.match(/[a-z]{4,}/g)?.filter((w) => !STOP.has(w)) ?? [];
  let best: { s: Section; score: number } | null = null;
  for (const s of doc.sections.filter((x) => x.kind === "note")) {
    let text = "";
    for (let i = s.start; i < s.end; i++) {
      const b = doc.blocks[i];
      text += ` ${b.kind === "text" ? b.text : b.rows.map((r) => r.join(" ")).join(" ")}`.toLowerCase();
    }
    const exact = text.split(phrase).length - 1;
    const score = exact * 10 + (words.length && words.every((w) => text.includes(w)) ? 1 : 0);
    if (score > 0 && (!best || score > best.score)) best = { s, score };
  }
  return best?.s ?? null;
}

export function buildMapLineContext(doc: FilingDocument, line: { blockIndex: number; label: string }, budget = MAPLINE_BUDGET_TOKENS): { ranges: BlockRange[]; text: string; estTokens: number } {
  const ranges: BlockRange[] = [{ start: line.blockIndex, end: line.blockIndex + 1 }];
  const tokens = (r: BlockRange) => {
    let n = 0;
    for (let i = r.start; i < r.end; i++) n += estimateTokens(renderBlock(doc.blocks[i], i)) + 1;
    return n;
  };
  let used = tokens(ranges[0]);
  const note = noteForLabel(doc, line.label) ?? noteMentioning(doc, line.label);
  if (note) {
    const r = { start: note.start, end: note.end };
    const t = tokens(r);
    if (used + t <= budget) {
      ranges.push(r);
      used += t;
    } else {
      // Too long: the Note's first part, where the line is usually broken down.
      let end = note.start;
      while (end < note.end && used + tokens({ start: note.start, end: end + 1 }) <= budget) end++;
      if (end > note.start) ranges.push({ start: note.start, end });
      used += tokens({ start: note.start, end });
    }
  }
  const text = ranges
    .map((r) => {
      const s = sectionAt(doc.sections, r.start);
      const lines = [`=== ${s?.title ?? "Filing"} (${pageRef(doc.blocks[r.start].page)}) ===`];
      for (let i = r.start; i < r.end; i++) lines.push(renderBlock(doc.blocks[i], i));
      return lines.join("\n");
    })
    .join("\n\n");
  return { ranges, text, estTokens: used };
}
