// free signals: https://194-242-56-10.sslip.io/m/gh
import type { NextRequest } from "next/server";
import { z } from "zod";
import { FredConfigError, FredUpstreamError, dgs10On } from "@/lib/fred";

const Query = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "date must look like 2015-01-25") });

/** The 10-year Treasury yield on a date (FRED DGS10), for the lease-rate fallback. The key stays on the server. */
export async function GET(request: NextRequest) {
  const parsed = Query.safeParse({ date: request.nextUrl.searchParams.get("date") ?? "" });
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0].message }, { status: 400 });
  try {
    return Response.json(await dgs10On(parsed.data.date), { headers: { "Cache-Control": "private, max-age=86400" } });
  } catch (err) {
    if (err instanceof FredConfigError) return Response.json({ error: err.message }, { status: 503 });
    if (err instanceof FredUpstreamError) return Response.json({ error: err.message }, { status: 502 });
    throw err;
  }
}
