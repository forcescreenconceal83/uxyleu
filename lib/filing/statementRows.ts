// The balance sheet and income statement as printed in the 10-K: one row per
// table line, with its label, its figures in M$ (one per year column), its
// page and its place in the parsed document. Lines a company tags with its
// own XBRL elements are missing from companyfacts (standard us-gaap only);
// these rows name them (lib/finance/printedLines.ts). Pure, unit-tested.

import type { FilingDocument } from "./document";

export type Scale = "billions" | "millions" | "thousands" | "units";

export interface PrintedRow {
  label: string;
  /** One figure per year column, in M$ (null for "—" or an empty cell). */
  valuesM: (number | null)[];
  /** The cells as printed, for the conversion ("129,528 thousand $ → 129.5 M$"). */
  raw: (string | null)[];
  /** "Total current liabilities", "Total assets"…: subtotals, never a line. */
  total: boolean;
  page: string | null;
  blockIndex: number;
  rowIndex: number;
}

export interface PrintedStatement {
  kind: "balance" | "income";
  sectionId: string;
  title: string;
  scale: Scale;
  rows: PrintedRow[];
}

const TO_M: Record<Scale, number> = { billions: 1000, millions: 1, thousands: 0.001, units: 1e-6 };
const SCALE = /\b(?:in|dollars in|amounts in|\$ in)\s+(billions|millions|thousands)\b/i;
// "(16,549" + ")" split over cells is joined first; "—" and "-" are an empty column.
const FIGURE = /^\(?\s*\$?\s*\d[\d,]*(?:\.\d+)?\s*\)?$/;
const DASH = /^[—–-]{1,2}$/;
const TOTAL = /^total\b|^net (?:income|loss|earnings)\b|^income (?:\(loss\) )?before\b/i;

/** The figures of one row after its label: parentheses closed, "$" cells and empty cells dropped. */
export function rowFigures(cells: string[]): string[] {
  const out: string[] = [];
  for (const raw of cells) {
    const c = raw.replace(/ /g, " ").trim();
    if (!c || c === "$" || c === "%") continue;
    if (c === ")" && out.length) {
      out[out.length - 1] = `${out[out.length - 1]})`;
      continue;
    }
    out.push(c);
  }
  return out.filter((c) => FIGURE.test(c) || DASH.test(c));
}

function toM(cell: string, scale: Scale): number | null {
  if (DASH.test(cell)) return null;
  const negative = cell.includes("(");
  const n = Number(cell.replace(/[()$,\s]/g, ""));
  if (!Number.isFinite(n)) return null;
  return (negative ? -n : n) * TO_M[scale];
}

/** The statement's scale from the text between its heading and its table ("(in thousands, except per share data)"). */
function scaleOf(doc: FilingDocument, start: number, tableIndex: number): Scale {
  for (let i = start; i <= tableIndex; i++) {
    const b = doc.blocks[i];
    const text = b.kind === "text" ? b.text : b.rows.slice(0, 3).flat().join(" ");
    const m = SCALE.exec(text);
    if (m) return m[1].toLowerCase() as Scale;
  }
  return "units";
}

/** The rows of the first table in a statement section, or null when the section or its table is missing. */
export function printedStatement(doc: FilingDocument, kind: PrintedStatement["kind"]): PrintedStatement | null {
  const sectionId = kind === "balance" ? "stmt-balance-sheet" : "stmt-income";
  const s = doc.sections.find((x) => x.id === sectionId);
  if (!s) return null;
  // Every table of the section, in order: a statement split over two pages is two tables.
  const tables: number[] = [];
  for (let i = s.start; i < s.end; i++) if (doc.blocks[i].kind === "table") tables.push(i);
  if (!tables.length) return null;
  const scale = scaleOf(doc, s.start, tables[0]);
  const rows: PrintedRow[] = [];
  for (const bi of tables) {
    const table = doc.blocks[bi] as Extract<FilingDocument["blocks"][number], { kind: "table" }>;
    table.rows.forEach((cells, r) => {
      const label = (cells[0] ?? "").replace(/\s+/g, " ").trim();
      if (!label || /^\d{4}$/.test(label)) return;
      const figures = rowFigures(cells.slice(1));
      if (!figures.length) return;
      // A header row of years ("In millions | 2021 | 2020") is not a line.
      if (figures.every((f) => /^(?:19|20)\d{2}$/.test(f))) return;
      // Row ids are unique across the section's tables (block × 1000 + row).
      rows.push({ label, valuesM: figures.map((f) => toM(f, scale)), raw: figures.map((f) => (DASH.test(f) ? null : f)), total: TOTAL.test(label), page: table.page, blockIndex: bi, rowIndex: tables.length > 1 ? (bi - tables[0]) * 1000 + r : r });
    });
  }
  return rows.length ? { kind, sectionId, title: s.title, scale, rows } : null;
}

/** "129,528 thousand $ → 129.5 M$". */
export function rowConversion(raw: string, scale: Scale): string {
  const n = Number(raw.replace(/[()$,\s]/g, ""));
  const m = n * TO_M[scale];
  const unit = scale === "units" ? "$" : `${scale.replace(/s$/, "")} $`;
  return `${raw.replace(/[()$\s]/g, "")} ${unit} → ${m.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} M$`;
}
