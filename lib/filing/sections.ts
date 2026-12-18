// Find the sections the extractor reads: Items (Item 7 MD&A…), the primary
// financial statements (cash flows…) and each Note. Only free-standing text
// blocks count as headings: table-of-contents rows live in tables, and
// cross-references ("see Note 13 of…") are sentences, not headings.

import { blocksForPages, findCrossReference, mainRange } from "./crossRef";
import type { ContentBlock } from "./pages";

export type SectionKind = "item" | "statement" | "note" | "full";

export interface Section {
  id: string;
  kind: SectionKind;
  /** "7", "7A", "12"; null for statements and the fallback. */
  number: string | null;
  title: string;
  /** Block range [start, end) — the heading block is `start`. */
  start: number;
  end: number;
  pageFrom: string | null;
  pageTo: string | null;
  /** How an Item was found when the filing has no "Item N." heading for it. */
  via?: "cross-reference" | "chapter-title";
  /** Found in an exhibit merged into the filing ("Exhibit 13"). */
  source?: string;
}

const MAX_HEADING = 140;
const UNIT_LINE = /^\(?(?:(?:millions|thousands|billions) of (?:u\.s\. )?dollars|(?:(?:dollars|amounts)(?: and shares)? )?in (?:millions|thousands|billions))\b[^|]{0,80}$/i;
/** "Management's Discussion and Analysis (of Financial Condition and Results of Operations)" as a chapter title. */
const MDA_CHAPTER = /^(?:management(?:['’]s)? discussion(?: and analysis)?(?: of (?:the )?financial condition and results of operations)?|financial review)(?:\s*\(continued\))?$/i;
const ITEM = /^Item\s+(\d{1,2}[A-C]?)\s*[.:]\s*(.*)$/i;
// "Note 12 - Leases", "Note 1 : Basis…", "NOTE A. SIGNIFICANT ACCOUNTING POLICIES" (IBM numbers its notes with letters).
const NOTE = /^Note\s+(\d{1,2}|[A-Z](?=\s*[-–—.:]))\s*(?:[-–—.:]\s*(.*)|)$/i;
const END_MARK = /^(SIGNATURES?|EXHIBIT INDEX|INDEX TO EXHIBITS|SCHEDULE II\b.*)$/i;

// Primary statement headings. The whole block must be the title, in any letter
// case, with or without "Consolidated", worded "Statements of X" or "X
// Statements" (Microsoft: "CASH FLOWS STATEMENTS"), optionally followed by
// "(Continued)" or a unit line. Sentences that merely mention a statement, and
// look-alikes such as "Cash Flows" or "Off-Balance Sheet Arrangements", fail.
// "Johnson & Johnson and subsidiaries consolidated statements of cash flows"
const C = String.raw`^(?:[a-z][\w.,&'’ -]{1,60}?\s+and\s+subsidiaries\s+)?(?:consolidated\s+)?`;
// Caterpillar: "… for the Years Ended December 31," / "… at December 31,".
// J&J: "… At December 28, 2025 and December 29, 2024".
const DATE = String.raw`[A-Z][a-z]+(?:\s+\d{1,2})?(?:,\s*\d{4})?`;
const PERIOD = String.raw`(?:\s+(?:for the (?:fiscal )?years? ended|at|as of)\s+${DATE}(?:\s*(?:,|and)\s*(?:${DATE}|\d{4}))*,?)?`;
const TAIL = String.raw`${PERIOD}(?:\s*[-–—,]?\s*\((?:continued|unaudited|(?:(?:dollars|amounts)(?: and shares)? )?in (?:millions|thousands|billions)[^)]*|note \d{1,2}|[a-z0-9])\))*\s*$`;
const OWNERS = String.raw`(?:shareholders|stockholders|shareowners)['’]?`;
const PNL = String.raw`(?:income|operations|earnings)(?:\s*\((?:loss|deficit)\))?`;
// Titles that are statements only as "Consolidated X for the years ended / at <date>".
const DATED = (title: string) => String.raw`(?<=^consolidated\s+)${title}(?=\s+(?:for the|at|as of)\s)`;
const statement = (body: string) => new RegExp(`${C}(?:${body})${TAIL}`, "i");

export const STATEMENTS: [RegExp, string, string][] = [
  [statement(String.raw`balance sheets?|statements? of financial (?:position|condition)|${DATED("financial position")}`), "stmt-balance-sheet", "Consolidated Balance Sheets"],
  [
    statement(String.raw`statements? of comprehensive ${PNL}|comprehensive ${PNL} statements?`),
    "stmt-comprehensive",
    "Consolidated Statements of Comprehensive Income",
  ],
  [
    statement(String.raw`statements? of ${PNL}(?: and comprehensive ${PNL})?|${PNL} statements?|${DATED("results of operations")}`),
    "stmt-income",
    "Consolidated Statements of Income",
  ],
  [
    statement(String.raw`statements? of (?:changes in )?(?:${OWNERS} )?equity(?:\s*\(deficit\))?|${OWNERS} equity statements?`),
    "stmt-equity",
    "Consolidated Statements of Shareholders' Equity",
  ],
  [statement(String.raw`statements? of cash flows?|cash flows? statements?`), "stmt-cash-flows", "Consolidated Statements of Cash Flows"],
];

// "1. REPORTING AND ACCOUNTING POLICIES", "1.Operations and…", or "(1)" with the title in the next block (Berkshire).
const BARE_NOTE = /^(?:\((\d{1,2})\)|(\d{1,2})\.)\s*([A-Z][A-Za-z0-9 ,&'’()/-]{2,90})?$/;

/** "Notes to (the) (Consolidated) Financial Statements": ends the last statement, not Item 8. */
const NOTES_INTRO = /^notes to (?:the )?(?:consolidated )?financial statements(?:\s*\(continued\))?$/i;

/** Statement headings within this many blocks of each other form the statements. */
const CLUSTER = 120;

/** How far after a statement heading its table must start (headings, dates, unit lines in between). */
const TABLE_WITHIN = 8;

interface Heading {
  id: string;
  kind: Exclude<SectionKind, "full"> | "end" | "boundary";
  number: string | null;
  title: string;
  at: number;
}

/**
 * The text of a block that can be a heading: a short text block, or a table
 * with a single row of one or two short cells (Intel sets every statement and
 * note heading in such a table: "Note 1 : | Basis of Presentation"). Tables
 * with several rows (contents pages, indexes) never count.
 */
export function headingText(b: ContentBlock | undefined): string | null {
  if (!b) return null;
  if (b.kind === "text") return b.text.length < MAX_HEADING ? b.text : null;
  // A second row may only be a unit line: "Millions of dollars, except per-share amounts".
  if (b.rows.length > 2 || (b.rows.length === 2 && !UNIT_LINE.test(b.rows[1].join(" ").trim()))) return null;
  // Chevron sets a "Financial Table of Contents" back-link beside every heading.
  const cells = b.rows[0].map((c) => c.trim()).filter((c) => c && !/^(?:financial )?table of contents$/i.test(c));
  if (!cells.length || cells.length > 2) return null;
  const t = cells.join(" ").replace(/\s+/g, " ");
  return t.length < MAX_HEADING ? t : null;
}

/** A multi-row table with a statement title as a single-cell row among its first 3 rows. */
function titleRow(b: ContentBlock): (typeof STATEMENTS)[number] | null {
  if (b.kind !== "table" || b.rows.length < 5) return null;
  for (const [k, row] of b.rows.slice(0, 3).entries()) {
    const cells = row.map((c) => c.trim()).filter(Boolean);
    if (cells.length !== 1) continue; // "STATEMENT 1 | Caterpillar Inc."
    // Below the first row "Consolidated" is required: a summary table's
    // "Income statement" row is not a title (GE's first row "STATEMENT OF OPERATIONS" is).
    const st = k === 0 || /consolidated/i.test(cells[0]) ? STATEMENTS.find(([re]) => re.test(cells[0])) : undefined;
    if (st) return st;
  }
  return null;
}

function nextTitle(blocks: ContentBlock[], i: number): string | null {
  const t = headingText(blocks[i + 1]);
  return t && !ITEM.test(t) && !NOTE.test(t) ? t : null;
}

function detect(blocks: ContentBlock[]): Heading[] {
  const items = new Map<string, Heading>(); // last occurrence wins (the ToC comes first)
  const others = new Map<string, Heading>(); // first occurrence wins ("(continued)" repeats)
  const ends: Heading[] = [];
  const statementCandidates: Heading[] = [];
  const inTable = new Set<number>();
  // Used only when the filing has no "Note N" headings at all.
  const bareNotes: Heading[] = [];

  blocks.forEach((b, at) => {
    // A statement table titled in its own first rows ("Wells Fargo & Company and
    // Subsidiaries" / "Consolidated Statement of Cash Flows" / dates…).
    const titled = titleRow(b);
    if (titled) {
      statementCandidates.push({ id: titled[1], kind: "statement", number: null, title: titled[2], at });
      inTable.add(at);
      return;
    }
    // A statement title with its company, dates and units may run past MAX_HEADING (J&J).
    const t = headingText(b) ?? (b.kind === "text" && b.text.length < 240 && STATEMENTS.some(([re]) => re.test(b.text)) ? b.text : null);
    if (t === null) return;

    const item = ITEM.exec(t);
    if (item) {
      const number = item[1].toUpperCase();
      const title = item[2] || nextTitle(blocks, at) || `Item ${number}`;
      items.set(number, { id: `item-${number.toLowerCase()}`, kind: "item", number, title, at });
      return;
    }

    // "1. REPORTING AND ACCOUNTING POLICIES" (Progressive): a bare number counts
    // only after "Notes to … Financial Statements", in capitals and in sequence.
    const bare = BARE_NOTE.exec(t);
    if (bare && ends.some((e) => e.kind === "boundary") && Number(bare[1] ?? bare[2]) === bareNotes.length + 1) {
      const title = bare[3] ?? nextTitle(blocks, at);
      if (title) {
        const number = String(bareNotes.length + 1);
        bareNotes.push({ id: `note-${number}`, kind: "note", number, title, at });
        return;
      }
    }

    const note = NOTE.exec(t);
    if (note && (note[2] || /^Note\s+\d{1,2}\s*[.:]?$/i.test(t))) {
      const number = /^\d+$/.test(note[1]) ? String(Number(note[1])) : note[1].toUpperCase();
      const title = note[2] || nextTitle(blocks, at);
      if (title && !others.has(`note-${number}`)) {
        others.set(`note-${number}`, { id: `note-${number}`, kind: "note", number, title, at });
      }
      return;
    }

    const st = STATEMENTS.find(([re]) => re.test(t));
    if (st) {
      statementCandidates.push({ id: st[1], kind: "statement", number: null, title: st[2], at });
      return;
    }
    // Only the first one ends the statements: many filers repeat it, often
    // with "(Continued)", at the top of every Notes page.
    if (NOTES_INTRO.test(t)) {
      if (!ends.some((e) => e.kind === "boundary")) ends.push({ id: "notes-intro", kind: "boundary", number: null, title: t, at });
      return;
    }
    if (t === t.toUpperCase() && END_MARK.test(t)) ends.push({ id: "end", kind: "end", number: null, title: t, at });
  });

  // One heading per statement: the first that is followed by its table before
  // the next statement heading (an index or contents list written as plain
  // paragraphs has no table under each entry). "(Continued)" repeats come later.
  const isStatementAt = new Set(statementCandidates.map((c) => c.at));
  const hasTable = (at: number) => {
    if (inTable.has(at)) return true;
    for (let i = at + 1; i < Math.min(blocks.length, at + 1 + TABLE_WITHIN); i++) {
      if (blocks[i].kind === "table") return true;
      if (isStatementAt.has(i)) return false;
    }
    return false;
  };
  // Prefer headings among the other statements (within CLUSTER blocks of two
  // other statement kinds): an MD&A subsection titled "Consolidated Statement
  // of Income" (Chevron) stands alone.
  const qualified = statementCandidates.filter((c) => hasTable(c.at));
  const clustered = (c: Heading) =>
    new Set(qualified.filter((o) => o.id !== c.id && Math.abs(o.at - c.at) <= CLUSTER).map((o) => o.id)).size >= 2;
  for (const c of qualified) if (!others.has(c.id) && clustered(c)) others.set(c.id, c);
  for (const c of qualified) if (!others.has(c.id)) others.set(c.id, c);

  if (![...others.values()].some((h) => h.kind === "note")) for (const n of bareNotes) others.set(n.id, n);
  return [...items.values(), ...others.values(), ...ends].sort((a, b) => a.at - b.at);
}

function pageRange(blocks: ContentBlock[], start: number, end: number): [string | null, string | null] {
  let from: string | null = null;
  let to: string | null = null;
  for (let i = start; i < end && from === null; i++) from = blocks[i].page;
  for (let i = end - 1; i >= start && to === null; i--) to = blocks[i].page;
  return [from, to];
}

const DEFAULT_ITEM_TITLES: Record<string, string> = {
  "7": "Management's Discussion and Analysis of Financial Condition and Results of Operations",
  "7A": "Quantitative and Qualitative Disclosures About Market Risk",
  "8": "Financial Statements and Supplementary Data",
};

/** Items 7, 7A and 8 from the "Form 10-K Cross-Reference Index" (Intel, GE…). */
function fromCrossReference(blocks: ContentBlock[]): Section[] {
  const index = findCrossReference(blocks);
  if (!index) return [];
  const item = (n: string) => index.items.find((i) => i.number === n);
  const eight = mainRange(item("8"));
  const out: Section[] = [];
  for (const n of ["7", "7A", "8"]) {
    const range = n === "8" ? eight : mainRange(item(n), eight);
    const at = range && blocksForPages(blocks, range);
    if (!at || at.start >= index.at) continue;
    const [pageFrom, pageTo] = pageRange(blocks, at.start, at.end);
    out.push({
      id: `item-${n.toLowerCase()}`,
      kind: "item",
      number: n,
      title: DEFAULT_ITEM_TITLES[n],
      start: at.start,
      end: at.end,
      pageFrom,
      pageTo,
      via: "cross-reference",
    });
  }
  return out;
}

/**
 * MD&A by its chapter title: the first heading-like block with that title that
 * is followed by body text (a contents entry is followed by more entries;
 * Chevron repeats the title at the top of every MD&A page). It runs to the
 * next statement, note or end heading.
 */
function fromChapterTitle(blocks: ContentBlock[], headings: Heading[]): Section[] {
  const hasBody = (at: number) =>
    blocks.slice(at + 1, at + 6).some((b) => b.pageIndex === blocks[at].pageIndex && b.kind === "text" && b.text.length >= 200);
  let at = -1;
  blocks.forEach((b, i) => {
    const t = headingText(b);
    if (at < 0 && t && MDA_CHAPTER.test(t) && hasBody(i)) at = i;
  });
  if (at < 0) return [];
  const next = headings.find((h) => h.at > at && h.kind !== "item");
  const end = next ? next.at : blocks.length;
  const [pageFrom, pageTo] = pageRange(blocks, at, end);
  return [{ id: "item-7", kind: "item", number: "7", title: DEFAULT_ITEM_TITLES["7"], start: at, end, pageFrom, pageTo, via: "chapter-title" }];
}

/** Below this, an Item 7 is a pointer to pages elsewhere, not the MD&A itself. */
const STUB_CHARS = 1500;
const textLength = (blocks: ContentBlock[], s: Section) =>
  blocks.slice(s.start, s.end).reduce((n, b) => n + (b.kind === "text" ? b.text.length : b.rows.flat().join(" ").length), 0);

export function findSections(blocks: ContentBlock[]): Section[] {
  const headings = detect(blocks);
  const sections: Section[] = [];

  headings.forEach((h, k) => {
    if (h.kind === "end" || h.kind === "boundary") return;
    // Items run to the next item (they contain statements and notes);
    // statements and notes stop at the next heading of any kind.
    const next = headings.slice(k + 1).find((n) => (h.kind === "item" ? n.kind === "item" || n.kind === "end" : true));
    const end = next ? next.at : blocks.length;
    if (end <= h.at) return;
    const [pageFrom, pageTo] = pageRange(blocks, h.at, end);
    sections.push({ id: h.id, kind: h.kind, number: h.number, title: h.title, start: h.at, end, pageFrom, pageTo });
  });

  // No "Item 7/7A/8" headings: the cross-reference index, else the MD&A chapter title.
  // An Item 7 that only points elsewhere ("The index to MD&A is presented in the
  // Financial Table of Contents", Chevron) gives way to the chapter title.
  const stub = sections.find((s) => s.id === "item-7" && textLength(blocks, s) < STUB_CHARS);
  const noItems = !sections.some((s) => s.kind === "item" && ["7", "7A", "8"].includes(s.number ?? ""));
  if (noItems || stub) {
    const added = noItems ? fromCrossReference(blocks) : [];
    if (!added.length) added.push(...fromChapterTitle(blocks, headings).filter((s) => !stub || s.start > stub.start));
    if (stub && added.length) sections.splice(sections.indexOf(stub), 1);
    // Without an end heading the last note would run into the pages after Item 8,
    // or into an MD&A printed after the notes (Progressive's annual report).
    const clip = (s: Section, end: number) => {
      s.end = end;
      [s.pageFrom, s.pageTo] = pageRange(blocks, s.start, s.end);
    };
    const eight = added.find((s) => s.number === "8");
    for (const s of sections) {
      if (s.kind === "item") continue;
      if (eight && s.start >= eight.start && s.start < eight.end && s.end > eight.end) clip(s, eight.end);
      const into = added.find((a) => a.number !== "8" && s.start < a.start && s.end > a.start);
      if (into) clip(s, into.start);
    }
    sections.push(...added);
    sections.sort((a, b) => a.start - b.start || (a.kind === "item" ? -1 : 0) - (b.kind === "item" ? -1 : 0));
  }

  if (!sections.length && blocks.length) {
    const [pageFrom, pageTo] = pageRange(blocks, 0, blocks.length);
    sections.push({ id: "full", kind: "full", number: null, title: "Full filing", start: 0, end: blocks.length, pageFrom, pageTo });
  }
  return sections;
}
