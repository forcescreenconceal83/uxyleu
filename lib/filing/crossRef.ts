// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
// "Form 10-K Cross-Reference Index": filers with their own annual-report
// layout (Intel, GE, …) print a table mapping each 10-K Item to printed pages
// instead of "Item 7." headings. Pure, tested.

import type { ContentBlock } from "./pages";

const ITEM_CELL = /^item\s+(\d{1,2}[a-c]?)\.?\s*(.*)$/i;
const PAGE_REF = /(\d{1,3})(?:\s*[-–—]\s*(\d{1,3}))?/g;

export interface CrossRefItem {
  number: string;
  title: string;
  /** Printed page ranges listed for the item and its sub-rows. */
  pages: [number, number][];
}

export interface CrossReference {
  /** Block index of the index table. */
  at: number;
  items: CrossRefItem[];
}

/** Page references in one cell: "Pages 28-30, 30", "Page 48", "62–68". Item numbers and notes like "(a)" are ignored. */
export function pageRefs(cell: string): [number, number][] {
  const c = cell.trim();
  if (!/^pages?\b/i.test(c) && !/^[\d\s,–—-]+$/.test(c)) return [];
  const out: [number, number][] = [];
  for (const m of c.matchAll(PAGE_REF)) {
    const a = Number(m[1]);
    const b = m[2] ? Number(m[2]) : a;
    if (a > 0 && b >= a && b - a < 400) out.push([a, b]);
  }
  return out;
}

/** The index table: the one with the most "Item N." rows carrying page references (at least 5 items). */
export function findCrossReference(blocks: ContentBlock[]): CrossReference | null {
  let best: CrossReference | null = null;
  blocks.forEach((b, at) => {
    if (b.kind !== "table") return;
    const items: CrossRefItem[] = [];
    let current: CrossRefItem | null = null;
    for (const row of b.rows) {
      const cells = row.map((c) => c.trim()).filter(Boolean);
      if (!cells.length) continue;
      const head = ITEM_CELL.exec(cells[0]);
      if (head) {
        current = { number: head[1].toUpperCase(), title: (head[2] || cells[1] || "").replace(/:$/, ""), pages: [] };
        items.push(current);
      } else if (/^part\s+[ivx]+$/i.test(cells[0]) || /^signatures?$/i.test(cells[0])) {
        current = null;
        continue;
      }
      if (current) for (const cell of cells.slice(head ? 1 : 0)) current.pages.push(...pageRefs(cell));
    }
    const withPages = items.filter((i) => i.pages.length);
    if (withPages.length >= 5 && (!best || withPages.length > best.items.filter((i) => i.pages.length).length)) best = { at, items };
  });
  return best;
}

/** Merge page ranges into contiguous runs. */
function runs(ranges: [number, number][]): [number, number][] {
  const sorted = [...ranges].sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  for (const [a, b] of sorted) {
    const last = out[out.length - 1];
    if (last && a <= last[1] + 1) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

/**
 * The main page range of an item: its largest contiguous run of pages,
 * leaving out pages inside `exclude` (Item 7's "critical accounting
 * estimates" also point into the Notes, which belong to Item 8).
 */
export function mainRange(item: CrossRefItem | undefined, exclude: [number, number] | null = null): [number, number] | null {
  if (!item?.pages.length) return null;
  const kept = item.pages.filter(([a, b]) => !exclude || b < exclude[0] || a > exclude[1]);
  const r = runs(kept.length ? kept : item.pages);
  return r.reduce<[number, number] | null>((best, x) => (!best || x[1] - x[0] > best[1] - best[0] ? x : best), null);
}

/** Block range [start, end) covering printed pages from..to (numeric page labels). */
export function blocksForPages(blocks: ContentBlock[], [from, to]: [number, number]): { start: number; end: number } | null {
  const num = (b: ContentBlock) => (b.page !== null && /^\d+$/.test(b.page) ? Number(b.page) : null);
  const start = blocks.findIndex((b) => {
    const n = num(b);
    return n !== null && n >= from;
  });
  if (start < 0) return null;
  let end = blocks.length;
  for (let i = start; i < blocks.length; i++) {
    const n = num(blocks[i]);
    if (n !== null && n > to) {
      end = i;
      break;
    }
  }
  return end > start ? { start, end } : null;
}
