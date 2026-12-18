// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
import "server-only";
import { extensionFacts, leaseLocations } from "@/lib/filing/instance";
import type { ExtensionFact, LeaseLocation } from "@/lib/finance/printedLines";
import { cached } from "@/lib/serverCache";
import { secFetchJson, secFetchText } from "./client";
import { SEC_ARCHIVES } from "./parse";

interface FilingIndex {
  directory: { item: { name: string }[] };
}

/**
 * The company's own XBRL elements in one 10-K (step 4's printed lines name
 * them): the instance listed in the filing index ("*_htm.xml", or the only
 * other .xml that is not a linkbase). Empty when the filing has none (filed
 * before inline XBRL, or no instance found). Filings never change: cached
 * without expiry.
 */
export function getExtensionFacts(cik: string, accession: string): Promise<{ instance: string | null; facts: ExtensionFact[]; leaseLocations: LeaseLocation[] }> {
  const base = `${SEC_ARCHIVES}/${Number(cik)}/${accession.replace(/-/g, "")}`;
  // v2: with the lease locations (an entry cached before them is read again).
  return cached("sec-instance", `${base}|v2`, null, async () => {
    const index = await secFetchJson<FilingIndex>(`${base}/index.json`);
    const names = index.directory.item.map((i) => i.name);
    const name = names.find((n) => /_htm\.xml$/i.test(n)) ?? names.find((n) => /\.xml$/i.test(n) && !/(_cal|_def|_lab|_pre|FilingSummary|MetaLinks)/i.test(n)) ?? null;
    if (!name) return { instance: null, facts: [], leaseLocations: [] };
    const url = `${base}/${name}`;
    const xml = await secFetchText(url);
    return { instance: url, facts: extensionFacts(xml), leaseLocations: leaseLocations(xml) };
  });
}
