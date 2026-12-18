import type { NextRequest } from "next/server";
import { z } from "zod";
import { SecConfigError, SecUpstreamError } from "@/lib/sec/client";
import { getFilingDocument } from "@/lib/sec/filingDocument";

// Strict inputs: the URL is always built on sec.gov from these three parts.
const Query = z.object({
  cik: z.string().regex(/^\d{1,10}$/, "cik must be digits"),
  accession: z.string().regex(/^\d{10}-\d{2}-\d{6}$/, "accession must look like 0001045810-15-000036"),
  doc: z.string().regex(/^[\w.-]{1,120}$/, "doc must be a file name"),
});

/** The filing's text as pages and sections (no AI involved). */
export async function GET(request: NextRequest) {
  const p = request.nextUrl.searchParams;
  const parsed = Query.safeParse({ cik: p.get("cik") ?? "", accession: p.get("accession") ?? "", doc: p.get("doc") ?? "" });
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }
  const { cik, accession, doc } = parsed.data;
  if (!/\.html?$/i.test(doc)) {
    return Response.json(
      { error: `${doc} is a plain-text filing (pre-2001 style); Footnote reads HTML 10-Ks only for now.` },
      { status: 422 },
    );
  }

  try {
    const filing = await getFilingDocument(cik, accession, doc);
    return Response.json(filing, { headers: { "Cache-Control": "private, max-age=86400" } });
  } catch (err) {
    if (err instanceof SecConfigError) {
      return Response.json({ error: err.message, kind: "sec_config" }, { status: 500 });
    }
    if (err instanceof SecUpstreamError) {
      // EDGAR is down, throttling us, or the document does not exist: say which.
      const notFound = err.status === 404;
      return Response.json(
        {
          error: notFound ? `EDGAR has no document ${doc} in filing ${accession}.` : `SEC EDGAR is not responding: ${err.message}`,
          kind: notFound ? "sec_not_found" : "sec_unavailable",
          upstreamStatus: err.status ?? null,
          retryable: !notFound,
        },
        { status: notFound ? 404 : 502 },
      );
    }
    throw err;
  }
}
