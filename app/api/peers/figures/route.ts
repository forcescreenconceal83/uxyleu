// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
import type { NextRequest } from "next/server";
import { z } from "zod";
import { getPeerFigures } from "@/lib/peers/load";
import { SecConfigError, SecUpstreamError } from "@/lib/sec/client";

export const maxDuration = 300;

const Query = z.object({
  cik: z.coerce.number().int().positive(),
  accession: z.string().regex(/^\d{10}-\d{2}-\d{6}$/, "accession must look like 0001045810-15-000036"),
  doc: z.string().regex(/^[\w.-]{1,120}\.html?$/i),
  sic: z.string().regex(/^\d{4}$/).optional(),
  name: z.string().min(1).max(200),
  ticker: z.string().max(12).optional(),
  rf: z.coerce.number().min(-0.02).max(0.2).optional(),
  erp: z.coerce.number().min(0).max(0.2).optional(),
  market: z.string().max(300).optional(),
});

/** Step 6: one company's figures in basic + rules mode (filing face statements, code rules, sourced defaults; no AI). */
export async function GET(request: NextRequest) {
  const parsed = Query.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0].message }, { status: 400 });
  const q = parsed.data;
  try {
    const market = q.rf !== undefined && q.erp !== undefined ? { riskFree: q.rf, erp: q.erp, source: q.market ?? "the run's step 5" } : null;
    const figures = await getPeerFigures({ cik: q.cik, accession: q.accession, doc: q.doc, sic: q.sic ?? null, name: q.name, ticker: q.ticker ?? null, market });
    return Response.json(figures, { headers: { "Cache-Control": "private, max-age=86400" } });
  } catch (err) {
    if (err instanceof SecConfigError) return Response.json({ error: err.message }, { status: 500 });
    if (err instanceof SecUpstreamError) return Response.json({ error: err.status === 404 ? "EDGAR has no XBRL facts for this company." : `SEC EDGAR is not responding: ${err.message}` }, { status: err.status === 404 ? 404 : 502 });
    if (err instanceof Error && /No annual XBRL facts/.test(err.message)) return Response.json({ error: `${err.message}: no XBRL financial data for this 10-K.` }, { status: 422 });
    throw err;
  }
}
