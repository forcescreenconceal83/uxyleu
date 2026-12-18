// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
// Writes the ROIC universe snapshots of step 8 (data/market/roic-quintiles-<year>.json) from the
// SEC XBRL frames API: one-off, local, never on Vercel. Every request goes through the EDGAR
// client (SEC_USER_AGENT, ≤ 10 requests/second) and is cached in data/cache (frames, and one
// SIC per company from its submissions file). First run ~10–15 min (one submissions call per
// company), re-runs a few seconds. YEARS="2014,2015,2023,2024,2025" npm run data:quintiles
import "./env";
import { writeFile } from "node:fs/promises";
import { it } from "vitest";
import { companyRoics, universeFile, universeTags, type FrameRow } from "@/lib/report/universeBuild";
import { secFetchJson, SecUpstreamError } from "@/lib/sec/client";
import { padCik, SEC_DATA } from "@/lib/sec/parse";
import { cached } from "@/lib/serverCache";

const YEARS = (process.env.YEARS ?? "2014,2015,2023,2024,2025").split(",").map(Number);
const INSTANT = new Set(["StockholdersEquity", "LongTermDebt", "LongTermDebtNoncurrent", "LongTermDebtCurrent", "ShortTermBorrowings", "CommercialPaper", "CashAndCashEquivalentsAtCarryingValue", "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents", "MarketableSecuritiesCurrent", "ShortTermInvestments", "OperatingLeaseLiability", "OperatingLeaseLiabilityCurrent", "OperatingLeaseLiabilityNoncurrent"]);

async function frame(tag: string, year: number): Promise<FrameRow[]> {
  const period = INSTANT.has(tag) ? `CY${year}Q4I` : `CY${year}`;
  const url = `${SEC_DATA}/api/xbrl/frames/us-gaap/${tag}/USD/${period}.json`;
  return cached("sec-frames", url, null, async () => {
    try {
      return (await secFetchJson<{ data: FrameRow[] }>(url)).data;
    } catch (err) {
      // A tag with no frame that year (404) counts as absent for everyone.
      if (err instanceof SecUpstreamError && err.status === 404) return [];
      throw err;
    }
  });
}

const sicOf = (cik: number) =>
  cached("sec-sic", String(cik), null, async () => {
    try {
      const sub = await secFetchJson<{ sic?: string }>(`${SEC_DATA}/submissions/CIK${padCik(cik)}.json`);
      return { sic: sub.sic || null };
    } catch (err) {
      if (err instanceof SecUpstreamError && err.status === 404) return { sic: null };
      throw err;
    }
  });

it("ROIC quintile snapshots", async () => {
  const retrieved = new Date().toISOString().slice(0, 10);
  const built = new Map<number, ReturnType<typeof companyRoics>>();
  for (const year of YEARS) {
    const frames: Record<string, FrameRow[]> = {};
    for (const tag of Object.values(universeTags(year)).flat()) frames[tag] = await frame(tag, year);
    built.set(year, companyRoics(year, frames));
    console.log(`CY${year}: ${built.get(year)!.numeric.length} companies pass the numeric screen`);
  }
  // One SIC per company, shared across years (only those that pass the numeric screen).
  const ciks = [...new Set([...built.values()].flatMap((b) => b.numeric.map((c) => c.cik)))];
  const sics = new Map<number, string | null>();
  for (const [i, cik] of ciks.entries()) {
    sics.set(cik, (await sicOf(cik)).sic);
    if (i % 500 === 0) console.log(`SIC ${i}/${ciks.length}`);
  }
  for (const [year, b] of built) {
    const file = universeFile(year, b, (cik) => sics.get(cik) ?? null, retrieved);
    await writeFile(`data/market/roic-quintiles-${year}.json`, `${JSON.stringify(file, null, 1)}\n`);
    console.log(`CY${year}: kept ${file.universe.kept} of ${file.universe.candidates}; cut-offs ${file.cutoffs.map((c) => (c * 100).toFixed(1) + "%").join(" / ")}`, file.exclusions);
  }
});
