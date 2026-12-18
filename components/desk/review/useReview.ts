// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
"use client";

import { useEffect, useRef, useState } from "react";
import { BACKOFF, backoffDelay } from "@/lib/ai/backoff";
import type { ExtractedItem } from "@/lib/ai/verify";
import { changeEntry, regenerateClassification, resetClassifications, thresholdEntry, thresholdOf } from "@/lib/classify/decisions";
import type { Treatment } from "@/lib/ai/prompts/classify";
import type { ClassValue } from "@/lib/classify/rules";
import type { Classification } from "@/lib/classify/verify";
import { currentItem, decideEntry, resetEntry } from "@/lib/decisions";
import { DecisionError, type JournalEntry } from "@/lib/journal";
import { acceptBothEntries, bulkAcceptEntries, rejectItemEntries, reopenItemEntries, reviewState, stepFourUnlocked, undoItemEntries, type ReviewState } from "@/lib/review";
import type { Extraction } from "../extract/useExtraction";

export interface ReviewRow {
  /** The AI proposal as stored. */
  proposal: ExtractedItem;
  /** The item as it stands (status and amount folded from the journal). */
  item: ExtractedItem;
  c: Classification | null;
  state: ReviewState;
  /** The amount was edited after the item was classified. */
  stale: boolean;
  error?: string;
}

/** The latest decision, for the 10 s "Undo" toast: every entry it wrote (both parts, several items after "Confirm all"). */
export interface ReviewAction {
  itemIds: string[];
  entryIds: string[];
  label: string;
  word: string;
  at: number;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * One review per item on the desk. After a reading, every item the analyst
 * has not rejected is classified (one call per item, one after another,
 * waiting on rate limits) without a second click; then the analyst decides
 * on both parts together. Decisions are two journal entries per item
 * (tools "2-extract" and "3-classify"), folded by lib/review.ts.
 */
export function useReview(ex: Extraction, filing: { cik: string; accession: string; doc: string }) {
  const [running, setRunning] = useState(false);
  const [busy, setBusy] = useState<{ id: string; part: "extraction" | "classification" } | null>(null);
  const [waitUntil, setWaitUntil] = useState<number | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [lastAction, setLastAction] = useState<ReviewAction | null>(null);
  // Armed by a reading (or an extraction regenerate) in this session: classify what it found, automatically.
  const [armed, setArmed] = useState(false);
  const stop = useRef(false);

  const threshold = thresholdOf(ex.journal);
  const rows: ReviewRow[] = ex.proposals.map((proposal) => {
    const c = ex.classifications[proposal.id] ?? null;
    const item = currentItem(proposal, ex.journal);
    return {
      proposal,
      item,
      c,
      state: reviewState(proposal, c, ex.journal, threshold, ex.explanations[proposal.id]),
      stale: !!c && c.amountM !== item.amountM,
      error: errors[proposal.id],
    };
  });
  const row = (id: string) => rows.find((r) => r.proposal.id === id) ?? null;
  const pendingRows = rows.filter((r) => r.state.status === "classifying" && !r.error);

  /** One classify call, retried with backoff on rate limits; an error message or the classification. */
  const call = async (item: ExtractedItem, regenerate: boolean): Promise<{ c: Classification; cached: boolean } | string> => {
    for (let attempt = 1; attempt <= BACKOFF.attempts; attempt++) {
      const res = await fetch("/api/ai/classify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...filing,
          regenerate,
          item: {
            id: item.id,
            label: item.label,
            category: item.category,
            amountAsPrinted: item.amountAsPrinted,
            unit: item.unit,
            amountM: item.amountM,
            negative: item.negative,
            quote: item.quote,
            blockIndex: item.blockIndex,
            page: item.page,
            proposedAdjustment: item.proposedAdjustment ?? null,
          },
        }),
      }).catch((e: Error) => ({ ok: false, status: 0, json: async () => ({ error: e.message }) }) as unknown as Response);
      const body = await res.json().catch(() => ({}));
      if (res.ok) return { c: body.classification as Classification, cached: !!body.cached };
      if (res.status === 429 && attempt < BACKOFF.attempts) {
        const wait = backoffDelay(attempt, body.retryAfterMs ?? null);
        setWaitUntil(Date.now() + wait);
        await sleep(wait);
        setWaitUntil(null);
        continue;
      }
      return body.error ?? `HTTP ${res.status}`;
    }
    return "The models stayed rate-limited: try again in a minute.";
  };

  /** Classify every item not rejected that has no classification yet (or whose last try failed). */
  const classifyAll = async (retryFailed = true) => {
    if (running) return;
    stop.current = false;
    setArmed(false);
    setRunning(true);
    try {
      for (const r of rows.filter((x) => x.state.status === "classifying" && (retryFailed || !x.error))) {
        if (stop.current) break;
        setBusy({ id: r.proposal.id, part: "classification" });
        const out = await call(r.item, false);
        if (typeof out === "string") setErrors((e) => ({ ...e, [r.proposal.id]: out }));
        else {
          setErrors((e) => {
            const next = { ...e };
            delete next[r.proposal.id];
            return next;
          });
          ex.setClassification(out.c, { usage: out.cached ? undefined : out.c.usage });
        }
      }
    } finally {
      setBusy(null);
      setRunning(false);
    }
  };

  // A reading in this session ended: classify what it found, without a second click.
  if (ex.running && !armed) setArmed(true);
  const go = armed && !ex.running && !running && pendingRows.length > 0;
  const classifyRef = useRef(classifyAll);
  useEffect(() => {
    classifyRef.current = classifyAll;
  });
  useEffect(() => {
    if (go) void classifyRef.current(false);
  }, [go]);
  if (armed && !ex.running && !running && pendingRows.length === 0) setArmed(false);

  /** Run a decision; the error message to show, or null. */
  const guard = (fn: () => JournalEntry[], remember?: { label: string; word: string }): string | null => {
    try {
      const entries = fn();
      if (!entries.length) return "Too late to undo: use “Change decision” instead.";
      ex.appendJournal(...entries);
      if (remember) setLastAction({ itemIds: [...new Set(entries.map((e) => e.itemId))], entryIds: entries.map((e) => e.id), at: Date.parse(entries[0].at), ...remember });
      return null;
    } catch (e) {
      if (e instanceof DecisionError) return e.message;
      throw e;
    }
  };
  const on = (id: string, fn: (r: ReviewRow) => JournalEntry[], word: string) => {
    const r = row(id);
    return r ? guard(() => fn(r), { label: r.item.label, word }) : null;
  };

  return {
    rows,
    threshold,
    /** Items waiting for their classification. */
    pending: pendingRows.length,
    /** Items whose review is not finished. */
    open: rows.filter((r) => !r.state.decided).length,
    unlocked: stepFourUnlocked(rows.map((r) => r.state)),
    running,
    /** A reading just ended and its classification is about to start (no second click). */
    queued: armed && !ex.running && !running && pendingRows.length > 0,
    busy,
    waitUntil,
    lastAction,
    clearLastAction: () => setLastAction(null),
    classifyAll: () => classifyAll(true),
    stop: () => (stop.current = true),
    /** A reading or regenerate in this session: classify the new items automatically. */
    arm: () => setArmed(true),

    acceptBoth: (id: string, reason?: string) => on(id, (r) => acceptBothEntries(r.proposal, r.c, ex.journal, { reason }), "Accepted"),
    reject: (id: string, reason?: string) => on(id, (r) => rejectItemEntries(r.proposal, ex.journal, { reason }), "Rejected"),
    editAmount: (id: string, newAmountM: number, reason: string) =>
      on(id, (r) => [decideEntry(r.proposal, ex.journal, "modify", { reason, newAmountM })], "Amount edited"),
    changeClassification: (id: string, value: ClassValue, reason: string) =>
      on(id, (r) => [changeEntry(r.item, r.c, ex.journal, value, { reason })], "Classification changed"),
    /**
     * Settle an open item with one treatment, from step 4's ghost step: the same entries as
     * the review panel (the extraction accepted if still open; the classification confirmed,
     * or changed when the treatment is not the AI's). A reason is required.
     */
    settleAs: (id: string, treatment: Treatment, reason: string) =>
      on(
        id,
        (r) => {
          if (!reason.trim()) throw new DecisionError("Say briefly why you settle it this way.");
          if (!r.c) throw new DecisionError("The classification is not ready yet.");
          if (treatment === r.c.treatment) return acceptBothEntries(r.proposal, r.c, ex.journal, { reason });
          const out: JournalEntry[] = r.state.extract.decided ? [] : [decideEntry(r.proposal, ex.journal, "accept", { reason })];
          const adjusts = treatment === "add back to operating income" || treatment === "remove from operating income";
          const value: ClassValue = { operating: r.c.operating, recurring: adjusts ? "non-recurring" : r.c.recurring, treatment };
          out.push(changeEntry({ ...r.item, status: "validated" }, r.c, [...ex.journal, ...out], value, { reason }));
          return out;
        },
        "Settled",
      ),
    reopen: (id: string, reason: string) => on(id, (r) => reopenItemEntries(r.proposal, r.c, ex.journal, reason), "Decision changed"),
    confirmAll: (reviewed: boolean) => {
      try {
        const entries = bulkAcceptEntries(rows.map((r) => ({ item: r.proposal, c: r.c, state: r.state })), ex.journal, { reviewed });
        const ids = [...new Set(entries.map((e) => e.itemId))];
        ex.appendJournal(...entries);
        setLastAction({ itemIds: ids, entryIds: entries.map((e) => e.id), at: Date.parse(entries[0].at), label: `${ids.length} item${ids.length === 1 ? "" : "s"}`, word: "Accepted" });
        return null;
      } catch (e) {
        if (e instanceof DecisionError) return e.message;
        throw e;
      }
    },
    /** Undo the last action (both parts, every item of a "Confirm all"), within 10 s. */
    undo: (action: ReviewAction) => {
      const out: JournalEntry[] = [];
      for (const id of action.itemIds) {
        const r = row(id);
        if (r) out.push(...undoItemEntries(r.proposal, r.c, [...ex.journal, ...out], action.entryIds));
      }
      const err = guard(() => out);
      if (!err) setLastAction(null);
      return err;
    },

    /** Ask the model again for the classification (an undecided one). */
    regenerateClassification: async (id: string): Promise<string | null> => {
      const r = row(id);
      if (!r) return null;
      if (r.state.classify.decided) return "Change the decision first: a confirmed classification is not regenerated.";
      setBusy({ id, part: "classification" });
      try {
        const out = await call(r.item, true);
        if (typeof out === "string") return out;
        ex.setClassification(out.c, { usage: out.cached ? undefined : out.c.usage, entries: [regenerateClassification(r.item, r.c)] });
        return null;
      } finally {
        setBusy(null);
      }
    },
    /** Ask the model again for the extraction; a new item is then classified automatically. */
    regenerateExtraction: async (id: string): Promise<string | null> => {
      setBusy({ id, part: "extraction" });
      try {
        const err = await ex.regenerate(id);
        if (!err) setArmed(true);
        return err;
      } finally {
        setBusy(null);
      }
    },

    setThreshold: (n: number) => guard(() => [thresholdEntry(n)]),
    /** Every item back to the AI proposal, both parts; the history stays in the journal. */
    resetAll: () => {
      ex.appendJournal(resetEntry({ promptVersion: ex.plan?.promptVersion ?? "", chunkTokens: ex.chunkTokens ?? 60000 }), resetClassifications());
      setLastAction(null);
    },
  };
}

export type Review = ReturnType<typeof useReview>;
