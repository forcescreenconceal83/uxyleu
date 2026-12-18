// Unit conversions for figures as printed in SEC filings (CLAUDE.md rule 4):
// tables are often in thousands and parentheses mean negative.

/** "(16,549)" → -16549; "241,311" → 241311; "—" → null. */
export function parsePrinted(raw: string): number | null {
  const s = raw.trim();
  if (!s || s === "—" || s === "-") return null;
  const negative = /^\(.*\)$/.test(s);
  const n = Number(s.replace(/[(),$\s]/g, ""));
  if (!Number.isFinite(n)) throw new Error(`Not a printed number: ${raw}`);
  return negative ? -n : n;
}

/** Thousands of dollars → millions of dollars, keeping the sign. */
export function thousandsToMillions(raw: string): number | null {
  const n = parsePrinted(raw);
  return n === null ? null : n / 1000;
}

/** "16,549 thousand $ → 16.5 M$" (magnitude; the sign is shown by the printed parentheses). */
export function formatConversion(raw: string, decimals = 1): string {
  const n = parsePrinted(raw);
  if (n === null) throw new Error(`Nothing to convert: ${raw}`);
  const abs = Math.abs(n);
  return `${abs.toLocaleString("en-US")} thousand $ → ${(abs / 1000).toFixed(decimals)} M$`;
}
