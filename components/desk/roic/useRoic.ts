"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { DecisionError, type JournalEntry } from "@/lib/journal";
import { industryNames } from "@/lib/roic/market";
import type { PublicFloat } from "@/lib/roic/publicFloat";
import { computeRoicRatios, type RoicRatios } from "@/lib/roic/ratios";
import { economicEarnings, type EconomicEarnings } from "@/lib/roic/economic";
import {
  roicAssumptionEntry,
  roicConfirmEntry,
  roicOpen,
  roicReopenEntry,
  roicResetEntry,
  roicRevertEntry,
  roicState,
  roicUndoEntry,
} from "@/lib/roic/decisions";
import { computeWacc, roicDefaults, type RoicAssumptionKey, type RoicAssumptions, type WaccResult } from "@/lib/roic/wacc";
import type { Extraction } from "../extract/useExtraction";
import { useFred } from "../reformulate/useFacts";
import type { Reformulate } from "../reformulate/useReformulation";

type FloatState = { status: "loading" } | { status: "ready"; value: PublicFloat | null };
const floatCache = new Map<string, PublicFloat | null>();

/** dei:EntityPublicFloat of the run's 10-K (server route; null when the filing has none or EDGAR fails: book equity is used, labelled). */
function usePublicFloat(cik: string, accession: string): FloatState {
  const key = `${cik}|${accession}`;
  const [got, setGot] = useState<{ key: string; v: PublicFloat | null } | null>(null);
  useEffect(() => {
    if (floatCache.has(key)) return;
    const ctrl = new AbortController();
    fetch(`/api/sec/public-float?${new URLSearchParams({ cik, accession })}`, { signal: ctrl.signal })
      .then(async (r) => {
        const body = await r.json().catch(() => ({}));
        const v = r.ok ? ((body.publicFloat ?? null) as PublicFloat | null) : null;
        floatCache.set(key, v);
        setGot({ key, v });
      })
      .catch((e: Error) => {
        if (e.name === "AbortError") return;
        floatCache.set(key, null);
        setGot({ key, v: null });
      });
    return () => ctrl.abort();
  }, [key, cik, accession]);
  if (floatCache.has(key)) return { status: "ready", value: floatCache.get(key)! };
  return got?.key === key ? { status: "ready", value: got.v } : { status: "loading" };
}

export interface RoicAction {
  entryId: string;
  word: string;
  label: string;
  at: number;
}

export interface RoicFigures {
  ratios: RoicRatios;
  wacc: WaccResult;
  ee: EconomicEarnings;
}

/**
 * Step 5 on the desk: the step-4 result (confirmed), the sourced cost-of-capital inputs
 * (FRED, Damodaran snapshots, the 10-K) folded with the analyst's changes from the journal
 * (tool 5-roic), and the figures code computes from them. No model call. Every change needs a
 * reason and can be undone for 10 s.
 */
export function useRoic(ex: Extraction, rf: Reformulate, filing: { cik: string; accession: string }, sic: string | null | undefined) {
  const r = rf.result;
  const facts = rf.facts.status === "ready" ? rf.facts.facts : null;
  const fred = useFred(facts?.periodEnd ?? null, true);
  const pf = usePublicFloat(filing.cik, filing.accession);
  const floatValue = pf.status === "ready" ? pf.value : null;
  const defaults = useMemo(
    () => (r && facts && pf.status === "ready" ? roicDefaults({ fyEnd: facts.periodEnd, sic: sic ?? null, current: r.current, priorStatements: r.prior?.statements ?? null, publicFloat: floatValue, fred }) : null),
    [r, facts, pf.status, floatValue, sic, fred],
  );
  const state = useMemo(() => (defaults ? roicState(ex.journal, defaults.assumptions) : null), [ex.journal, defaults]);
  const [lastAction, setLastAction] = useState<RoicAction | null>(null);

  const compute = useCallback(
    (a: RoicAssumptions): RoicFigures | null => {
      if (!r || !facts || !defaults) return null;
      const ratios = computeRoicRatios(r, facts, a.balanceBasis);
      const wacc = computeWacc(a, { current: r.current, publicFloat: floatValue, betaFile: defaults.betaFile });
      return { ratios, wacc, ee: economicEarnings(ratios.economic.current, wacc.wacc) };
    },
    [r, facts, defaults, floatValue],
  );
  const figures = useMemo(() => (state ? compute(state.assumptions) : null), [state, compute]);
  const reasons = useMemo(() => {
    const out: Partial<Record<RoicAssumptionKey, string>> = {};
    for (const h of state?.history ?? []) if (!h.undone && h.entry.assumption) out[h.entry.assumption.key as RoicAssumptionKey] = h.entry.reason ?? "";
    return out;
  }, [state]);
  const open = useMemo(() => (state ? roicOpen(state.assumptions) : []), [state]);

  const guard = (fn: () => JournalEntry, word: string): string | null => {
    try {
      const e = fn();
      ex.appendJournal(e);
      setLastAction({ entryId: e.id, word, label: e.itemLabel, at: Date.parse(e.at) });
      return null;
    } catch (err) {
      if (err instanceof DecisionError) return err.message;
      throw err;
    }
  };
  const base = defaults?.assumptions;
  const need = (): RoicAssumptions => {
    if (!base) throw new DecisionError("Step 5 is still loading.");
    return base;
  };

  return {
    ready: !!figures && !!state && !!defaults,
    error: rf.error,
    defaults,
    state,
    figures,
    reasons,
    open,
    publicFloat: floatValue,
    lastAction,
    clearLastAction: () => setLastAction(null),
    /** The figures with some inputs changed, nothing saved (the drawer's live preview). */
    preview: (changes: Partial<RoicAssumptions>) => (state ? compute({ ...state.assumptions, ...changes }) : null),
    setInput: <K extends RoicAssumptionKey>(key: K, to: RoicAssumptions[K], reason: string) => guard(() => roicAssumptionEntry(ex.journal, key, to, { reason, base: need(), industries: defaults ? industryNames(defaults.betaFile.file) : undefined }), "Changed"),
    revert: (key: RoicAssumptionKey, reason: string) => guard(() => roicRevertEntry(ex.journal, key, { reason, base: need() }), "Reverted"),
    reset: (reason: string) => guard(() => roicResetEntry(ex.journal, { reason, base: need() }), "Step 5 reset"),
    confirm: (note?: string) =>
      guard(() => {
        const f = figures;
        const snapshot: Record<string, number> = {};
        if (f) {
          const s = f.ratios.economic.current;
          snapshot.NOPAT = s.nopatM;
          snapshot.NOA = s.balances.noaM;
          if (s.alternative.roic.ok) snapshot.ROIC = s.alternative.roic.value;
          if (f.wacc.wacc.ok) snapshot.WACC = f.wacc.wacc.value;
          if (f.ee.value.ok) snapshot.economicEarnings = f.ee.value.value;
        }
        return roicConfirmEntry(ex.journal, snapshot, { base: need(), reason: note, open });
      }, "Step 5 confirmed"),
    reopen: (reason: string) => guard(() => roicReopenEntry(ex.journal, reason, { base: need() }), "Decision changed"),
    history: (key: RoicAssumptionKey) => (state?.history ?? []).filter(({ entry: e }) => e.decision === "reset_step" || (e.decision === "revert" && e.revert?.target === `assumption:${key}`) || (e.decision === "set_assumption" && e.assumption?.key === key)),
    undo: (): string | null => {
      if (!base) return null;
      const e = roicUndoEntry(ex.journal, base);
      if (!e) return "Too late to undo: change it again instead.";
      ex.appendJournal(e);
      setLastAction(null);
      return null;
    },
  };
}

export type Roic = ReturnType<typeof useRoic>;
