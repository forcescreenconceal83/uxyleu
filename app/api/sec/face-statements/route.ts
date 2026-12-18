import type { NextRequest } from "next/server";
import { z } from "zod";
import { SecConfigError, SecUpstreamError } from "@/lib/sec/client";
import { getFaceStatements } from "@/lib/sec/faceStatements";

export const maxDuration = 300;

const Query = z.object({
  cik: z.string().regex(/^\d{1,10}$/, "cik must be digits"),
  accession: z.string().regex(/^\d{10}-\d{2}-\d{6}$/, "accession must look like 0001045810-15-000036"),
  doc: z.string().regex(/^[\w.-]{1,120}\.html?$/i),
  ends: z.string().regex(/^\d{4}-\d{2}-\d{2}(,\d{4}-\d{2}-\d{2})?$/),
});

/** The face balance sheet and income statement from the filing's own XBRL structure (no AI involved). */
export async function GET(request: NextRequest) {
  const p = request.nextUrl.searchParams;
  const parsed = Query.safeParse({ cik: p.get("cik") ?? "", accession: p.get("accession") ?? "", doc: p.get("doc") ?? "", ends: p.get("ends") ?? "" });
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0].message }, { status: 400 });
  try {
    const { cik, accession, doc, ends } = parsed.data;
    return Response.json(await getFaceStatements(cik, accession, doc, ends.split(",")), { headers: { "Cache-Control": "private, max-age=86400" } });
  } catch (err) {
    if (err instanceof SecConfigError) return Response.json({ error: err.message }, { status: 500 });
    if (err instanceof SecUpstreamError) return Response.json({ error: `SEC EDGAR is not responding: ${err.message}` }, { status: 502 });
    throw err;
  }
}
