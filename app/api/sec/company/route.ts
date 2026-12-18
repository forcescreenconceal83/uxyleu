// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
import type { NextRequest } from "next/server";
import { z } from "zod";
import { SecConfigError, SecUpstreamError } from "@/lib/sec/client";
import { findRelatedFiler, list10KFilings, lookupTicker } from "@/lib/sec/company";
import { padCik } from "@/lib/sec/parse";

const Query = z.object({
  ticker: z
    .string()
    .trim()
    .min(1, "ticker is required")
    .max(10)
    .regex(/^[A-Za-z.\-]+$/, "ticker may only contain letters, '.' and '-'"),
});

export async function GET(request: NextRequest) {
  const parsed = Query.safeParse({ ticker: request.nextUrl.searchParams.get("ticker") ?? "" });
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }
  const ticker = parsed.data.ticker.toUpperCase();

  try {
    const match = await lookupTicker(ticker);
    if (!match) {
      return Response.json({ error: `Ticker ${ticker} not found in SEC EDGAR` }, { status: 404 });
    }
    let own = await list10KFilings(match.cik);
    let cik = match.cik;
    let relatedFrom: { cik: number; cikPadded: string; name: string } | undefined;
    // No 10-K under this ticker's registrant: answer with the related filer's 10-Ks, and say so.
    if (!own.filings.length) {
      const related = await findRelatedFiler(match);
      if (related) {
        relatedFrom = { cik: match.cik, cikPadded: padCik(match.cik), name: own.name };
        own = related.filings;
        cik = related.cik;
      }
    }
    const { name, formerNames, fiscalYearEnd, sic, sicDescription, filings, otherForms, submissionsUrl, fetchedAt } = own;
    return Response.json({
      ticker: match.ticker,
      cik,
      cikPadded: padCik(cik),
      ...(relatedFrom ? { relatedFrom } : {}),
      name,
      formerNames,
      fiscalYearEnd,
      sic,
      sicDescription,
      filings,
      otherForms,
      source: { submissionsUrl, fetchedAt },
    });
  } catch (err) {
    if (err instanceof SecConfigError) {
      return Response.json({ error: err.message }, { status: 500 });
    }
    if (err instanceof SecUpstreamError) {
      return Response.json({ error: err.message }, { status: 502 });
    }
    throw err;
  }
}
