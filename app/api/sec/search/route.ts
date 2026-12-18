// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
import type { NextRequest } from "next/server";
import { z } from "zod";
import { SecConfigError, SecUpstreamError } from "@/lib/sec/client";
import { getCompanyIndex } from "@/lib/sec/companyList";
import { search } from "@/lib/sec/search";

const Query = z.object({
  q: z.string().trim().min(1, "q is required").max(60, "q is too long"),
});

/** Name-or-ticker autocomplete: up to 8 companies, share classes merged. */
export async function GET(request: NextRequest) {
  const parsed = Query.safeParse({ q: request.nextUrl.searchParams.get("q") ?? "" });
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }
  try {
    const results = search(await getCompanyIndex(), parsed.data.q, 8);
    return Response.json({ results });
  } catch (err) {
    if (err instanceof SecConfigError) return Response.json({ error: err.message }, { status: 500 });
    if (err instanceof SecUpstreamError) return Response.json({ error: err.message }, { status: 502 });
    throw err;
  }
}
