// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
import "server-only";
import type { CompanyFactsJson } from "@/lib/finance/facts";
import { epsFrom, type RunEps } from "@/lib/report/eps";
import { DAY_MS, cached } from "@/lib/serverCache";
import { secFetchJson } from "./client";
import { companyFactsUrl } from "./facts";

/** Diluted EPS of the run's two years (step 8's quality-of-earnings criterion), from EDGAR's companyfacts. Cached a day per filing. */
export function getRunEps(cik: number, accession: string, periodEnd: string, priorEnd: string | null): Promise<RunEps> {
  const url = companyFactsUrl(cik);
  return cached("sec-eps", `${url}#${accession}#${periodEnd}#${priorEnd ?? ""}`, DAY_MS, async () => epsFrom(await secFetchJson<CompanyFactsJson>(url), accession, periodEnd, priorEnd));
}
