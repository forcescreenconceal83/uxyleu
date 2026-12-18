// free signals: https://194-242-56-10.sslip.io/m/gh
// EDGAR 10-K HTML → a flat list of text blocks, tables (as rows) and page
// breaks. Pure (no network, no Next.js); unit-tested in html.test.ts.

import { Parser } from "htmlparser2";

export interface TextBlock {
  kind: "text";
  text: string;
  /** Most of the block is bold (headings in EDGAR HTML are bold divs). */
  bold: boolean;
}

export interface TableBlock {
  kind: "table";
  rows: string[][];
}

export type RawBlock = TextBlock | TableBlock | { kind: "break" };

const BLOCK_TAGS = new Set(["p", "div", "h1", "h2", "h3", "h4", "h5", "h6", "li", "center", "blockquote"]);
const SKIP_TAGS = new Set(["script", "style", "head", "title", "ix:header", "img"]);
const BREAK_BEFORE = /page-break-before\s*:\s*always/i;
const BREAK_AFTER = /page-break-after\s*:\s*always/i;
const HIDDEN = /display\s*:\s*none/i;
const BOLD_STYLE = /font-weight\s*:\s*(bold|[6-9]00)/i;

export function cleanText(s: string): string {
  return s.replace(/[   ]/g, " ").replace(/\s+/g, " ").trim();
}

/** Re-join cells EDGAR splits apart: "$" | "16,549" and "(16,549" | ")" or "%" . */
export function cleanRow(cells: string[]): string[] {
  const out: string[] = [];
  let pendingPrefix = "";
  for (const raw of cells) {
    const c = cleanText(raw);
    if (!c) continue;
    if (c === "$" || c === "(" || c === "$(") {
      pendingPrefix += c;
      continue;
    }
    if ((c === ")" || c === "%" || c === ")%" || c === "%)") && out.length) {
      out[out.length - 1] += c;
      continue;
    }
    out.push(pendingPrefix + c);
    pendingPrefix = "";
  }
  if (pendingPrefix && out.length) out[out.length - 1] += pendingPrefix;
  return out;
}

interface Frame {
  name: string;
  breakAfter: boolean;
  hidden: boolean;
  bold: boolean;
}

export function htmlToBlocks(html: string): RawBlock[] {
  const blocks: RawBlock[] = [];
  const stack: Frame[] = [];
  let skipDepth = 0;
  let text = "";
  let boldChars = 0;
  let table: { rows: string[][]; row: string[] | null; cell: string | null; depth: number } | null = null;

  const isBold = () => stack.some((f) => f.bold);

  const flush = () => {
    const t = cleanText(text);
    if (t) blocks.push({ kind: "text", text: t, bold: boldChars >= cleanText(text).replace(/\s/g, "").length * 0.8 });
    text = "";
    boldChars = 0;
  };

  const pushBreak = () => {
    flush();
    if (blocks.length && blocks[blocks.length - 1].kind !== "break") blocks.push({ kind: "break" });
  };

  const parser = new Parser(
    {
      onopentag(name, attrs) {
        const style = attrs.style ?? "";
        const hidden = SKIP_TAGS.has(name) || HIDDEN.test(style);
        const bold = name === "b" || name === "strong" || BOLD_STYLE.test(style);
        stack.push({ name, breakAfter: BREAK_AFTER.test(style), hidden, bold });
        if (hidden) {
          skipDepth++;
          return;
        }
        if (skipDepth) return;

        if (BREAK_BEFORE.test(style) && !table) pushBreak();

        if (name === "table") {
          if (table) {
            table.depth++; // nested table: flatten into the current cell
            return;
          }
          flush();
          table = { rows: [], row: null, cell: null, depth: 0 };
        } else if (table && table.depth === 0) {
          if (name === "tr") table.row = [];
          else if (name === "td" || name === "th") table.cell = "";
          else if (name === "br" || BLOCK_TAGS.has(name)) {
            if (table.cell !== null) table.cell += " ";
          }
        } else if (!table) {
          if (name === "br") text += " ";
          else if (name === "hr" && BREAK_AFTER.test(style)) pushBreak();
          else if (BLOCK_TAGS.has(name)) flush();
        }
      },

      ontext(data) {
        if (skipDepth) return;
        if (table) {
          if (table.cell !== null) table.cell += data;
          return;
        }
        text += data;
        if (isBold()) boldChars += data.replace(/\s/g, "").length;
      },

      onclosetag(name) {
        const frame = stack.pop();
        if (!frame) return;
        if (frame.hidden) {
          skipDepth--;
          return;
        }
        if (skipDepth) return;

        if (table) {
          if (name === "table") {
            if (table.depth > 0) {
              table.depth--;
              return;
            }
            const rows = table.rows.filter((r) => r.length);
            if (rows.length) blocks.push({ kind: "table", rows });
            table = null;
          } else if (table.depth === 0) {
            if ((name === "td" || name === "th") && table.row && table.cell !== null) {
              table.row.push(table.cell);
              table.cell = null;
            } else if (name === "tr" && table.row) {
              table.rows.push(cleanRow(table.row));
              table.row = null;
            }
          }
        } else if (BLOCK_TAGS.has(name)) {
          flush();
        }

        if (frame.breakAfter && name !== "hr") pushBreak();
      },
    },
    { decodeEntities: true, lowerCaseTags: true, lowerCaseAttributeNames: true },
  );

  parser.write(html);
  parser.end();
  flush();
  return blocks;
}
