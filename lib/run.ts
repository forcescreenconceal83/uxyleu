// Client-safe helpers for opening an analysis run from /api/sec/company.

import type { FilingDocument } from "./filing/document";
import { PARSER_VERSION } from "./filing/version";
import { fiscalYearOf, type TenKFiling } from "./sec/parse";

/** Same rule as the route's zod schema. */
export const TICKER_RE = /^[A-Za-z.\-]{1,10}$/;

/** JSON body of GET /api/sec/company?ticker=… */
import { nameAt, type FormerName } from "./sec/names";

export interface CompanyLookup {
  ticker: string;
  cik: number;
  cikPadded: string;
  /** Current registrant name; `filerName()` gives the name used in a given filing. */
  name: string;
  formerNames?: FormerName[];
  /** MMDD from SEC submissions, e.g. "0131"; null if not reported. */
  fiscalYearEnd: string | null;
  /** SIC code and description from the SEC submissions (null on older cached answers). */
  sic?: string | null;
  sicDescription?: string | null;
  filings: TenKFiling[];
  /** 20-F / 40-F / S-1 / 424B4 / F-1 forms the registrant filed (absent on older cached answers). */
  otherForms?: string[];
  /** The ticker's own registrant, when it has no 10-K and these are a related filer's (XOM → EXXON MOBIL CORP). */
  relatedFrom?: { cik: number; cikPadded: string; name: string };
  source: { submissionsUrl: string; fetchedAt: string };
}

/** "SYMANTEC CORP" for its 2015 10-K, noting today's name when it differs. */
export function filerName(lookup: CompanyLookup, filing: TenKFiling): { name: string; now: string | null } {
  const name = nameAt(lookup, filing.filingDate || filing.reportDate);
  return { name, now: name === lookup.name ? null : lookup.name };
}

export function findFiling(lookup: CompanyLookup, accession: string): TenKFiling | null {
  return lookup.filings.find((f) => f.accessionNumber === accession) ?? null;
}

/** The original (non-amended) 10-K for a fiscal year, falling back to an amendment. */
export function pickFiscalYear(filings: TenKFiling[], fy: number): TenKFiling | null {
  const inYear = filings.filter((f) => fiscalYearOf(f.reportDate) === fy);
  return inYear.find((f) => !f.isAmendment) ?? inYear[0] ?? null;
}

export function fyLabel(filing: TenKFiling): string {
  const fy = fiscalYearOf(filing.reportDate);
  return fy === null ? "FY —" : `FY${fy}`;
}

export async function fetchCompany(ticker: string, signal?: AbortSignal): Promise<CompanyLookup> {
  const res = await fetch(`/api/sec/company?ticker=${encodeURIComponent(ticker)}`, { signal });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? `SEC lookup failed (${res.status})`);
  return body as CompanyLookup;
}

/** One row of GET /api/sec/search. */
export interface CompanySuggestion {
  cik: number;
  name: string;
  ticker: string;
  tickers: string[];
  exchange: string | null;
}

export async function searchCompanies(q: string, signal?: AbortSignal): Promise<CompanySuggestion[]> {
  const res = await fetch(`/api/sec/search?q=${encodeURIComponent(q)}`, { signal });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? `SEC search failed (${res.status})`);
  return body.results as CompanySuggestion[];
}

/** GET /api/sec/companies */
export interface BrowseData {
  /** [cik, name, tickers, exchange], A–Z by name. */
  companies: [number, string, string[], string | null][];
  groups: {
    title: string;
    companies: { ticker: string; label: string; cik: number | null; name: string | null; exchange: string | null; missing: boolean }[];
  }[];
}

export async function fetchBrowse(signal?: AbortSignal): Promise<BrowseData> {
  const res = await fetch("/api/sec/companies", { signal });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? `SEC company list failed (${res.status})`);
  return body as BrowseData;
}

/** GET /api/sec/filing: the filing text as pages + sections. */
export type FilingText = FilingDocument & { source: { url: string; fetchedAt: string } };

/** The parser version is in the URL: the browser caches the response for a day, and a new parser must not be served an old parse. */
export function filingTextUrl(cik: number | string, accession: string, doc: string): string {
  return `/api/sec/filing?${new URLSearchParams({ cik: String(cik), accession, doc, v: PARSER_VERSION })}`;
}

export async function fetchFilingText(cik: number | string, accession: string, doc: string, signal?: AbortSignal): Promise<FilingText> {
  const res = await fetch(filingTextUrl(cik, accession, doc), { signal });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? `Filing download failed (${res.status})`);
  return body as FilingText;
}
