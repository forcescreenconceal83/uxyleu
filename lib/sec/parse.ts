// Pure helpers for SEC EDGAR payloads. No network, no Next.js imports (unit-tested).

export const SEC_ARCHIVES = "https://www.sec.gov/Archives/edgar/data";
export const SEC_DATA = "https://data.sec.gov";

export const TEN_K_FORMS = new Set(["10-K", "10-K/A"]);

export function padCik(cik: number | string): string {
  const digits = String(cik).replace(/\D/g, "");
  if (!digits || digits.length > 10) throw new Error(`Invalid CIK: ${cik}`);
  return digits.padStart(10, "0");
}

export function submissionsUrl(cik: number | string): string {
  return `${SEC_DATA}/submissions/CIK${padCik(cik)}.json`;
}

export function filingDocumentUrl(
  cik: number | string,
  accessionNumber: string,
  primaryDocument: string,
): string {
  return `${SEC_ARCHIVES}/${Number(cik)}/${accessionNumber.replace(/-/g, "")}/${primaryDocument}`;
}

/** Entry of https://www.sec.gov/files/company_tickers.json */
export interface TickerEntry {
  cik_str: number;
  ticker: string;
  title: string;
}

export function findTicker(
  table: Record<string, TickerEntry>,
  ticker: string,
): TickerEntry | null {
  const wanted = ticker.trim().toUpperCase();
  for (const entry of Object.values(table)) {
    if (entry.ticker.toUpperCase() === wanted) return entry;
  }
  return null;
}

/** Columnar filing block, as in `filings.recent` or an older `CIK…-submissions-NNN.json` page. */
export interface FilingColumns {
  accessionNumber: string[];
  filingDate: string[];
  reportDate: string[];
  form: string[];
  primaryDocument: string[];
}

export interface TenKFiling {
  form: string;
  accessionNumber: string;
  filingDate: string;
  reportDate: string;
  primaryDocument: string;
  isAmendment: boolean;
  url: string;
}

export function extractTenKs(cik: number | string, cols: FilingColumns): TenKFiling[] {
  const out: TenKFiling[] = [];
  for (let i = 0; i < cols.accessionNumber.length; i++) {
    const form = cols.form[i];
    if (!TEN_K_FORMS.has(form)) continue;
    out.push({
      form,
      accessionNumber: cols.accessionNumber[i],
      filingDate: cols.filingDate[i],
      reportDate: cols.reportDate[i],
      primaryDocument: cols.primaryDocument[i],
      isAmendment: form.endsWith("/A"),
      url: filingDocumentUrl(cik, cols.accessionNumber[i], cols.primaryDocument[i]),
    });
  }
  return out;
}

/** Deduplicate by accession number and sort newest filing first. */
export function sortFilings(filings: TenKFiling[]): TenKFiling[] {
  const unique = new Map(filings.map((f) => [f.accessionNumber, f]));
  return [...unique.values()].sort((a, b) => b.filingDate.localeCompare(a.filingDate));
}

/**
 * Fiscal-year label for a 10-K: the calendar year in which the period ends
 * (NVIDIA 2015-01-25 -> 2015, Symantec 2015-04-03 -> 2015). Null if unknown.
 */
export function fiscalYearOf(reportDate: string): number | null {
  const m = /^(\d{4})-\d{2}-\d{2}$/.exec(reportDate.trim());
  return m ? Number(m[1]) : null;
}
