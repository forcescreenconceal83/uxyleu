// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
// Which lease accounting regime a 10-K reports under, and what that means for
// operating leases (CLAUDE.md §5, docs/decisions.md):
// - Before ASC 842, operating leases are off the balance sheet: future minimum
//   lease payments are candidates for capitalisation (NVIDIA FY2015 method).
// - Under ASC 842, operating lease right-of-use assets and lease liabilities
//   are already on the balance sheet: capitalising the payments again would
//   double count invested capital.
// ASC 842 applies to public business entities for fiscal years beginning
// after 15 December 2018. Early adoption was allowed (Microsoft adopted it for
// the year beginning 1 July 2018), so the date is confirmed against the
// filing: an operating-lease asset or liability line in the balance sheet.
// Pure, unit-tested.

import type { FilingDocument } from "./document";

/** First fiscal-year start date under ASC 842 for public business entities. */
export const ASC842_FIRST_START = "2018-12-16";

export type LeaseRegime = "asc840" | "asc842";

export interface LeaseRegimeResult {
  regime: LeaseRegime;
  /** How it was established. */
  basis: "confirmed" | "early_adoption" | "date_only";
  fiscalYearStart: string | null;
  /** The balance-sheet line that shows leases on the balance sheet, if any. */
  evidence: string | null;
  /** One line for the desk. */
  summary: string;
  /** What it means for an operating-lease item. */
  itemTag: string;
}

// "Operating lease right-of-use assets", "Operating lease ROU assets",
// "Operating lease assets" (Alphabet), "Operating lease liabilities", "Right-of-use assets".
const LEASE_LINE = /\b(?:operating lease (?:right[- ]of[- ]use |ROU )?(?:assets?|liabilit(?:y|ies))|right[- ]of[- ]use (?:lease )?assets?|ROU assets?)\b/i;

/** Period end "2015-01-25" → fiscal-year start "2014-01-26" (one year back, plus a day). */
export function fiscalYearStart(periodEnd: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(periodEnd.trim());
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]) - 1, Number(m[2]) - 1, Number(m[3]) + 1));
  return d.toISOString().slice(0, 10);
}

export function regimeByDate(periodEnd: string): LeaseRegime | null {
  const start = fiscalYearStart(periodEnd);
  if (!start) return null;
  return start >= ASC842_FIRST_START ? "asc842" : "asc840";
}

/** First operating-lease asset/liability line in the detected balance sheet. */
export function balanceSheetLeaseLine(doc: Pick<FilingDocument, "blocks" | "sections">): string | null {
  const bs = doc.sections.find((s) => s.id === "stmt-balance-sheet");
  if (!bs) return null;
  for (let i = bs.start; i < bs.end; i++) {
    const b = doc.blocks[i];
    const lines = b.kind === "text" ? [b.text] : b.rows.map((r) => r.join(" | "));
    const hit = lines.find((l) => LEASE_LINE.test(l));
    if (hit) return hit.length > 120 ? `${hit.slice(0, 117)}…` : hit;
  }
  return null;
}

// Notes evidence for filers that fold lease assets into "Other non-current
// assets" on the face of the balance sheet (Apple): a lease asset/liability
// row in a Note table. Pre-ASC 842 filings only mention the standard in text.
const NOTE_LEASE_ROW = /\b(?:right[- ]of[- ]use|ROU) assets?\b|\boperating lease liabilit(?:y|ies)\b/;

/** First lease asset/liability row in a Note table, with its Note. */
export function noteLeaseRow(doc: Pick<FilingDocument, "blocks" | "sections">): { note: string; row: string } | null {
  for (const s of doc.sections.filter((x) => x.kind === "note")) {
    for (let i = s.start; i < s.end; i++) {
      const b = doc.blocks[i];
      if (b.kind !== "table") continue;
      const row = b.rows.find((r) => NOTE_LEASE_ROW.test(r.join(" ")) && r.some((c) => /\d/.test(c)));
      if (row) {
        const text = row.join(" | ");
        return { note: `Note ${s.number}`, row: text.length > 120 ? `${text.slice(0, 117)}…` : text };
      }
    }
  }
  return null;
}

const ON_BS = "Already on balance sheet (ASC 842) — no capitalisation, avoid double counting";
const OFF_BS = "Off-balance-sheet (pre-ASC 842) — candidate for capitalisation";

export function detectLeaseRegime(doc: Pick<FilingDocument, "blocks" | "sections">, periodEnd: string): LeaseRegimeResult {
  const start = fiscalYearStart(periodEnd);
  const byDate = regimeByDate(periodEnd);
  const line = balanceSheetLeaseLine(doc);
  const noteRow = line ? null : noteLeaseRow(doc);
  const evidence = line ?? (noteRow ? `${noteRow.note}: ${noteRow.row}` : null);

  if (evidence) {
    const early = byDate === "asc840";
    const where = line ? "balance-sheet line" : "Note table row";
    return {
      regime: "asc842",
      basis: early ? "early_adoption" : "confirmed",
      fiscalYearStart: start,
      evidence,
      summary: early
        ? `ASC 842 adopted early (year from ${start}); ${where} "${evidence}"`
        : `ASC 842 (year from ${start}); confirmed by ${where} "${evidence}"`,
      itemTag: ON_BS,
    };
  }
  if (byDate === "asc842") {
    return {
      regime: "asc842",
      basis: "date_only",
      fiscalYearStart: start,
      evidence: null,
      summary: `ASC 842 by date (year from ${start}); no lease line found on the balance sheet — check`,
      itemTag: ON_BS,
    };
  }
  return {
    regime: "asc840",
    basis: byDate ? "confirmed" : "date_only",
    fiscalYearStart: start,
    evidence: null,
    summary: byDate
      ? `Pre-ASC 842 (year from ${start}); no lease assets on the balance sheet`
      : "Pre-ASC 842 assumed: period end unknown and no lease assets on the balance sheet",
    itemTag: OFF_BS,
  };
}
