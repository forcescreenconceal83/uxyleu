import { z } from "zod";
import { ExplainInputError, explainItem, providerStatus } from "@/lib/ai/server";
import { aiErrorResponse } from "../errors";

export const maxDuration = 300;

const Body = z.object({
  cik: z.string().regex(/^\d{1,10}$/),
  accession: z.string().regex(/^\d{10}-\d{2}-\d{6}$/),
  doc: z.string().regex(/^[\w.-]{1,120}\.html?$/i),
  item: z.object({
    id: z.string().min(1).max(200),
    label: z.string().min(1).max(200),
    category: z.string().min(1).max(40),
    amountAsPrinted: z.string().max(40),
    unit: z.string().max(20),
    quote: z.string().min(1).max(4000),
    blockIndex: z.number().int().min(0),
    page: z.string().max(20).nullable(),
  }),
  // The item's classification in force (step 3), told to explain.v3 so it does not contradict it.
  classification: z
    .object({
      operating: z.string().max(40),
      recurring: z.string().max(40),
      treatment: z.string().max(80),
      by: z.enum(["ai", "rule", "analyst"]),
      rule: z.string().max(600).nullable().optional(),
    })
    .nullable()
    .optional(),
  regenerate: z.boolean().optional(),
});

/** Explain one extracted item from its filing context (cached per item and prompt version). */
export async function POST(request: Request) {
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0].message }, { status: 400 });
  const { cik, accession, doc, item, regenerate, classification } = parsed.data;

  const status = providerStatus();
  if (!status.configured) return Response.json({ error: status.message, notConfigured: true }, { status: 503 });

  try {
    const { value, cached } = await explainItem(cik, accession, doc, item, !!regenerate, classification ?? null);
    return Response.json({ explanation: value, cached });
  } catch (err) {
    if (err instanceof ExplainInputError) return Response.json({ error: err.message }, { status: 400 });
    return aiErrorResponse(err);
  }
}
