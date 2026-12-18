// free signals: https://194-242-56-10.sslip.io/m/gh
import type { NextRequest } from "next/server";
import { z } from "zod";
import { SecConfigError, SecUpstreamError } from "@/lib/sec/client";
import { getRunEps } from "@/lib/sec/eps";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "dates look like 2015-01-25");
const Query = z.object({
  cik: z.string().regex(/^\d{1,10}$/, "cik must be digits"),
  accession: z.string().regex(/^\d{10}-\d{2}-\d{6}$/, "accession must look like 0001045810-15-000036"),
  periodEnd: date,
  priorEnd: date.optional(),
});

/** Reported diluted EPS of the run's two years (us-gaap EarningsPerShareDiluted), for step 8's rating (no AI involved). */
export async function GET(request: NextRequest) {
  const p = request.nextUrl.searchParams;
  const parsed = Query.safeParse({ cik: p.get("cik") ?? "", accession: p.get("accession") ?? "", periodEnd: p.get("periodEnd") ?? "", priorEnd: p.get("priorEnd") || undefined });
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0].message }, { status: 400 });
  try {
    const eps = await getRunEps(Number(parsed.data.cik), parsed.data.accession, parsed.data.periodEnd, parsed.data.priorEnd ?? null);
    return Response.json({ eps }, { headers: { "Cache-Control": "private, max-age=86400" } });
  } catch (err) {
    if (err instanceof SecConfigError) return Response.json({ error: err.message }, { status: 500 });
    if (err instanceof SecUpstreamError) return Response.json({ error: `SEC EDGAR is not responding: ${err.message}` }, { status: err.status === 404 ? 404 : 502 });
    throw err;
  }
}
