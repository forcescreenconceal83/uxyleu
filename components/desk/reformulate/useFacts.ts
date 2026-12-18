"use client";

import { useEffect, useState } from "react";
import type { FactSet } from "@/lib/finance/facts";
import type { FaceSet } from "@/lib/filing/faceStatements";
import type { ExtensionFact } from "@/lib/finance/printedLines";
import type { FredRate } from "@/lib/reformulate/defaults";

export type FactsState = { status: "loading" } | { status: "error"; error: string } | { status: "ready"; facts: FactSet };

const cache = new Map<string, FactSet>();
/** One request per filing, shared by every hook that asks (the step view and the fit banner). */
const inflight = new Map<string, Promise<FactSet>>();

function loadFacts(key: string, cik: string, accession: string): Promise<FactSet> {
  let p = inflight.get(key);
  if (!p) {
    p = fetch(`/api/sec/facts?${new URLSearchParams({ cik, accession })}`)
      .then(async (r) => {
        const body = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(body.error ?? `XBRL facts failed (${r.status})`);
        cache.set(key, body as FactSet);
        return body as FactSet;
      })
      .finally(() => inflight.delete(key));
    inflight.set(key, p);
  }
  return p;
}

/** The run's XBRL facts (server-trimmed, cached a day; this tab keeps them too). */
export function useFacts(cik: string, accession: string): FactsState {
  const key = `${cik}|${accession}`;
  const [state, setState] = useState<{ key: string; s: FactsState }>(() => ({ key, s: cache.has(key) ? { status: "ready", facts: cache.get(key)! } : { status: "loading" } }));
  if (state.key !== key) setState({ key, s: cache.has(key) ? { status: "ready", facts: cache.get(key)! } : { status: "loading" } });
  useEffect(() => {
    if (cache.has(key)) return;
    // Another hook may already be loading the same facts: wait for that request instead of
    // returning early (which would leave this one loading for ever once the cache fills).
    let alive = true;
    loadFacts(key, cik, accession)
      .then((facts) => alive && setState({ key, s: { status: "ready", facts } }))
      .catch((e: Error) => alive && setState({ key, s: { status: "error", error: e.message } }));
    return () => {
      alive = false;
    };
  }, [key, cik, accession]);
  // Filled by another hook since this state was set: ready now.
  if (state.s.status === "loading" && cache.has(key)) return { status: "ready", facts: cache.get(key)! };
  return state.s;
}

const fredCache = new Map<string, FredRate | null>();

/** The 10-year Treasury yield at a date (server-side FRED), fetched only when `enabled`. Null while loading or unavailable. */
export function useFred(date: string | null, enabled: boolean): FredRate | null {
  const [got, setGot] = useState<{ date: string; v: FredRate | null } | null>(null);
  useEffect(() => {
    if (!enabled || !date || fredCache.has(date)) return;
    const ctrl = new AbortController();
    fetch(`/api/fred/dgs10?${new URLSearchParams({ date })}`, { signal: ctrl.signal })
      .then(async (r) => {
        const body = await r.json().catch(() => ({}));
        const v = r.ok ? ({ rate: body.rate, date: body.date } as FredRate) : null;
        fredCache.set(date, v);
        setGot({ date, v });
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, [date, enabled]);
  if (!enabled || !date) return null;
  return fredCache.get(date) ?? (got?.date === date ? got.v : null);
}

const extCache = new Map<string, ExtensionFact[]>();
const NO_EXTENSIONS: ExtensionFact[] = [];

/** The company's own XBRL elements of the 10-K (names of printed lines with no standard tag); [] while loading or unavailable. */
export function useExtensions(cik: string, accession: string): ExtensionFact[] {
  const key = `${cik}|${accession}`;
  const [got, setGot] = useState<{ key: string; v: ExtensionFact[] } | null>(null);
  useEffect(() => {
    if (extCache.has(key)) return;
    const ctrl = new AbortController();
    fetch(`/api/sec/extensions?${new URLSearchParams({ cik, accession })}`, { signal: ctrl.signal })
      .then(async (r) => {
        const body = await r.json().catch(() => ({}));
        const v = r.ok && Array.isArray(body.facts) ? (body.facts as ExtensionFact[]) : [];
        extCache.set(key, v);
        setGot({ key, v });
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, [key, cik, accession]);
  return extCache.get(key) ?? (got?.key === key ? got.v : NO_EXTENSIONS);
}

const faceCache = new Map<string, FaceSet | null>();

/** The face statements from the filing's own XBRL structure; undefined while loading, null when unavailable. */
export function useFace(cik: string, accession: string, doc: string, ends: string[] | null): FaceSet | null | undefined {
  const key = ends ? `${cik}|${accession}|${ends.join(",")}` : null;
  const [got, setGot] = useState<{ key: string; v: FaceSet | null } | null>(null);
  useEffect(() => {
    if (!key || !ends || !doc || faceCache.has(key)) return;
    const ctrl = new AbortController();
    fetch(`/api/sec/face-statements?${new URLSearchParams({ cik, accession, doc, ends: ends.join(",") })}`, { signal: ctrl.signal })
      .then(async (r) => {
        const body = await r.json().catch(() => ({}));
        const v = r.ok ? ({ balance: body.balance ?? null, income: body.income ?? null, ...(body.incomeDetail ? { incomeDetail: body.incomeDetail } : {}) } as FaceSet) : null;
        faceCache.set(key, v);
        setGot({ key, v });
      })
      .catch((e: Error) => {
        if (e.name === "AbortError") return;
        faceCache.set(key, null);
        setGot({ key, v: null });
      });
    return () => ctrl.abort();
    // ends is derived from key
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, cik, accession, doc]);
  if (!key) return undefined;
  return faceCache.has(key) ? faceCache.get(key)! : got?.key === key ? got.v : undefined;
}
