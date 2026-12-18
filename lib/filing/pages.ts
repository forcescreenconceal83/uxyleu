// free signals: https://194-242-56-10.sslip.io/m/gh
// Split blocks into printed pages. Each EDGAR page ends with its printed page
// number ("29", "29.", "F-3", or a running footer like "Apple Inc. | 2025
// Form 10-K | 13") and usually starts with a "Table of Contents" back-link
// (a line or a small header table); both are removed from the text and the
// number is kept as metadata.

import type { RawBlock, TableBlock, TextBlock } from "./html";

export type ContentBlock = (TextBlock | TableBlock) & {
  /** 0-based physical page (break count). */
  pageIndex: number;
  /** Printed page label, e.g. "29" or "F-3"; null on unnumbered pages (cover). */
  page: string | null;
  /** Set on blocks merged from an exhibit ("Exhibit 13"); absent in the primary document. */
  source?: string;
};

export interface PageInfo {
  index: number;
  label: string | null;
  /** Block range [start, end) in the flat block list. */
  start: number;
  end: number;
}

// "29", "F-3", "iv", "App.-A-11" (an appendix page)
const LABEL = String.raw`(\d{1,3}|(?:[A-Za-z]{2,5}\.?-)?[A-Z]-\d{1,3}|[ivxlc]{1,7})`;
// "29", "29.", "F-3", "iv", "Page 29", "- 29 -"
const PAGE_LABEL = new RegExp(String.raw`^(?:page\s+)?[-–—]?\s*${LABEL}\.?\s*[-–—]?$`, "i");
// "Apple Inc. | 2025 Form 10-K | 13": a running footer ending in the page number.
const FOOTER_LABEL = new RegExp(String.raw`^.{0,90}(?:\||10-K)\s*${LABEL}\.?$`, "i");
// "80 | Wells Fargo & Company": the number first (a one-row footer table only).
const LEADING_LABEL = new RegExp(String.raw`^${LABEL}\s*\|\s*[^|\d]{3,90}$`, "i");
// "36 2025 FORM 10-K" (GE): the number before the report name.
const LEADING_FORM = new RegExp(String.raw`^${LABEL}\s+(?:\d{4}\s+)?(?:form 10-k|annual report)$`, "i");
const TOC_LINK = /^table of contents\b/i;

/** The printed page label in a footer block, if this block is one. */
export function pageLabelOf(b: TextBlock | TableBlock | undefined): string | null {
  if (!b) return null;
  const text =
    b.kind === "text"
      ? b.text
      : // A footer laid out as a one-row table: ["Company | 10-K", "13"].
        b.rows.length === 1 && b.rows[0].length <= 3
        ? b.rows[0].join(" | ")
        : null;
  if (!text || text.length > 100) return null;
  const m = PAGE_LABEL.exec(text) ?? FOOTER_LABEL.exec(text) ?? LEADING_FORM.exec(text) ?? (b.kind === "table" ? LEADING_LABEL.exec(text) : null);
  return m ? m[1] : null;
}

/** A "Table of Contents" back-link at the top of a page, as text or as a small header table. */
function isPageHeader(b: TextBlock | TableBlock | undefined): boolean {
  if (!b) return false;
  if (b.kind === "text") return TOC_LINK.test(b.text) && b.text.length < 80;
  return b.rows.length <= 2 && b.rows.some((r) => r.some((c) => TOC_LINK.test(c)));
}

/**
 * A running header that carries the page number: a one-row table with the
 * number in the first or last cell and the chapter and company in the other
 * ("Consolidated Statement of Cash Flows International Business Machines
 * Corporation and Subsidiary Companies | 45", IBM's annual report).
 */
function runningHeader(b: TextBlock | TableBlock | undefined): { label: string; text: string } | null {
  if (!b || b.kind !== "table" || b.rows.length !== 1) return null;
  const cells = b.rows[0].map((c) => c.trim()).filter(Boolean);
  if (cells.length !== 2) return null;
  const at = /^\d{1,3}$/.test(cells[1]) ? 1 : /^\d{1,3}$/.test(cells[0]) ? 0 : -1;
  if (at < 0 || cells[1 - at].length < 15 || cells[1 - at].length > 200) return null;
  return { label: cells[at], text: cells[1 - at] };
}

/** "19 Honeywell International Inc." / "The Procter & Gamble Company 19": a number beside a name, as a text line. */
function textMark(b: TextBlock | TableBlock | undefined): { label: string; text: string } | null {
  if (!b || b.kind !== "text" || b.text.length > 90) return null;
  const m = /^(\d{1,3})\s+([^\d|]{3,80})$/.exec(b.text) ?? /^([^\d|]{3,80}?)\s+(\d{1,3})$/.exec(b.text);
  if (!m) return null;
  return /^\d/.test(m[1]) ? { label: m[1], text: m[2].trim() } : { label: m[2], text: m[1].trim() };
}

/** The longest word-aligned suffix shared by the header texts (the company name), if most headers have it. */
function sharedSuffix(texts: string[]): string {
  if (texts.length < 5) return "";
  const words = texts.map((t) => t.split(" "));
  let n = 0;
  while (words.every((w) => w.length > n + 1 && w[w.length - 1 - n] === words[0][words[0].length - 1 - n])) n++;
  const suffix = words[0].slice(words[0].length - n).join(" ");
  return suffix.length >= 15 ? suffix : "";
}

export function assignPages(raw: RawBlock[]): { blocks: ContentBlock[]; pages: PageInfo[] } {
  const chunks: (TextBlock | TableBlock)[][] = [[]];
  for (const b of raw) {
    if (b.kind === "break") chunks.push([]);
    else chunks[chunks.length - 1].push(b);
  }

  // Running headers count only when most pages without a footer number have one.
  const headers = chunks.map((c) => (pageLabelOf(c[c.length - 1]) === null ? runningHeader(c[isPageHeader(c[0]) ? 1 : 0]) : null));
  const unlabelled = chunks.filter((c) => c.length && pageLabelOf(c[c.length - 1]) === null).length;
  const useHeaders = headers.filter(Boolean).length >= Math.max(3, unlabelled / 2);
  const suffix = useHeaders ? sharedSuffix(headers.filter((h) => h !== null).map((h) => h.text)) : "";
  let chapter: string | null = null;

  // A page number beside the company name, as a plain line at the foot or the
  // top of the page: counts only when the same name repeats on most pages.
  const firstOf = (c: (TextBlock | TableBlock)[]) => c[isPageHeader(c[0]) ? 1 : 0];
  const footerMarks = chunks.map((c) => (pageLabelOf(c[c.length - 1]) === null ? textMark(c[c.length - 1]) : null));
  const headerMarks = chunks.map((c, k) => (pageLabelOf(c[c.length - 1]) === null && !footerMarks[k] ? textMark(firstOf(c)) : null));
  const usual = (marks: ({ text: string } | null)[]) => {
    const counts = new Map<string, number>();
    for (const m of marks) if (m) counts.set(m.text, (counts.get(m.text) ?? 0) + 1);
    const [text, n] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0] ?? ["", 0];
    return n >= Math.max(3, unlabelled / 2) ? text : null;
  };
  const footerName = usual(footerMarks);
  const headerName = footerName ? null : usual(headerMarks);
  const named = chunks.map((_, k) =>
    footerName && footerMarks[k]?.text === footerName ? "footer" : headerName && headerMarks[k]?.text === headerName ? "header" : null,
  );

  const blocks: ContentBlock[] = [];
  const pages: PageInfo[] = [];
  for (const [k, chunk] of chunks.entries()) {
    const content = [...chunk];
    if (isPageHeader(content[0])) content.shift();

    let label = pageLabelOf(content[content.length - 1]);
    if (label !== null) content.pop();
    else if (named[k]) {
      // "19 Honeywell International Inc." at the foot, or "20 The Procter & Gamble Company" at the top.
      if (named[k] === "footer") content.pop();
      else content.shift();
      label = (named[k] === "footer" ? footerMarks[k] : headerMarks[k])!.label;
    } else if (useHeaders && headers[k]) {
      // The number becomes the label; the chapter title (company name removed)
      // becomes a heading where it changes, so each chapter is titled once.
      content.shift();
      label = headers[k].label;
      const title = (suffix && headers[k].text.endsWith(suffix) ? headers[k].text.slice(0, -suffix.length) : headers[k].text).trim();
      if (title && title !== chapter) content.unshift({ kind: "text", text: title, bold: true });
      chapter = title || chapter;
    }
    if (!content.length) continue;

    const index = pages.length;
    const start = blocks.length;
    for (const b of content) blocks.push({ ...b, pageIndex: index, page: label });
    pages.push({ index, label, start, end: blocks.length });
  }
  return { blocks, pages };
}
