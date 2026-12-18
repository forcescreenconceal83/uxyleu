// free signals: https://194-242-56-10.sslip.io/m/gh
import type { NextRequest } from "next/server";
import { z } from "zod";
import { SecConfigError, SecUpstreamError } from "@/lib/sec/client";
import { getRunFacts } from "@/lib/sec/facts";

const Query = z.object({
  cik: z.string().regex(/^\d{1,10}$/, "cik must be digits"),
  accession: z.string().regex(/^\d{10}-\d{2}-\d{6}$/, "accession must look like 0001045810-15-000036"),
});

/** XBRL facts for step 4 (no AI involved). */
export async function GET(request: NextRequest) {
  const p = request.nextUrl.searchParams;
  const parsed = Query.safeParse({ cik: p.get("cik") ?? "", accession: p.get("accession") ?? "" });
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0].message }, { status: 400 });
  try {
    const facts = await getRunFacts(Number(parsed.data.cik), parsed.data.accession);
    return Response.json(facts, { headers: { "Cache-Control": "private, max-age=86400" } });
  } catch (err) {
    if (err instanceof SecConfigError) return Response.json({ error: err.message }, { status: 500 });
    if (err instanceof SecUpstreamError) {
      const notFound = err.status === 404;
      return Response.json({ error: notFound ? "EDGAR has no XBRL facts for this company." : `SEC EDGAR is not responding: ${err.message}` }, { status: notFound ? 404 : 502 });
    }
    if (err instanceof Error && /No annual XBRL facts/.test(err.message)) return Response.json({ error: `${err.message}: this 10-K has no XBRL financial data (filed before 2009?).` }, { status: 422 });
    throw err;
  }
}
