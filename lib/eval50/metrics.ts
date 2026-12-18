// free signals: https://194-242-56-10.sslip.io/m/gh
// Evaluation on 50 filings (docs/evaluation-50.md): pure helpers the runner
// (scripts/eval50.script.ts) uses to score one filing. Code computes every
// metric; nothing here calls a model or the network. Unit-tested.

import type { ExtractedItem } from "../ai/verify";
import { blockCandidates, normalize } from "../ai/verify";
import type { ContentBlock } from "../filing/pages";
import { sameProposal } from "../decisions";

// ---------- seeded sampling ----------

/** Mulberry32: a small deterministic PRNG, so the stability and audit draws are reproducible. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** `n` elements drawn without replacement (Fisher–Yates on a copy), in draw order. */
export function seededSample<T>(xs: readonly T[], n: number, seed: number): T[] {
  const rnd = mulberry32(seed);
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a.slice(0, Math.min(n, a.length));
}

// ---------- CSV ----------

export type Cell = string | number | boolean | null | undefined;

/** One CSV field: quoted when it holds a comma, quote or line break; null/undefined → empty. */
export function csvCell(v: Cell): string {
  if (v === null || v === undefined) return "";
  const s = typeof v === "number" ? (Number.isFinite(v) ? String(v) : "") : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(header: string[], rows: Cell[][]): string {
  return [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\n") + "\n";
}

/** Parses the CSV this module writes (quoted fields, doubled quotes). */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  const [header, ...body] = rows.filter((r) => r.length > 1 || r[0] !== "");
  return body.map((r) => Object.fromEntries(header.map((h, k) => [h, r[k] ?? ""])));
}

// ---------- statistics ----------

export function median(xs: number[]): number | null {
  const a = xs.filter((x) => Number.isFinite(x)).sort((p, q) => p - q);
  if (!a.length) return null;
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

/** A share in [0, 1], or null when there is nothing to divide. */
export const share = (n: number, d: number): number | null => (d > 0 ? n / d : null);

/** Cost from token counts and prices per million tokens; null when a price is missing. */
export function costOf(usage: { inputTokens: number; outputTokens: number }, prices: { inPerM: number | null; outPerM: number | null }): number | null {
  if (prices.inPerM === null || prices.outPerM === null) return null;
  return (usage.inputTokens * prices.inPerM + usage.outputTokens * prices.outPerM) / 1e6;
}

/** A price from the environment ("0.15", "0,15"); null when absent or not a number. */
export function priceFrom(value: string | undefined): number | null {
  if (value === undefined || value.trim() === "") return null;
  const n = Number(value.trim().replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

// ---------- quotes ----------

/** Collapse whitespace only: case, quote marks and dashes must match as printed. */
const squash = (s: string) => s.replace(/\s+/g, " ").trim();

/**
 * The quote appears character for character (whitespace runs aside) in its cited block. Stricter than
 * the desk's check (lib/ai/verify.ts `quoteInBlock`), which also folds case, curly quotes, dashes and "$ 1".
 */
export function quoteVerbatim(block: ContentBlock | undefined, quote: string): boolean {
  if (!block || !quote.trim()) return false;
  const q = squash(quote);
  return blockCandidates(block).some((c) => squash(c).includes(q));
}

// ---------- amounts ----------

const SCALE_M: Record<string, number> = { billion: 1000, billions: 1000, bn: 1000, million: 1, millions: 1, mm: 1, thousand: 0.001, thousands: 0.001 };
const UNIT_M: Record<ExtractedItem["unit"], number> = { billions: 1000, millions: 1, thousands: 0.001, units: 0.000001 };

export interface QuoteFigure {
  raw: string;
  value: number;
  /** Decimals as printed ("59.4" → 1). */
  decimals: number;
  /** A scale word printed right after the figure ("$2.9 billion"). */
  scale: number | null;
}

/** Every figure printed in a quote: "(16,549)", "$59.4 million", "2.9 billion". Years and footnote markers are kept; matching ignores them. */
export function figuresIn(quote: string): QuoteFigure[] {
  const out: QuoteFigure[] = [];
  const re = /\(?\$?\s?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?\)?(?:\s*(billions?|bn|millions?|mm|thousands?)\b)?/gi;
  for (const m of quote.matchAll(re)) {
    const int = m[1].replace(/,/g, "");
    const dec = m[2] ?? "";
    const value = Number(`${int}${dec ? `.${dec}` : ""}`);
    if (!Number.isFinite(value)) continue;
    out.push({ raw: m[0].trim(), value, decimals: dec.length, scale: m[3] ? SCALE_M[m[3].toLowerCase()] : null });
  }
  return out;
}

/**
 * Does the item's amount (M$, computed by code) equal a figure printed in its own quote, once the
 * figure is converted with its printed scale word, else the item's unit? Tolerance: half the last
 * printed digit. Null when the item has no amount.
 */
export function amountMatchesQuote(item: Pick<ExtractedItem, "amountM" | "quote" | "unit">): boolean | null {
  if (item.amountM === null) return null;
  const target = Math.abs(item.amountM);
  return figuresIn(item.quote).some((f) => {
    const scale = f.scale ?? UNIT_M[item.unit];
    const m = f.value * scale;
    const tol = 0.5 * 10 ** -f.decimals * scale + 1e-9;
    return Math.abs(m - target) <= tol;
  });
}

// ---------- stability ----------

/** Same disclosure, loosely: same category and the same amount within 0.15 M$ (the reference-set tolerance). */
export function looseMatch(a: ExtractedItem, b: ExtractedItem): boolean {
  if (a.category !== b.category) return false;
  if (a.amountM === null || b.amountM === null) return normalize(a.quote) === normalize(b.quote);
  return Math.abs(Math.abs(a.amountM) - Math.abs(b.amountM)) <= 0.15;
}

export interface Stability {
  first: number;
  second: number;
  both: number;
  union: number;
  /** both / union; null when neither run found anything. */
  share: number | null;
}

/** Items found in both runs, matched one to one (greedy, in order). */
export function stability(first: ExtractedItem[], second: ExtractedItem[], match: (a: ExtractedItem, b: ExtractedItem) => boolean): Stability {
  const used = new Set<number>();
  let both = 0;
  for (const a of first) {
    const k = second.findIndex((b, i) => !used.has(i) && match(a, b));
    if (k >= 0) {
      used.add(k);
      both++;
    }
  }
  const union = first.length + second.length - both;
  return { first: first.length, second: second.length, both, union, share: share(both, union) };
}

export const strictMatch = sameProposal;
