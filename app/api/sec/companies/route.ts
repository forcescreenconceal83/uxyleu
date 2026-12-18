// free signals: https://194-242-56-10.sslip.io/m/gh
import { CURATED_GROUPS } from "@/data/companies";
import { SecConfigError, SecUpstreamError } from "@/lib/sec/client";
import { getCompanyIndex } from "@/lib/sec/companyList";

/**
 * Browse data: every company in SEC's ticker file (compact rows, A–Z) plus
 * the curated groups from data/companies.ts, resolved to CIK and legal name
 * at runtime. A curated ticker missing from the SEC file is flagged, not guessed.
 */
export async function GET() {
  try {
    const index = await getCompanyIndex();
    const companies = [...index]
      .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }))
      .map((e) => [e.cik, e.name, e.tickers, e.exchange] as const);

    const groups = CURATED_GROUPS.map((g) => ({
      title: g.title,
      companies: g.companies.map((c) => {
        const e = index.find((x) => x.tickers.includes(c.ticker));
        return e
          ? { ...c, cik: e.cik, name: e.name, exchange: e.exchange, missing: false }
          : { ...c, cik: null, name: null, exchange: null, missing: true };
      }),
    }));

    return Response.json({ companies, groups }, { headers: { "Cache-Control": "private, max-age=3600" } });
  } catch (err) {
    if (err instanceof SecConfigError) return Response.json({ error: err.message }, { status: 500 });
    if (err instanceof SecUpstreamError) return Response.json({ error: err.message }, { status: 502 });
    throw err;
  }
}
