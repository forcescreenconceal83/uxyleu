// free signals: https://194-242-56-10.sslip.io/m/gh
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { DecisionError, type JournalEntry } from "@/lib/journal";
import { benchFigures, type BenchFigures, type Market } from "@/lib/peers/basic";
import { addPeerEntry, confirmPeersEntry, excludePeerEntry, peersState, reopenPeersEntry, replacePeerEntry, resetPeersEntry, undoPeersEntry, type PeerRef } from "@/lib/peers/decisions";
import { tenKFor, type PeerProposal } from "@/lib/peers/propose";
import { CLIENT_TIMEOUT_TEXT, NO_REVENUE_TEXT, PROPOSE_CLIENT_TIMEOUT_MS, proposeErrorText, proposeWaitText } from "@/lib/peers/proposeStatus";
import { fetchCompany, type CompanySuggestion } from "@/lib/run";
import type { Extraction } from "../extract/useExtraction";
import type { Reformulate } from "../reformulate/useReformulation";
import type { Roic } from "../roic/useRoic";

export type FiguresState = { status: "loading" } | { status: "error"; error: string } | { status: "ready"; figures: BenchFigures };

type Proposed = { status: "loading" } | { status: "error"; error: string } | { status: "ready"; proposal: PeerProposal };

// Module caches: a filing's basic figures never change (the server caches them too).
const proposalCache = new Map<string, PeerProposal>();
const figuresCache = new Map<string, FiguresState>();

export interface PeersAction {
  entryId: string;
  word: string;
  label: string;
  at: number;
}

export interface Filing {
  cik: string;
  accession: string;
  company: string;
  ticker: string;
  doc: string;
  sic: string | null | undefined;
  sicDescription?: string | null;
}

/** The query of one basic-figures call (the market inputs are part of it: the run's step-5 values). */
const figuresQuery = (who: { cik: number | string; accession: string; doc: string; sic: string | null; name: string; ticker: string | null }, market: Market | null) =>
  new URLSearchParams({
    cik: String(who.cik),
    accession: who.accession,
    doc: who.doc,
    ...(who.sic ? { sic: who.sic } : {}),
    name: who.name,
    ...(who.ticker ? { ticker: who.ticker } : {}),
    ...(market ? { rf: String(market.riskFree), erp: String(market.erp), market: market.source } : {}),
  }).toString();

/**
 * Step 6 on the desk: the proposed peers (lib/peers/propose.ts, server route), the list in force
 * folded from the journal (tool 6-peers), and each company's basic figures, fetched one at a
 * time (SEC fair access; cached per filing). The company's economic column comes from step 5.
 * No model call. Every change needs a reason and can be undone for 10 s.
 */
export function usePeers(ex: Extraction, rf: Reformulate, roic: Roic, filing: Filing) {
  const r = rf.result;
  const facts = rf.facts.status === "ready" ? rf.facts.facts : null;
  const sic = filing.sic ?? null;
  const revenueM = r?.current.statements.revenue.valueM ?? null;

  // ① The proposal. The browser gives up after PROPOSE_CLIENT_TIMEOUT_MS and says why; Retry starts again.
  const runKey = facts && revenueM && sic ? `${filing.cik}|${facts.periodEnd}|${sic}|${revenueM}` : null;
  const [attempt, setAttempt] = useState(0);
  const callKey = runKey ? `${runKey}#${attempt}` : null;
  const [proposedGot, setProposedGot] = useState<{ key: string; s: Proposed } | null>(null);
  const [wait, setWait] = useState<{ key: string; s: number } | null>(null);
  useEffect(() => {
    if (!runKey || !callKey || proposalCache.has(runKey) || !facts || !revenueM || !sic) return;
    const ctrl = new AbortController();
    const started = Date.now();
    let timedOut = false;
    const tick = setInterval(() => setWait({ key: callKey, s: Math.round((Date.now() - started) / 1000) }), 1000);
    const limit = setTimeout(() => {
      timedOut = true;
      ctrl.abort();
    }, PROPOSE_CLIENT_TIMEOUT_MS);
    const q = new URLSearchParams({ cik: filing.cik, name: filing.company, sic, ...(filing.sicDescription ? { sicDescription: filing.sicDescription } : {}), periodEnd: facts.periodEnd, revenueM: String(revenueM) });
    fetch(`/api/peers/propose?${q}`, { signal: ctrl.signal })
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        if (!res.ok) throw new Error(proposeErrorText(res.status, body));
        proposalCache.set(runKey, body as PeerProposal);
        setProposedGot({ key: callKey, s: { status: "ready", proposal: body } });
      })
      .catch((e: Error) => {
        if (e.name === "AbortError" && !timedOut) return;
        setProposedGot({ key: callKey, s: { status: "error", error: timedOut ? CLIENT_TIMEOUT_TEXT : e.message } });
      })
      .finally(() => {
        clearInterval(tick);
        clearTimeout(limit);
      });
    return () => {
      clearInterval(tick);
      clearTimeout(limit);
      ctrl.abort();
    };
  }, [runKey, callKey, facts, revenueM, sic, filing.cik, filing.company, filing.sicDescription]);
  const proposed: Proposed = !sic
    ? { status: "error", error: "No SIC code is on file for this company: peers cannot be proposed by industry. Add peers with the search below (company name or ticker)." }
    : facts && r && !revenueM
      ? { status: "error", error: NO_REVENUE_TEXT }
      : runKey && proposalCache.has(runKey)
        ? { status: "ready", proposal: proposalCache.get(runKey)! }
        : proposedGot && proposedGot.key === callKey
          ? proposedGot.s
          : { status: "loading" };
  const waitedS = wait && wait.key === callKey ? wait.s : 0;
  const retryProposal = () => {
    if (runKey) proposalCache.delete(runKey);
    setAttempt((n) => n + 1);
  };
  const proposal = proposed.status === "ready" ? proposed.proposal : null;

  // ② The list in force.
  const state = useMemo(() => peersState(ex.journal, proposal?.peers ?? [], proposal?.bench ?? []), [ex.journal, proposal]);

  // ③ The market inputs every column shares (step 5's, as validated).
  const a = roic.state?.assumptions;
  const market: Market | null = useMemo(
    () => (a && a.riskFree !== null && a.erp !== null ? { riskFree: a.riskFree, erp: a.erp, source: `${roic.defaults?.meta.riskFree.calc ?? "risk-free rate from step 5"}; ERP ${(a.erp * 100).toFixed(2)}% (${roic.defaults?.meta.erp.pill ?? "step 5"})` } : null),
    [a, roic.defaults],
  );

  // ④ Basic figures, one call at a time: the company first, then the peers in list order.
  const self = useMemo(() => ({ cik: Number(filing.cik), accession: filing.accession, doc: filing.doc, sic, name: filing.company, ticker: filing.ticker || null }), [filing, sic]);
  const wanted = useMemo(() => [self, ...state.peers.map((p) => ({ cik: p.cik, accession: p.accession, doc: p.doc, sic: p.sic, name: p.name, ticker: p.ticker }))].map((w) => ({ ...w, key: figuresQuery(w, market) })), [self, state.peers, market]);
  // Candidates the analyst looks at in the drawer (live preview), after the list.
  const [previewing, setPreviewing] = useState<PeerRef[]>([]);
  const queue = useMemo(() => [...wanted, ...previewing.map((p) => ({ key: figuresQuery({ cik: p.cik, accession: p.accession, doc: p.doc, sic: p.sic, name: p.name, ticker: p.ticker }, market) }))], [wanted, previewing, market]);
  // Results live in state (reactive); the module cache warms a remount.
  const [got, setGot] = useState<Record<string, FiguresState>>(() => Object.fromEntries(figuresCache));
  const has = (key: string) => key in got || figuresCache.has(key);
  // Wait for step 5, so the shared market inputs are in every query.
  const next = roic.ready ? queue.find((w) => !has(w.key)) : undefined;
  const nextKey = next?.key ?? null;
  const busy = useRef<string | null>(null);
  useEffect(() => {
    if (!nextKey || busy.current) return;
    const key = nextKey;
    busy.current = key;
    const done = (f: FiguresState) => {
      figuresCache.set(key, f);
      busy.current = null;
      setGot((g) => ({ ...g, [key]: f }));
    };
    fetch(`/api/peers/figures?${key}`)
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        done(res.ok ? { status: "ready", figures: body as BenchFigures } : { status: "error", error: body.error ?? `Figures failed (${res.status})` });
      })
      .catch((e: Error) => done({ status: "error", error: e.message }));
  }, [nextKey]);
  const figuresOf = (key: string): FiguresState => got[key] ?? figuresCache.get(key) ?? { status: "loading" };
  const basic = figuresOf(wanted[0].key);
  const peerFigs = state.peers.map((p, i) => ({ peer: p, f: figuresOf(wanted[i + 1].key) }));
  const loaded = wanted.filter((w) => has(w.key)).length;

  // ⑤ The company's economic column, from steps 4 and 5 of this run.
  const current = r?.current ?? null;
  const economic = useMemo((): BenchFigures | null => {
    if (!current || !facts || !roic.figures) return null;
    const { ratios, wacc, ee } = roic.figures;
    return benchFigures("economic", { cik: Number(filing.cik), name: filing.company, ticker: filing.ticker || null, filingUrl: null }, facts, current, ratios.economic.current, wacc, ee, { notes: ["Steps 2–5 of this run: footnote items extracted, classified and validated; the step-4 and step-5 assumptions as journaled."] });
  }, [current, facts, roic.figures, filing.cik, filing.company, filing.ticker]);

  const usable = peerFigs.filter((x) => x.f.status === "ready" && !x.f.figures.nm).length;
  const open = [
    ...(proposed.status === "loading" ? ["Proposing peers"] : []),
    ...(loaded < wanted.length ? [`Computing figures (${loaded} of ${wanted.length})`] : []),
    ...(proposed.status !== "loading" && loaded === wanted.length && usable === 0 ? ["At least one peer whose balance sheet ties out"] : []),
  ];

  const [lastAction, setLastAction] = useState<PeersAction | null>(null);
  const input = () => ({ proposed: proposal?.peers ?? [], bench: proposal?.bench ?? [], runCik: Number(filing.cik) });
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

  return {
    proposed,
    /** The waiting line while the proposal runs (with the time elapsed). */
    waitText: proposeWaitText(waitedS),
    /** Ask the server again (after an error). */
    retryProposal,
    proposal,
    state,
    /** The run's own company: never a peer of itself. */
    runCik: self.cik,
    market,
    economic,
    basic,
    peerFigs,
    progress: { loaded, total: wanted.length },
    usable,
    open,
    lastAction,
    clearLastAction: () => setLastAction(null),
    /** The basic figures of any company (a candidate in the drawer), fetched on demand. */
    figuresFor: (p: PeerRef): FiguresState => figuresOf(figuresQuery({ cik: p.cik, accession: p.accession, doc: p.doc, sic: p.sic, name: p.name, ticker: p.ticker }, market)),
    /** Fetch a candidate's figures for the drawer's preview (queued after the list). */
    preview: (p: PeerRef) => setPreviewing((xs) => (xs.some((x) => x.cik === p.cik && x.accession === p.accession) ? xs : [...xs, p])),
    exclude: (p: PeerRef, reason: string) => guard(() => excludePeerEntry(ex.journal, p, { ...input(), reason }), "Excluded"),
    add: (p: PeerRef, reason: string) => guard(() => addPeerEntry(ex.journal, p, { ...input(), reason }), "Added"),
    replace: (out: PeerRef, p: PeerRef, reason: string) => guard(() => replacePeerEntry(ex.journal, out, p, { ...input(), reason }), "Replaced"),
    reset: (reason: string) => guard(() => resetPeersEntry(ex.journal, { ...input(), reason }), "Step 6 reset"),
    confirm: (note?: string) =>
      guard(() => {
        const snapshot: Record<string, number> = { peers: state.peers.length, peersWithFigures: usable };
        if (economic?.roic.ok) snapshot.ROIC = economic.roic.value;
        if (basic.status === "ready" && basic.figures.roic.ok) snapshot.basicROIC = basic.figures.roic.value;
        return confirmPeersEntry(ex.journal, snapshot, { ...input(), reason: note, open });
      }, "Step 6 confirmed"),
    reopen: (reason: string) => guard(() => reopenPeersEntry(ex.journal, reason, input()), "Decision changed"),
    undo: (): string | null => {
      const e = undoPeersEntry(ex.journal, input());
      if (!e) return "Too late to undo: change it again instead.";
      ex.appendJournal(e);
      setLastAction(null);
      return null;
    },
    history: (cik: number) => state.history.filter(({ entry: e }) => e.peer?.cik === cik || e.peer?.replaces?.cik === cik || e.decision === "reset_step"),
  };
}

export type Peers = ReturnType<typeof usePeers>;

/** A company found by ticker, as a peer candidate: its 10-K closest to the run's year-end (within 12 months). */
export async function candidateByTicker(ticker: string, periodEnd: string): Promise<PeerRef> {
  const lookup = await fetchCompany(ticker);
  const filing = tenKFor({ cik: lookup.cik, name: lookup.name, ticker: lookup.ticker, sic: lookup.sic ?? null, sicDescription: lookup.sicDescription ?? null, tenKs: lookup.filings }, periodEnd);
  if (!filing) throw new Error(`${lookup.name} has no 10-K for a fiscal year ending within 12 months of ${periodEnd}.`);
  return {
    cik: lookup.cik,
    name: lookup.name,
    ticker: lookup.ticker,
    sic: lookup.sic ?? null,
    accession: filing.accessionNumber,
    doc: filing.primaryDocument,
    reportDate: filing.reportDate,
    by: "analyst",
    why: [`Found by search: SIC ${lookup.sic ?? "—"}${lookup.sicDescription ? ` (${lookup.sicDescription})` : ""}; 10-K for the fiscal year ended ${filing.reportDate}.`],
    proposal: null,
  };
}

/** A company picked in the "Add a peer" search, as a peer candidate (same lookup as by ticker). */
export const candidateFor = (s: CompanySuggestion, periodEnd: string) => candidateByTicker(s.ticker, periodEnd);
