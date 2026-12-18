// free signals: https://194-242-56-10.sslip.io/m/gh
// How amounts read on the desk: thousands separators, one decimal, and an
// explicit sign + nature ("−951.0 M$ · loss", "+83.0 M$ · gain", B$ from 1,000 M$:
// "25.5 B$ · commitment"). Presentation only: items store the magnitude
// in M$ (amountM) and the figure as printed; nothing here changes them.

import type { ExtractedItem } from "./ai/verify";

const MINUS = "−";

/** Amounts from 1,000 M$ up read as billions. */
const BILLION_FROM_M = 1000;

/** 241.311 → "241.3 M$"; −0.4 → "−0.4 M$"; 10,246 → "10.2 B$"; −25,481 → "−25.5 B$". */
export function formatM(n: number, decimals = 1): string {
  const big = Math.abs(n) >= BILLION_FROM_M;
  const abs = (big ? Math.abs(n) / 1000 : Math.abs(n)).toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  return `${n < 0 ? MINUS : ""}${abs} ${big ? "B$" : "M$"}`;
}

export type Nature = "gain" | "loss" | "charge" | "recovery" | "commitment" | "unclear";

const CHARGE_CATEGORIES = new Set(["inventory_writedown", "acquisition_costs", "restructuring", "impairment", "litigation"]);
const GAIN = /\bgains?\b/i;
const LOSS = /\b(?:loss(?:es)?|impairments?|write-?(?:downs?|offs?))\b/i;

type NatureInput = Pick<ExtractedItem, "category" | "label" | "quote" | "sectionId" | "negative">;

/** A table presented as "gains (losses)" or "income (expense)": its printed sign is the nature. */
const SIGNED_TABLE = /\bgains?\s*\(\s*loss(?:es)?\s*\)|\bincome\s*\(\s*expense\s*\)/i;

/** The text just above a block (table caption, column headers), for SIGNED_TABLE. */
export function contextBefore(blocks: { kind: string; text?: string; rows?: string[][] }[], blockIndex: number | null, span = 4): string {
  if (blockIndex === null) return "";
  const parts: string[] = [];
  for (let i = Math.max(0, blockIndex - span); i <= blockIndex; i++) {
    const b = blocks[i];
    if (!b) continue;
    parts.push(b.kind === "text" ? (b.text ?? "") : (b.rows ?? []).slice(0, 2).flat().join(" "));
  }
  return parts.join(" ");
}

/**
 * Gain, loss, charge, recovery or commitment, inferred by code. In a
 * "gains (losses)" or "income (expense)" table the printed sign decides:
 * ( ) is a loss and a positive figure a gain, inverted in the cash flow
 * statement's reconciliation of net income. Otherwise the category and the
 * wording of the label (then the quote) decide.
 */
export function itemNature(item: NatureInput, context = ""): Nature {
  if (item.category === "operating_leases") return "commitment";
  if (item.category === "inventory_recovery") return "recovery";

  const inCashFlow = item.sectionId === "stmt-cash-flows";
  if (SIGNED_TABLE.test(context)) return item.negative === inCashFlow ? "gain" : "loss";

  const words = (text: string) => ({ gain: GAIN.test(text), loss: LOSS.test(text) });
  if (CHARGE_CATEGORIES.has(item.category)) {
    const w = words(item.label);
    if (w.gain && !w.loss) return "gain";
    return w.loss ? "loss" : "charge";
  }

  for (const text of [item.label, item.quote]) {
    const w = words(text);
    if (w.gain && !w.loss) return "gain";
    if (w.loss && !w.gain) return "loss";
    if (w.gain && w.loss) return item.negative === inCashFlow ? "gain" : "loss";
  }
  return "unclear";
}

const SIGN: Record<Nature, "+" | "-" | ""> = { gain: "+", recovery: "+", loss: "-", charge: "-", commitment: "", unclear: "" };

export interface SignedAmount {
  /** "−951.0 M$", "+83.0 M$", "25,481.0 M$", or "—" without an amount. */
  amount: string;
  nature: Nature;
  /** "loss", "gain", … ; for an unclear item, "gain/loss unclear". */
  natureLabel: string;
  /** amount + " · " + natureLabel, as shown in the Ledger. */
  text: string;
}

export function formatSigned(item: NatureInput & Pick<ExtractedItem, "amountM">, context = ""): SignedAmount {
  const nature = itemNature(item, context);
  const natureLabel = nature === "unclear" ? "gain/loss unclear" : nature;
  if (item.amountM === null) return { amount: "—", nature, natureLabel, text: `— · ${natureLabel}` };
  const sign = SIGN[nature];
  const magnitude = formatM(Math.abs(item.amountM));
  const amount = sign === "+" ? `+${magnitude}` : sign === "-" ? `${MINUS}${magnitude}` : magnitude;
  return { amount, nature, natureLabel, text: `${amount} · ${natureLabel}` };
}

/** "as printed: (951)" — the figure exactly as it appears in the filing. */
export const asPrinted = (item: Pick<ExtractedItem, "amountAsPrinted">) => `as printed: ${item.amountAsPrinted.trim()}`;
