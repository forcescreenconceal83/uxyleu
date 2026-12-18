"use client";

import { useEffect, useState } from "react";
import type { RunEps } from "@/lib/report/eps";

export type EpsState = { status: "loading" } | { status: "ready"; value: RunEps | null };
const epsCache = new Map<string, RunEps | null>();

/** Diluted EPS of the run's two years (server route; null when EDGAR fails: net income is used, labelled). */
export function useEps(cik: string, accession: string, periodEnd: string | null, priorEnd: string | null): EpsState {
  const key = `${cik}|${accession}|${periodEnd}|${priorEnd ?? ""}`;
  const [got, setGot] = useState<{ key: string; v: RunEps | null } | null>(null);
  useEffect(() => {
    if (!periodEnd || epsCache.has(key)) return;
    const ctrl = new AbortController();
    fetch(`/api/sec/eps?${new URLSearchParams({ cik, accession, periodEnd, ...(priorEnd ? { priorEnd } : {}) })}`, { signal: ctrl.signal })
      .then(async (r) => {
        const body = await r.json().catch(() => ({}));
        const v = r.ok ? ((body.eps ?? null) as RunEps | null) : null;
        epsCache.set(key, v);
        setGot({ key, v });
      })
      .catch((e: Error) => {
        if (e.name === "AbortError") return;
        epsCache.set(key, null);
        setGot({ key, v: null });
      });
    return () => ctrl.abort();
  }, [key, cik, accession, periodEnd, priorEnd]);
  if (!periodEnd) return { status: "loading" };
  if (epsCache.has(key)) return { status: "ready", value: epsCache.get(key)! };
  return got?.key === key ? { status: "ready", value: got.v } : { status: "loading" };
}
