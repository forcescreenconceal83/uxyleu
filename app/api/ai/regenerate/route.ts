// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
import { z } from "zod";
import { validateRanges } from "@/lib/ai/chunks";
import { chunkTokensFrom, filingContext, providerStatus, regenerateItem } from "@/lib/ai/server";
import { aiErrorResponse } from "../errors";

export const maxDuration = 300;

const Body = z.object({
  cik: z.string().regex(/^\d{1,10}$/),
  accession: z.string().regex(/^\d{10}-\d{2}-\d{6}$/),
  doc: z.string().regex(/^[\w.-]{1,120}\.html?$/i),
  chunkTokens: z.number().int(),
  ranges: z.array(z.object({ start: z.number().int().min(0), end: z.number().int().min(1) })).min(1).max(60),
  item: z.object({ label: z.string().min(1).max(200), blockId: z.string().regex(/^b?\d+$/) }),
});

/** Ask the model to re-examine one item in its chunk (one call, never cached). */
export async function POST(request: Request) {
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0].message }, { status: 400 });
  const { cik, accession, doc, ranges, item } = parsed.data;

  const status = providerStatus();
  if (!status.configured) return Response.json({ error: status.message, notConfigured: true }, { status: 503 });

  try {
    const ctx = await filingContext(cik, accession, doc);
    const invalid = validateRanges(ctx.doc, ranges);
    if (invalid) return Response.json({ error: invalid }, { status: 400 });
    return Response.json(await regenerateItem(cik, accession, doc, ranges, chunkTokensFrom(parsed.data.chunkTokens), item));
  } catch (err) {
    return aiErrorResponse(err);
  }
}
