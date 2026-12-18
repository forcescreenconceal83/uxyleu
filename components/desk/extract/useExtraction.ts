"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { backoffDelay, BACKOFF } from "@/lib/ai/backoff";
import { splitChunk, type BlockRange, type Chunk } from "@/lib/ai/chunks";
import type { CheckedExplanation } from "@/lib/ai/explain";
import { ZERO_USAGE, addUsage, type LlmUsage } from "@/lib/ai/llm";
import type { Classification } from "@/lib/classify/verify";
import { mergeItems, type ExtractedItem } from "@/lib/ai/verify";
import { carryOver, currentItem } from "@/lib/decisions";
import type { FilingDocument } from "@/lib/filing/document";
import { decide, logExplain, type JournalEntry } from "@/lib/journal";
import { classificationInForce } from "@/lib/classify/decisions";
import type { StoredLineProposal } from "@/lib/reformulate/lineProposals";
import { exportRun, parseRunFile, runStorageKey, type ChunkState, type RunFile, type StoredRun } from "@/lib/runFile";

export type { ChunkState, ChunkStatus } from "@/lib/runFile";

export interface ChainEntryStatus {
  provider: string;
  model: string;
  configured: boolean;
}

interface Plan {
  chain: ChainEntryStatus[];
  configured: boolean;
  message: string | null;
  promptVersion: string;
  chunkTokens: number;
  /** No section was recognised: the whole filing is read only after the analyst confirms. */
  unrecognised: boolean;
  /** The plan covers the whole filing (asked with full=1). */
  full: boolean;
  pages: number;
  chunks: (Chunk & { sections: { id: string; title: string; pageFrom: string | null; pageTo: string | null }[] })[];
}

function load(accession: string): StoredRun | null {
  try {
    const raw = localStorage.getItem(runStorageKey(accession));
    return raw ? (JSON.parse(raw) as StoredRun) : null;
  } catch {
    return null;
  }
}

function save(accession: string, s: StoredRun) {
  try {
    localStorage.setItem(runStorageKey(accession), JSON.stringify(s));
  } catch {
    // storage full or blocked: the run still works for this session
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function chunkLabel(c: Plan["chunks"][number]) {
  const names = c.sections.map((s) => (s.id === "item-7" ? "MD&A" : s.id === "stmt-cash-flows" ? "Cash flows" : s.id === "full" ? "Full filing" : s.id.replace("note-", "Note ")));
  return names.length > 4 ? `${names.slice(0, 2).join(", ")} … ${names[names.length - 1]} (${names.length} sections)` : names.join(", ");
}

/**
 * Drives one extraction run on the desk: plan → sequential chunk calls with
 * backoff on rate limits and automatic splitting of slow/too-large chunks →
 * items merged as they arrive. Decisions are journal entries folded by
 * lib/decisions.ts (items keep the AI proposal). The run and the journal
 * persist per filing in this browser, and export to a JSON run file.
 */
export function useExtraction(args: {
  cik: string;
  accession: string;
  doc: string;
  filing: FilingDocument | null;
  enabled: boolean;
  /** Stored with the run so the Evaluate page can name it. */
  meta?: RunFile["filing"];
}) {
  const { cik, accession, doc, filing, enabled, meta } = args;
  // This filing's saved run, if any (the desk renders on the client only).
  const [stored, setStored] = useState<StoredRun | null>(() => (enabled ? load(accession) : null));
  const [chunkTokens, setChunkTokens] = useState<number | null>(() => stored?.chunkTokens ?? null);
  const [loadedFor, setLoadedFor] = useState(enabled ? accession : "");
  const [planState, setPlan] = useState<Plan | null>(null);
  // "Read all N pages": the click confirms; the plan is fetched again for the whole filing, then read.
  const [readAll, setReadAll] = useState(false);
  // Another filing opened: switch to its saved run (state reset during render, not in an effect).
  if (enabled && loadedFor !== accession) {
    const s = load(accession);
    setLoadedFor(accession);
    setPlan(null); // never show another filing's plan while the new one loads
    setReadAll(false);
    setStored(s);
    setChunkTokens(s?.chunkTokens ?? null);
  }
  const plan = enabled ? planState : null;
  const [planError, setPlanError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [busyItem, setBusyItem] = useState<string | null>(null);
  const [explaining, setExplaining] = useState<string | null>(null);
  const stop = useRef(false);
  const pendingFull = useRef(false);

  // The plan (chain + chunks) for the chosen chunk size. No model call.
  useEffect(() => {
    if (!enabled) return;
    const ctrl = new AbortController();
    const qs = new URLSearchParams({ cik, accession, doc, ...(chunkTokens ? { chunkTokens: String(chunkTokens) } : {}), ...(readAll ? { full: "1" } : {}) });
    fetch(`/api/ai/plan?${qs}`, { signal: ctrl.signal })
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(body.error ?? `Plan failed (${r.status})`);
        setPlan(body as Plan);
        setPlanError(null);
      })
      .catch((e: Error) => {
        if (e.name !== "AbortError") setPlanError(e.message);
      });
    return () => ctrl.abort();
  }, [enabled, cik, accession, doc, chunkTokens, readAll]);

  const update = useCallback(
    (fn: (s: StoredRun) => StoredRun) => {
      setStored((prev) => {
        const base = prev ?? { chunkTokens: plan?.chunkTokens ?? 60000, chunks: [], items: [], journal: [], usage: ZERO_USAGE };
        const next = { ...fn(base), ...(meta ? { filing: meta } : {}) };
        save(accession, next);
        return next;
      });
    },
    [accession, plan?.chunkTokens, meta],
  );

  /** The analyst confirmed reading a filing whose structure was not recognised. */
  const readWholeFiling = () => {
    pendingFull.current = true;
    setReadAll(true);
  };

  /** Append journal entries (the journal only ever grows). */
  const append = useCallback((...entries: JournalEntry[]) => update((s) => ({ ...s, journal: [...s.journal, ...entries] })), [update]);

  const setChunk = useCallback(
    (id: string, patch: Partial<ChunkState>) => update((s) => ({ ...s, chunks: s.chunks.map((c) => (c.id === id ? { ...c, ...patch } : c)) })),
    [update],
  );

  // A stored run belongs to a chunk size and prompt version; another one starts a new run.
  const sameRun = (s: StoredRun | null, p: Plan | null) => !!s && !!p && s.chunkTokens === p.chunkTokens && (s.promptVersion ?? "extract.v1") === p.promptVersion;
  const planChunks = (p: Plan): ChunkState[] =>
    p.chunks.map((c) => ({ id: c.id, ranges: c.ranges, sectionIds: c.sectionIds, estTokens: c.estTokens, label: chunkLabel(c), status: "pending" }));
  const runChunks = stored && sameRun(stored, plan) ? stored.chunks : null;
  const chunks: ChunkState[] = runChunks ?? (plan ? planChunks(plan) : []);

  const callExtract = (ranges: BlockRange[], tokens: number, fresh: boolean) =>
    fetch("/api/ai/extract", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ cik, accession, doc, chunkTokens: tokens, ranges, ...(fresh ? { fresh: true } : {}) }),
    }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }));

  /**
   * Read the filing. `fresh` ("Read again") calls the models again instead of
   * the server cache. A new run (fresh, or a new prompt version / chunk size)
   * carries the analyst's decisions over to the items that match.
   */
  const run = useCallback(
    async (opts: { fresh?: boolean } = {}) => {
      if (!plan || running) return;
      stop.current = false;
      setRunning(true);
      const fresh = !!opts.fresh;
      const tokens = plan.chunkTokens;
      const keep = sameRun(stored, plan) && !fresh;
      const previous = keep ? null : (stored?.items ?? []);
      let queue: ChunkState[] = keep && runChunks ? runChunks : planChunks(plan);
      update((s) => ({
        ...s,
        chunkTokens: tokens,
        promptVersion: plan.promptVersion,
        chunks: queue,
        items: keep ? s.items : [],
        usage: keep ? s.usage : ZERO_USAGE,
        newSinceLastRun: keep ? s.newSinceLastRun : [],
        dropped: keep ? s.dropped : [],
      }));

      for (let k = 0; k < queue.length && !stop.current; k++) {
        const chunk = queue[k];
        if (chunk.status === "done" || chunk.status === "cached" || chunk.status === "split") continue;

        for (let attempt = 1; attempt <= BACKOFF.attempts && !stop.current; attempt++) {
          setChunk(chunk.id, { status: "running", attempt, error: undefined });
          const { status, body } = await callExtract(chunk.ranges, tokens, fresh).catch((e: Error) => ({ status: 0, body: { error: e.message } }));

          if (status === 200) {
            setChunk(chunk.id, {
              status: body.cached ? "cached" : "done",
              items: body.items.length,
              usage: body.usage,
              producedBy: `${body.provider}/${body.model}`,
            });
            update((s) => ({ ...s, items: mergeItems(s.items, body.items), usage: body.cached ? s.usage : addUsage(s.usage, body.usage) }));
            break;
          }
          if (status === 429 && attempt < BACKOFF.attempts) {
            const wait = backoffDelay(attempt, body.retryAfterMs ?? null);
            setChunk(chunk.id, { status: "waiting", waitUntil: Date.now() + wait, error: body.error });
            await sleep(wait);
            continue;
          }
          if ((status === 408 || status === 413) && filing) {
            const halves = splitChunk(filing, chunk, tokens);
            if (halves) {
              const parts: ChunkState[] = halves.map((h, n) => ({ ...h, label: `${chunk.label} · part ${n + 1}`, status: "pending" }));
              queue = [...queue.slice(0, k + 1), ...parts, ...queue.slice(k + 1)];
              update((s) => ({
                ...s,
                chunks: s.chunks.flatMap((c) => (c.id === chunk.id ? [{ ...c, status: "split" as const, error: status === 413 ? "too large · split" : "too slow · split" }, ...parts] : [c])),
              }));
              break;
            }
          }
          setChunk(chunk.id, { status: "error", error: body.error ?? `HTTP ${status}` });
          break;
        }
      }
      // A new run keeps the decisions made on the previous one (journal entries, never edits).
      if (previous?.length) {
        update((s) => {
          const r = carryOver(previous, s.journal, s.items);
          return { ...s, journal: [...s.journal, ...r.entries], newSinceLastRun: r.newSinceLastRun, dropped: r.dropped };
        });
      }
      setRunning(false);
    },
    [plan, running, stored, runChunks, update, setChunk, filing], // eslint-disable-line react-hooks/exhaustive-deps
  );

  useEffect(() => {
    if (pendingFull.current && plan?.full && plan.chunks.length && !running) {
      pendingFull.current = false;
      void run();
    }
  }, [plan, running, run]);

  const journal = stored?.journal ?? [];

  const regenerate = useCallback(
    async (itemId: string): Promise<string | null> => {
      const item = stored?.items.find((i) => i.id === itemId);
      const chunk = stored?.chunks.find((c) => item?.blockIndex !== null && c.ranges.some((r) => item!.blockIndex! >= r.start && item!.blockIndex! < r.end));
      if (!item || !chunk) return "This item's chunk is not in the current run.";
      setBusyItem(itemId);
      try {
        const { entry } = decide(item, "regenerate");
        const res = await fetch("/api/ai/regenerate", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            cik,
            accession,
            doc,
            chunkTokens: stored!.chunkTokens,
            ranges: chunk.ranges,
            item: { label: item.label, blockId: `b${item.blockIndex ?? 0}` },
          }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) return res.status === 429 ? "The models are rate-limited: try again in a minute." : (body.error ?? `HTTP ${res.status}`);
        update((s) => {
          const others = s.items.filter((i) => i.id !== itemId);
          return {
            ...s,
            items: body.item ? mergeItems(others, [body.item]) : others,
            journal: [...s.journal, { ...entry, reason: body.item ? "Regenerated" : "Regenerated: the model no longer proposes this item" }],
            usage: addUsage(s.usage, body.usage),
          };
        });
        return null;
      } finally {
        setBusyItem(null);
      }
    },
    [stored, cik, accession, doc, update],
  );

  /** One dedicated call per item (cached on the server); every request is journaled. */
  const explain = useCallback(
    async (itemId: string, regenerate = false): Promise<string | null> => {
      const item = stored?.items.find((i) => i.id === itemId);
      if (!item || item.blockIndex === null) return "This item's quote was not located in the filing, so there is no context to explain it from.";
      setExplaining(itemId);
      try {
        const res = await fetch("/api/ai/explain", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            cik,
            accession,
            doc,
            regenerate,
            // explain.v3 is told the classification in force, so its adjustment does not contradict it.
            classification: classificationInForce(item.id, stored?.classifications?.[item.id] ?? null, stored?.journal ?? []),
            item: {
              id: item.id,
              label: item.label,
              category: item.category,
              amountAsPrinted: item.amountAsPrinted,
              unit: item.unit,
              quote: item.quote,
              blockIndex: item.blockIndex,
              page: item.page,
            },
          }),
        }).catch((e: Error) => ({ ok: false, status: 0, json: async () => ({ error: e.message }) }) as unknown as Response);
        const body = await res.json().catch(() => ({}));
        if (!res.ok) return res.status === 429 ? "The models are rate-limited: try again in a minute." : (body.error ?? `HTTP ${res.status}`);
        const explanation = body.explanation as CheckedExplanation;
        update((s) => ({
          ...s,
          explanations: { ...(s.explanations ?? {}), [itemId]: explanation },
          journal: [...s.journal, logExplain(item, regenerate, explanation, !!body.cached)],
          usage: body.cached ? s.usage : addUsage(s.usage, explanation.usage),
        }));
        return null;
      } finally {
        setExplaining(null);
      }
    },
    [stored, cik, accession, doc, update],
  );

  /** Step 3: store an item's classification (the AI answer checked by code) with its journal entries. */
  const setClassification = useCallback(
    (c: Classification, opts: { usage?: LlmUsage; entries?: JournalEntry[] } = {}) =>
      update((s) => ({
        ...s,
        classifications: { ...(s.classifications ?? {}), [c.itemId]: c },
        journal: [...s.journal, ...(opts.entries ?? [])],
        usage: opts.usage ? addUsage(s.usage, opts.usage) : s.usage,
      })),
    [update],
  );

  /**
   * Add an item proposed by code (an XBRL tax item, lib/classify/xbrlItem.ts) with its rule
   * classification; the journal holds every decision on it, as for the AI's items.
   */
  const addCodeItem = useCallback(
    (item: ExtractedItem, c: Classification) =>
      update((s) => (s.items.some((i) => i.id === item.id) ? s : { ...s, items: [...s.items, item], classifications: { ...(s.classifications ?? {}), [c.itemId]: c } })),
    [update],
  );

  /** Step 4: keep the AI's proposed side of one line with the run (confirmations are journal entries). */
  const setLineProposal = useCallback((lp: StoredLineProposal) => update((s) => ({ ...s, lineProposals: { ...(s.lineProposals ?? {}), [lp.key]: lp } })), [update]);

  /** The run as a portable file (nothing secret: public filing text and the analyst's decisions). */
  const exportFile = (filingMeta: RunFile["filing"]): RunFile | null => (stored ? exportRun(filingMeta, stored) : null);

  /** Load a run file; returns the filing it belongs to (the desk opens it if it is another one). */
  const importFile = (text: string): RunFile["filing"] => {
    const file = parseRunFile(text);
    save(file.filing.accession, { ...file.run, filing: file.filing });
    if (file.filing.accession === accession) {
      setStored(file.run);
      setChunkTokens(file.run.chunkTokens);
    }
    return file.filing;
  };

  const reset = useCallback(() => {
    try {
      localStorage.removeItem(runStorageKey(accession));
    } catch {}
    setStored(null);
  }, [accession]);

  // Only the current prompt version's run is shown (older runs stay in the journal).
  const shown = stored && (!plan || sameRun(stored, plan)) ? stored.items : [];

  return {
    plan,
    planError,
    chunkTokens: plan?.chunkTokens ?? chunkTokens,
    setChunkTokens: (n: number) => {
      if (!running) setChunkTokens(n);
    },
    chunks,
    /** Items as they stand now: the AI proposal with the status and amount folded from the journal. */
    items: shown.map((i) => currentItem(i, journal)),
    /** The AI proposals as stored (the journal holds every decision on them). */
    proposals: shown,
    newSinceLastRun: new Set(stored?.newSinceLastRun ?? []),
    dropped: stored?.dropped ?? [],
    /** A run exists for this filing and prompt version. */
    hasRun: shown.length > 0 || chunks.some((c) => c.status !== "pending"),
    /** A stored run from another prompt version or chunk size: reading again carries its decisions over. */
    staleRun: !!stored && !!plan && !sameRun(stored, plan) && stored.items.length > 0,
    journal,
    explanations: stored?.explanations ?? {},
    /** Step 3: the AI classification of each item, by id (classified after the reading). */
    classifications: stored?.classifications ?? {},
    setClassification,
    addCodeItem,
    lineProposals: stored?.lineProposals ?? {},
    setLineProposal,
    /** Append journal entries (step 3 decisions). */
    appendJournal: append,
    explaining,
    explain,
    usage: stored?.usage ?? ZERO_USAGE,
    running,
    busyItem,
    run,
    readWholeFiling,
    stop: () => (stop.current = true),
    regenerate,
    exportFile,
    importFile,
    reset,
  };
}

export type Extraction = ReturnType<typeof useExtraction>;
