// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
// Printed statement rows matched to the XBRL lines (docs/decisions.md,
// "Printed lines"). companyfacts holds standard us-gaap facts only, so a line
// a company tags with its own element shows up as an unexplained remainder.
// The 10-K's printed balance sheet and income statement are the list of face
// lines: each printed row is matched to a mapped line by value (then label);
// rows left over that add up to the remainder replace it, with their printed
// label, page and value, and the extension element's name when the filing's
// XBRL instance has it. Pure, unit-tested.

import type { FaceSet } from "../filing/faceStatements";
import type { ContentBlock } from "../filing/pages";
import type { PrintedRow, PrintedStatement, Scale } from "../filing/statementRows";
import type { SectionKey } from "./tags";

/** A company extension fact from the filing's XBRL instance (no dimensions). */
export interface ExtensionFact {
  /** "ptc:AccruedExpensesAndOtherLiabilityCurrent". */
  name: string;
  end: string;
  start?: string;
  valueUsd: number;
}

/** Where the filing places a lease liability that is not a line of its own (lib/filing/instance.ts leaseLocations). */
export interface LeaseLocation {
  /** "OperatingLeaseLiabilityCurrent". */
  element: string;
  end: string;
  /** The balance-sheet elements that hold it ("OtherLiabilitiesCurrent"). */
  located: string[];
}

export interface PrintedInput {
  balance: PrintedStatement | null;
  income: PrintedStatement | null;
  extensions: ExtensionFact[];
  /** Read by step 6's basic mode only (lib/peers/basicRules.ts). */
  leaseLocations?: LeaseLocation[];
  /** The face statements from the filing's own XBRL structure (lib/filing/faceStatements.ts), when read. */
  face?: FaceSet | null;
  /** The 10-K's blocks (step 2's document): its wording says where an item is reported (lib/finance/itemLocation.ts). */
  text?: { blocks: ContentBlock[] } | null;
}

/** Where a line was read in the printed statement. */
export interface PrintedRef {
  label: string;
  page: string | null;
  blockIndex: number;
  rowIndex: number;
  sectionId: string;
  /** The cell as printed and its conversion ("129,528 thousand $ → 129.5 M$"). */
  raw: string | null;
  scale: Scale;
  /** The company's own XBRL element, when the instance has one for this value. */
  extensionTag?: string;
}

/** Same figure at the statement's precision (thousands: ±0.0005 M$; millions: ±0.05). */
export const sameValue = (a: number, b: number, scale: Scale) => Math.abs(a - b) <= (scale === "thousands" ? 0.0006 : scale === "billions" ? 50 : scale === "units" ? 1e-6 : 0.06);

/** The year column: the one whose rows match the most known values of the period. */
export function columnFor(stmt: PrintedStatement, known: number[]): number | null {
  const width = Math.max(0, ...stmt.rows.map((r) => r.valuesM.length));
  let best: number | null = null;
  let bestHits = 0;
  for (let c = 0; c < width; c++) {
    const hits = stmt.rows.filter((r) => r.valuesM[c] !== null && r.valuesM[c] !== undefined && known.some((k) => sameValue(k, r.valuesM[c]!, stmt.scale))).length;
    if (hits > bestHits) {
      best = c;
      bestHits = hits;
    }
  }
  return bestHits >= 2 ? best : null;
}

export function refOf(stmt: PrintedStatement, row: PrintedRow, col: number, extensions: ExtensionFact[], end: string): PrintedRef {
  const v = row.valuesM[col];
  const ext = v === null || v === undefined ? undefined : extensions.find((e) => e.end === end && Math.abs(e.valueUsd / 1e6 - v) <= (stmt.scale === "thousands" ? 0.0006 : 0.06));
  return { label: row.label, page: row.page, blockIndex: row.blockIndex, rowIndex: row.rowIndex, sectionId: stmt.sectionId, raw: row.raw[col] ?? null, scale: stmt.scale, ...(ext ? { extensionTag: ext.name } : {}) };
}

/**
 * The printed rows of each balance-sheet section, split at the subtotal rows
 * (total current assets, total assets, total current liabilities, total
 * liabilities). A section whose bounding subtotal is not printed gets no rows.
 */
export function balanceSections(stmt: PrintedStatement, col: number, totals: { ca: number | null; assets: number | null; cl: number | null; liabilities: number | null }): Partial<Record<SectionKey, PrintedRow[]>> {
  const at = (v: number | null, from = 0) => (v === null ? -1 : stmt.rows.findIndex((r, i) => i >= from && r.valuesM[col] !== null && r.valuesM[col] !== undefined && sameValue(r.valuesM[col]!, v, stmt.scale)));
  const iCa = at(totals.ca);
  const iA = at(totals.assets, Math.max(0, iCa));
  const iCl = at(totals.cl, Math.max(0, iA));
  // Without a "Total liabilities" row, non-current liabilities end at the first equity or commitments row.
  let iL = at(totals.liabilities, Math.max(0, iCl));
  if (iL < 0 && iCl >= 0) iL = stmt.rows.findIndex((r, i) => i > iCl && /\b(?:commitments|equity|stockholders|shareholders)\b/i.test(r.label));
  const slice = (a: number, b: number) => (a >= 0 && b > a ? stmt.rows.slice(a + 1, b) : undefined);
  return { ca: iCa >= 0 ? stmt.rows.slice(0, iCa) : undefined, nca: slice(iCa, iA), cl: slice(iA, iCl), ncl: slice(iCl, iL) };
}

/** The rows between two printed figures (operating income → pre-tax income). */
export function rowsBetween(stmt: PrintedStatement, col: number, from: number, to: number): PrintedRow[] | undefined {
  const i = stmt.rows.findIndex((r) => r.valuesM[col] !== null && r.valuesM[col] !== undefined && sameValue(r.valuesM[col]!, from, stmt.scale));
  const j = stmt.rows.findIndex((r, k) => k > i && r.valuesM[col] !== null && r.valuesM[col] !== undefined && sameValue(r.valuesM[col]!, to, stmt.scale));
  return i >= 0 && j > i ? stmt.rows.slice(i + 1, j) : undefined;
}

/**
 * The unmatched rows that explain a remainder: all of them when they add up
 * to it, else the one smallest combination that does (none when two equally
 * small combinations do: never a guess). Rows with no figure are skipped.
 */
export function explainRemainder(rows: PrintedRow[], col: number, remainderM: number, tolM: number, sign: (r: PrintedRow) => number = () => 1): PrintedRow[] | null {
  const cand = rows.filter((r) => !r.total && r.valuesM[col] !== null && r.valuesM[col] !== undefined && Math.abs(r.valuesM[col]!) > 1e-9).slice(0, 14);
  const value = (r: PrintedRow) => sign(r) * r.valuesM[col]!;
  if (!cand.length) return null;
  const all = cand.reduce((s, r) => s + value(r), 0);
  if (Math.abs(all - remainderM) <= tolM) return cand;
  const hits: PrintedRow[][] = [];
  for (let mask = 1; mask < 1 << cand.length; mask++) {
    const pick = cand.filter((_, k) => mask & (1 << k));
    if (Math.abs(pick.reduce((s, r) => s + value(r), 0) - remainderM) <= tolM) hits.push(pick);
  }
  if (!hits.length) return null;
  const min = Math.min(...hits.map((h) => h.length));
  const smallest = hits.filter((h) => h.length === min);
  return smallest.length === 1 ? smallest[0] : null;
}
