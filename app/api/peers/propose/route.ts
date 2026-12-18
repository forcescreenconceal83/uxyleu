import type { NextRequest } from "next/server";
import { z } from "zod";
import { PeerSearchError, PEERS_BUDGET_MS, proposePeersFor } from "@/lib/peers/sec";
import { SecConfigError, SecUpstreamError } from "@/lib/sec/client";

export const maxDuration = 300;

const Query = z.object({
  cik: z.coerce.number().int().positive(),
  name: z.string().min(1).max(200),
  sic: z.string().regex(/^\d{4}$/, "sic must be 4 digits"),
  sicDescription: z.string().max(200).optional(),
  periodEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  revenueM: z.coerce.number().positive("the run's revenue must be positive"),
});

/** The error body the desk shows (usePeers): what happened, and whether a retry can help. */
export type ProposeError = { error: string; kind: "timeout" | "upstream" | "config"; status?: number; retryable: boolean };

const fail = (body: ProposeError, status: number) => Response.json(body, { status });

/** Step 6: the proposed peers (SIC, revenue, fiscal year; code rules, no AI involved). Stops starting SEC reads after PEERS_BUDGET_MS. */
export async function GET(request: NextRequest) {
  const p = Object.fromEntries(request.nextUrl.searchParams);
  const parsed = Query.safeParse(p);
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0].message }, { status: 400 });
  try {
    const q = parsed.data;
    const proposal = await proposePeersFor(
      { cik: q.cik, name: q.name, sic: q.sic, sicDescription: q.sicDescription ?? null, periodEnd: q.periodEnd, revenueM: q.revenueM },
      { deadline: Date.now() + PEERS_BUDGET_MS },
    );
    return Response.json(proposal, { headers: { "Cache-Control": "private, max-age=3600" } });
  } catch (err) {
    if (err instanceof SecConfigError) return fail({ error: err.message, kind: "config", retryable: false }, 500);
    if (err instanceof PeerSearchError) return fail({ error: err.message, kind: err.kind, status: err.status, retryable: true }, err.kind === "timeout" ? 504 : 502);
    if (err instanceof SecUpstreamError) {
      if (err.kind === "timeout") return fail({ error: `SEC EDGAR did not answer in time: ${err.message}. Retry, or add peers with the search below.`, kind: "timeout", retryable: true }, 504);
      const refused = err.status === 403 || err.status === 429;
      return fail({ error: `SEC EDGAR is not responding${refused ? ` (HTTP ${err.status}: requests refused or rate-limited, retry in a few minutes)` : ""}: ${err.message}`, kind: "upstream", status: err.status, retryable: true }, 502);
    }
    throw err;
  }
}
