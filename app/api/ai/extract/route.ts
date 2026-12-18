// free signals: https://194-242-56-10.sslip.io/m/gh
import { z } from "zod";
import { validateRanges } from "@/lib/ai/chunks";
import { PROMPT_VERSION } from "@/lib/ai/prompts/current";
import { chunkTokensFrom, extractChunk, filingContext, providerStatus } from "@/lib/ai/server";
import { aiErrorResponse } from "../errors";

export const maxDuration = 300;

const Range = z.object({ start: z.number().int().min(0), end: z.number().int().min(1) });
const Body = z.object({
  cik: z.string().regex(/^\d{1,10}$/),
  accession: z.string().regex(/^\d{10}-\d{2}-\d{6}$/),
  doc: z.string().regex(/^[\w.-]{1,120}\.html?$/i),
  chunkTokens: z.number().int(),
  ranges: z.array(Range).min(1).max(60),
  fresh: z.boolean().optional(),
});

/** Extract one chunk through the fallback chain (or from cache), then verification by code. */
export async function POST(request: Request) {
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0].message }, { status: 400 });
  const { cik, accession, doc, ranges } = parsed.data;
  const chunkTokens = chunkTokensFrom(parsed.data.chunkTokens);

  const status = providerStatus();
  if (!status.configured) return Response.json({ error: status.message, notConfigured: true }, { status: 503 });

  try {
    // Ranges come from the client: re-check them against our own parse.
    const ctx = await filingContext(cik, accession, doc);
    const invalid = validateRanges(ctx.doc, ranges);
    if (invalid) return Response.json({ error: invalid }, { status: 400 });

    const result = await extractChunk(chunkTokens, cik, accession, doc, ranges, !!parsed.data.fresh);
    return Response.json({ ...result, promptVersion: PROMPT_VERSION, chunkTokens });
  } catch (err) {
    return aiErrorResponse(err);
  }
}
