// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
import "server-only";
import { trimFacts, type CompanyFactsJson, type FactSet } from "@/lib/finance/facts";
import { NONOPERATING_TAGS, type NonoperatingFact } from "@/lib/classify/belowOperatingIncome";
import { ALL_TAGS } from "@/lib/finance/tags";
import { DAY_MS, cached } from "@/lib/serverCache";
import { secFetchJson } from "./client";
import { padCik, SEC_DATA } from "./parse";

export const companyFactsUrl = (cik: number | string) => `${SEC_DATA}/api/xbrl/companyfacts/CIK${padCik(cik)}.json`;

/**
 * The run's XBRL facts (step 4): EDGAR's companyfacts file (~4 MB) trimmed on
 * the server to the tags step 4 reads, the run's two years and the prior
 * year's 10-K. Cached a day per filing.
 */
export function getRunFacts(cik: number, accession: string): Promise<FactSet> {
  const url = companyFactsUrl(cik);
  return cached("sec-facts", `${url}#${accession}`, DAY_MS, async () => {
    const json = await secFetchJson<CompanyFactsJson>(url);
    return trimFacts(json, accession, { url, fetchedAt: new Date().toISOString() }, ALL_TAGS);
  });
}

/**
 * This year's values of the 10-K's non-operating elements (gains and losses on investments, other
 * non-operating income): step 3's below-operating-income rule matches an item's amount against them
 * (lib/classify/belowOperatingIncome.ts). Kept apart from step 4's facts so its tag set is unchanged.
 */
export function getNonoperatingFacts(cik: number | string, accession: string): Promise<NonoperatingFact[]> {
  const url = companyFactsUrl(cik);
  return cached("sec-facts-nonop", `${url}#${accession}`, DAY_MS, async () => {
    const set = trimFacts(await secFetchJson<CompanyFactsJson>(url), accession, { url, fetchedAt: new Date().toISOString() }, new Set(NONOPERATING_TAGS));
    return set.facts.filter((f) => f.accn === accession && f.end === set.periodEnd && f.start && f.unit === "USD").map((f) => ({ tag: f.tag, valueM: f.val / 1e6 }));
  });
}
