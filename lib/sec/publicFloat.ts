// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
import "server-only";
import { publicFloatFrom, type PublicFloat } from "@/lib/roic/publicFloat";
import { DAY_MS, cached } from "@/lib/serverCache";
import { secFetchJson } from "./client";
import { companyFactsUrl } from "./facts";

/** dei:EntityPublicFloat of the run's 10-K (step 5's equity weight), from EDGAR's companyfacts. Cached a day per filing. */
export function getPublicFloat(cik: number, accession: string): Promise<PublicFloat | null> {
  const url = companyFactsUrl(cik);
  return cached("sec-public-float", `${url}#${accession}`, DAY_MS, async () => publicFloatFrom(await secFetchJson<Parameters<typeof publicFloatFrom>[0]>(url), accession));
}
