// free signals: https://194-242-56-10.sslip.io/m/gh
import { z } from "zod";
import { CATEGORIES } from "@/lib/ai/prompts/current";
import { ExplainInputError, classifyItem, providerStatus } from "@/lib/ai/server";
import { aiErrorResponse } from "../errors";

export const maxDuration = 300;

const Body = z.object({
  cik: z.string().regex(/^\d{1,10}$/),
  accession: z.string().regex(/^\d{10}-\d{2}-\d{6}$/),
  doc: z.string().regex(/^[\w.-]{1,120}\.html?$/i),
  item: z.object({
    id: z.string().min(1).max(200),
    label: z.string().min(1).max(200),
    category: z.enum(CATEGORIES),
    amountAsPrinted: z.string().max(40),
    unit: z.string().max(20),
    amountM: z.number().nullable(),
    negative: z.boolean(),
    quote: z.string().min(1).max(4000),
    blockIndex: z.number().int().min(0),
    page: z.string().max(20).nullable(),
    proposedAdjustment: z.string().max(80).nullable(),
  }),
  regenerate: z.boolean().optional(),
});

/** Classify one extracted item from its filing context (step 3, after the reading; cached per item and prompt version). */
export async function POST(request: Request) {
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0].message }, { status: 400 });
  const { cik, accession, doc, item, regenerate } = parsed.data;

  const status = providerStatus();
  if (!status.configured) return Response.json({ error: status.message, notConfigured: true }, { status: 503 });

  try {
    const { value, cached } = await classifyItem(cik, accession, doc, item, !!regenerate);
    return Response.json({ classification: value, cached });
  } catch (err) {
    if (err instanceof ExplainInputError) return Response.json({ error: err.message }, { status: 400 });
    return aiErrorResponse(err);
  }
}
