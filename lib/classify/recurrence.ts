// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
// Recurrence signal for step 3 (docs/decisions.md, "Step 3: recurrence signal"). When the item's own
// quote reports it for several fiscal years ("… $X and $Y for fiscal years 2026 and 2025,
// respectively"), an AI answer of "non-recurring" is sent to the analyst: the item may be part of a
// normal yearly cycle. Sentences only: a table row shows several years by design. Balances at two
// dates ("as of … 2025 and … 2024") are not a signal. Pure, unit-tested.

const MONTH = "(?:January|February|March|April|May|June|July|August|September|October|November|December)";
/** One year of a list: "2025", "fiscal 2025", "fiscal year 2025", "January 25, 2026". */
const YEAR = `(?:fiscal(?: years?)? )?(?:${MONTH} \\d{1,2}, )?((?:19|20)\\d{2})`;
/** Two or more years in one list: "2026 and 2025", "2025, 2024, and 2023". */
const LIST = new RegExp(`${YEAR}(?:, ${YEAR})*,? and ${YEAR}`, "gi");
/** The list names balance dates, not years of activity. */
const BALANCE_DATES = /\b(?:as of|at)\s+$/i;

export interface RecurrenceEvidence {
  /** The years the quote reports the item for, as printed ("2026", "2025"). */
  years: string[];
  /** The words that list them. */
  text: string;
}

/** The years an item's quote reports it for, when two or more appear in one list (sentences only). */
export function severalYears(quote: string): RecurrenceEvidence | null {
  if (quote.includes(" | ")) return null;
  for (const m of quote.matchAll(LIST)) {
    if (BALANCE_DATES.test(quote.slice(Math.max(0, m.index! - 12), m.index))) continue;
    const years = [...new Set(m[0].match(/(?:19|20)\d{2}/g) ?? [])];
    if (years.length >= 2) return { years, text: m[0] };
  }
  return null;
}

export const RECURRENCE_REASON = "reported in several years: check whether it recurs";
