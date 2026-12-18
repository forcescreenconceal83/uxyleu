// free signals: https://194-242-56-10.sslip.io/m/gh
import "server-only";
import { DAY_MS, cached } from "@/lib/serverCache";
import { secFetchJson } from "./client";
import {
  extractTenKs,
  findTicker,
  sortFilings,
  submissionsUrl,
  SEC_DATA,
  type FilingColumns,
  type TenKFiling,
  type TickerEntry,
} from "./parse";
import { signalForms } from "./noTenK";
import { ENTITY_SUGGEST_URL, relatedCandidates, suggestionQueries, type EntityHit, type RelatedEntity } from "./related";

const TICKERS_URL = "https://www.sec.gov/files/company_tickers.json";

export interface CompanyMatch {
  cik: number;
  ticker: string;
  name: string;
}

export async function lookupTicker(ticker: string): Promise<CompanyMatch | null> {
  const table = await cached("sec-tickers", TICKERS_URL, DAY_MS, () => secFetchJson<Record<string, TickerEntry>>(TICKERS_URL));
  const entry = findTicker(table, ticker);
  return entry ? { cik: entry.cik_str, ticker: entry.ticker, name: entry.title } : null;
}

import type { FormerName } from "./names";

export { nameAt, type FormerName } from "./names";

interface Submissions {
  name: string;
  formerNames?: FormerName[];
  /** MMDD, e.g. "0131". */
  fiscalYearEnd?: string;
  sic?: string;
  sicDescription?: string;
  filings: {
    recent: FilingColumns;
    files: { name: string; filingFrom: string; filingTo: string }[];
  };
}

export interface CompanyFilings {
  /** The registrant's current name (e.g. "Gen Digital Inc." for the former Symantec). */
  name: string;
  formerNames: FormerName[];
  fiscalYearEnd: string | null;
  /** Standard Industrial Classification code and its description (step 1 screens SPACs and financial companies). */
  sic: string | null;
  sicDescription: string | null;
  filings: TenKFiling[];
  /** 20-F / 40-F / S-1 / 424B4 / F-1 forms filed (explains a missing 10-K in step 1). */
  otherForms: string[];
  submissionsUrl: string;
  fetchedAt: string;
}

/**
 * All 10-K / 10-K/A filings for a CIK. `filings.recent` only holds the latest
 * ~1,000 filings, so older pages listed in `filings.files` are fetched too
 * (e.g. NVIDIA's FY2015 10-K is not in `recent`).
 */
export function list10KFilings(cik: number): Promise<CompanyFilings> {
  // "#names": entries cached before former names were kept are not reused.
  return cached("sec-submissions", `${submissionsUrl(cik)}#names-sic-forms`, DAY_MS, () => fetch10KFilings(cik));
}

async function fetch10KFilings(cik: number): Promise<CompanyFilings> {
  const url = submissionsUrl(cik);
  const sub = await secFetchJson<Submissions>(url);
  const filings = extractTenKs(cik, sub.filings.recent);
  const otherForms = new Set(signalForms(sub.filings.recent));
  for (const file of sub.filings.files ?? []) {
    const page = await secFetchJson<FilingColumns>(`${SEC_DATA}/submissions/${file.name}`);
    filings.push(...extractTenKs(cik, page));
    for (const f of signalForms(page)) otherForms.add(f);
  }
  return {
    name: sub.name,
    formerNames: sub.formerNames ?? [],
    fiscalYearEnd: sub.fiscalYearEnd || null,
    sic: sub.sic || null,
    sicDescription: sub.sicDescription || null,
    filings: sortFilings(filings),
    otherForms: [...otherForms],
    submissionsUrl: url,
    fetchedAt: new Date().toISOString(),
  };
}

/**
 * The ticker's registrant has no 10-K: a related entity of the same name
 * family that does file them (XOM → EXXON MOBIL CORP). Candidates come from
 * EDGAR's entity suggestions; the first one with 10-K filings wins.
 */
export function findRelatedFiler(match: CompanyMatch): Promise<(RelatedEntity & { filings: CompanyFilings }) | null> {
  return cached("sec-related", `${match.cik}|${match.name}`, DAY_MS, async () => {
    const hits: EntityHit[] = [];
    for (const q of suggestionQueries(match.name)) {
      const res = await secFetchJson<{ hits: { hits: EntityHit[] } }>(`${ENTITY_SUGGEST_URL}?keysTyped=${encodeURIComponent(q)}`);
      hits.push(...res.hits.hits);
    }
    for (const candidate of relatedCandidates(match.name, match.cik, hits).slice(0, 3)) {
      const filings = await list10KFilings(candidate.cik);
      if (filings.filings.length) return { ...candidate, filings };
    }
    return null;
  });
}
