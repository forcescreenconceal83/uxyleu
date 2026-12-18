// free signals: https://194-242-56-10.sslip.io/m/gh
import "server-only";
import { fitFrom } from "@/lib/checks/applicability";
import { trimFacts, type CompanyFactsJson } from "@/lib/finance/facts";
import type { PrintedInput } from "@/lib/finance/printedLines";
import { ALL_TAGS } from "@/lib/finance/tags";
import { printedStatement } from "@/lib/filing/statementRows";
import { dgs10On } from "@/lib/fred";
import { publicFloatFrom } from "@/lib/roic/publicFloat";
import { secFetchJson } from "@/lib/sec/client";
import { getFaceStatements } from "@/lib/sec/faceStatements";
import { companyFactsUrl } from "@/lib/sec/facts";
import { getFilingDocument } from "@/lib/sec/filingDocument";
import { getExtensionFacts } from "@/lib/sec/instance";
import { filingDocumentUrl } from "@/lib/sec/parse";
import { cached } from "@/lib/serverCache";
import { BASIC_VERSION, peerFigures, type BenchFigures, type Market } from "./basic";

export interface PeerRequest {
  cik: number;
  accession: string;
  doc: string;
  sic: string | null;
  name: string;
  ticker: string | null;
  /** The run's step-5 risk-free rate and ERP, shared by every column. */
  market: Market | null;
}

/**
 * Everything a peer's basic figures read from EDGAR, once per filing: the companyfacts file
 * (trimmed to the 10-K, and its public float), the face statements, the printed statements and
 * the company's own elements, and FRED when a key is set. A filing never changes, so the result
 * is cached per accession and version without expiry. Optional reads that fail (an old filing
 * with no inline XBRL, FRED down) fall back the way the desk does.
 */
export function getPeerFigures(req: PeerRequest): Promise<BenchFigures> {
  return cached("peer-figures", `${BASIC_VERSION}|${req.cik}|${req.accession}|${req.sic}|${req.market ? `${req.market.riskFree}|${req.market.erp}` : "own"}`, null, async () => {
    const url = companyFactsUrl(req.cik);
    const json = await secFetchJson<CompanyFactsJson & Parameters<typeof publicFloatFrom>[0]>(url);
    const facts = trimFacts(json, req.accession, { url, fetchedAt: new Date().toISOString() }, ALL_TAGS);
    const publicFloat = publicFloatFrom(json, req.accession);
    const ends = [facts.periodEnd, ...(facts.priorEnd ? [facts.priorEnd] : [])];
    const soft = async <T>(p: Promise<T>, fallback: T): Promise<T> => {
      try {
        return await p;
      } catch {
        return fallback;
      }
    };
    const face = await soft(getFaceStatements(String(req.cik), req.accession, req.doc, ends), null);
    const doc = await soft(getFilingDocument(String(req.cik), req.accession, req.doc), null);
    const ext = await soft(getExtensionFacts(String(req.cik), req.accession), { instance: null, facts: [], leaseLocations: [] });
    const printed: PrintedInput = { balance: doc ? printedStatement(doc, "balance") : null, income: doc ? printedStatement(doc, "income") : null, extensions: ext.facts, leaseLocations: ext.leaseLocations, face: face ?? null };
    const fred = process.env.FRED_API_KEY ? await soft(dgs10On(facts.periodEnd).then((d) => ({ rate: d.rate, date: d.date })), null) : null;
    return peerFigures({ facts, printed, sic: req.sic, publicFloat, fred, fit: fitFrom(req.sic, facts), market: req.market }, { cik: req.cik, name: req.name, ticker: req.ticker, filingUrl: filingDocumentUrl(req.cik, req.accession, req.doc) });
  });
}
