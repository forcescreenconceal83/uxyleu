// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
// Incorporation by reference: some filers (IBM, several banks) print MD&A and
// the financial statements in the Annual Report to Shareholders, filed as
// Exhibit 13, and Items 7 and 8 of the 10-K only point to it. Pure, tested;
// lib/sec/filingDocument.ts fetches the exhibit and calls mergeExhibit.

import type { FilingDocument } from "./document";
import { htmlToBlocks } from "./html";
import type { ContentBlock } from "./pages";

// "incorporated herein by reference", "incorporated into this item by reference"
const BY_REFERENCE = /incorporated\b.{0,30}?\bby\s+reference/i;
// "Exhibit 13", "2025 Annual Report to Shareholders", "in our Annual Report"; not
// "Item 15 of this annual report" (the statements are in the 10-K itself, Symantec).
const EXHIBIT_13 = /exhibit\s+13|annual\s+report\s+to\s+(?:share|stock)holders|\b(?:our|the)\s+(?:\d{4}\s+)?annual\s+report\b/i;

/** Printed page label of a block from an exhibit: "EX13-45" (shown as "Exhibit 13 p.45"). */
const EXHIBIT_PAGE = /^EX(\d{1,3})-(.+)$/;

/** "p.45", "Exhibit 13 p.45", "p.—". */
export function pageRef(label: string | null | undefined): string {
  const m = label ? EXHIBIT_PAGE.exec(label) : null;
  return m ? `Exhibit ${m[1]} p.${m[2]}` : `p.${label ?? "—"}`;
}

/** "p.13–30", "Exhibit 13 p.45–60". */
export function pageSpan(from: string | null, to: string | null): string {
  if (from === null) return "";
  if (to === null || to === from) return pageRef(from);
  const a = EXHIBIT_PAGE.exec(from);
  const b = EXHIBIT_PAGE.exec(to);
  if (a && b && a[1] === b[1]) return `Exhibit ${a[1]} p.${a[2]}–${b[2]}`;
  return `${pageRef(from)}–${b ? pageRef(to) : to}`;
}

/**
 * Items 7 or 8 incorporate the Annual Report (Exhibit 13) by reference. Read in
 * those Items when they were found, else in any block naming Item 7 or 8.
 */
export function incorporatesExhibit13(doc: FilingDocument): boolean {
  const items = doc.sections.filter((s) => s.kind === "item" && (s.number === "7" || s.number === "8"));
  const says = (b: ContentBlock) => {
    const t = b.kind === "text" ? b.text : b.rows.map((r) => r.join(" ")).join(" ");
    return BY_REFERENCE.test(t) && EXHIBIT_13.test(t);
  };
  if (items.length) return items.some((s) => doc.blocks.slice(s.start, Math.min(s.end, s.start + 12)).some(says));
  return doc.blocks.some((b) => says(b) && /item\s+[78]\b/i.test(b.kind === "text" ? b.text : b.rows.flat().join(" ")));
}

/** The Exhibit 13 document in an EDGAR filing index page ({accession}-index.htm): the row typed "EX-13". */
export function exhibit13FromIndex(indexHtml: string): string | null {
  for (const b of htmlToBlocks(indexHtml)) {
    if (b.kind !== "table") continue;
    for (const row of b.rows) {
      if (!row.some((c) => /^EX-13(?:\.\d+)?$/i.test(c.trim()))) continue;
      // The document cell may also say "iXBRL": "ibm-20251231_d2.htm iXBRL".
      for (const c of row) {
        const file = /^\s*([\w.-]+\.html?)(?:\s|$)/i.exec(c)?.[1];
        if (file) return file;
      }
    }
  }
  return null;
}

/**
 * Append the exhibit after the primary document. Its blocks are labelled
 * "EX13-<page>" so every source reads "Exhibit 13 p.45", and its MD&A,
 * statements and notes replace the primary document's stubs with the same id
 * (an Item 7 that only says "incorporated by reference").
 */
export function mergeExhibit(primary: FilingDocument, exhibit: FilingDocument, number = "13"): FilingDocument {
  const offset = primary.blocks.length;
  const pageOffset = primary.pages.length;
  const label = (l: string | null) => (l === null ? null : `EX${number}-${l}`);
  const source = `Exhibit ${number}`;
  const blocks: ContentBlock[] = [
    ...primary.blocks,
    ...exhibit.blocks.map((b) => ({ ...b, pageIndex: b.pageIndex + pageOffset, page: label(b.page), source })),
  ];
  const pages = [
    ...primary.pages,
    ...exhibit.pages.map((p) => ({ ...p, index: p.index + pageOffset, label: label(p.label), start: p.start + offset, end: p.end + offset })),
  ];
  const found = exhibit.sections
    .filter((s) => s.kind !== "full")
    .map((s) => ({ ...s, start: s.start + offset, end: s.end + offset, pageFrom: label(s.pageFrom), pageTo: label(s.pageTo), source }));
  const replaced = new Set(found.map((s) => s.id));
  const sections = [...primary.sections.filter((s) => !replaced.has(s.id) && s.kind !== "full"), ...found];
  return {
    blocks,
    pages,
    sections,
    stats: {
      pages: pages.length,
      numberedPages: pages.filter((p) => p.label !== null).length,
      blocks: blocks.length,
      tables: blocks.filter((b) => b.kind === "table").length,
      sections: sections.length,
    },
  };
}
