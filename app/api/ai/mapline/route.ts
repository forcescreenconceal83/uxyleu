// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
import { z } from "zod";
import { ExplainInputError, proposeLineSide, providerStatus } from "@/lib/ai/server";
import { aiErrorResponse } from "../errors";

export const maxDuration = 300;

const Body = z.object({
  cik: z.string().regex(/^\d{1,10}$/),
  accession: z.string().regex(/^\d{10}-\d{2}-\d{6}$/),
  doc: z.string().regex(/^[\w.-]{1,120}\.html?$/i),
  line: z.object({
    key: z.string().regex(/^side:(current|prior):(ca|cl|nca|ncl):[\w]{1,40}$/),
    label: z.string().min(1).max(300),
    section: z.string().max(60),
    amountAsPrinted: z.string().max(40),
    unit: z.string().max(20),
    blockIndex: z.number().int().min(0),
    page: z.string().max(20).nullable(),
    tag: z.string().max(200).nullable(),
    parent: z.string().max(300).nullable().optional(),
  }),
  regenerate: z.boolean().optional(),
});

/** Propose operating or financing for one balance-sheet line with no standard tag (step 4; only public filing text is sent). */
export async function POST(request: Request) {
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0].message }, { status: 400 });
  const { cik, accession, doc, line, regenerate } = parsed.data;
  const status = providerStatus();
  if (!status.configured) return Response.json({ error: status.message, notConfigured: true }, { status: 503 });
  try {
    const { value, cached } = await proposeLineSide(cik, accession, doc, line, !!regenerate);
    return Response.json({ proposal: value, cached });
  } catch (err) {
    if (err instanceof ExplainInputError) return Response.json({ error: err.message }, { status: 400 });
    return aiErrorResponse(err);
  }
}
