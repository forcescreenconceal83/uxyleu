// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
import type { NextRequest } from "next/server";
import { z } from "zod";
import { isUnrecognised, planChunks } from "@/lib/ai/chunks";
import { PROMPT_VERSION } from "@/lib/ai/prompts/current";
import { chunkTokensFrom, filingContext, providerStatus } from "@/lib/ai/server";
import { aiErrorResponse } from "../errors";

export const maxDuration = 300;

const Query = z.object({
  cik: z.string().regex(/^\d{1,10}$/),
  accession: z.string().regex(/^\d{10}-\d{2}-\d{6}$/),
  doc: z.string().regex(/^[\w.-]{1,120}\.html?$/i),
});

/** Which chunks an extraction run will send, and through which model chain. No LLM call. */
export async function GET(request: NextRequest) {
  const p = request.nextUrl.searchParams;
  const parsed = Query.safeParse({ cik: p.get("cik") ?? "", accession: p.get("accession") ?? "", doc: p.get("doc") ?? "" });
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0].message }, { status: 400 });
  const { cik, accession, doc } = parsed.data;
  const chunkTokens = chunkTokensFrom(p.get("chunkTokens"));

  try {
    const ctx = await filingContext(cik, accession, doc);
    // A filing whose structure was not recognised is read whole only on confirmation (full=1).
    const unrecognised = isUnrecognised(ctx.doc);
    const full = unrecognised && p.get("full") === "1";
    const chunks = planChunks(ctx.doc, chunkTokens, { full }).map((c) => ({
      ...c,
      sections: c.sectionIds.map((id) => {
        const s = ctx.doc.sections.find((x) => x.id === id)!;
        return { id, title: s.title, pageFrom: s.pageFrom, pageTo: s.pageTo };
      }),
    }));
    return Response.json({ ...providerStatus(), promptVersion: PROMPT_VERSION, chunkTokens, chunks, unrecognised, full, pages: ctx.doc.stats.pages });
  } catch (err) {
    return aiErrorResponse(err);
  }
}
