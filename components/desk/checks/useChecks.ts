// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
"use client";

import { useMemo, useState } from "react";
import {
  checksState,
  confirmCheckEntry,
  confirmChecksEntry,
  reopenChecksEntry,
  resetChecksEntry,
  revertCheckEntry,
  sendBackEntry,
  undoChecksEntry,
} from "@/lib/checks/decisions";
import { runChecks, summarize, type RoicCheckInput } from "@/lib/checks/runChecks";
import type { Check } from "@/lib/checks/types";
import { DecisionError, type JournalEntry } from "@/lib/journal";
import type { ToolId } from "@/lib/workflow";
import type { Extraction } from "../extract/useExtraction";
import type { Reformulate } from "../reformulate/useReformulation";
import type { Review } from "../review/useReview";

export interface ChecksAction {
  entryId: string;
  word: string;
  label: string;
  at: number;
}

/**
 * Step 7 on the desk: the checks code runs over step 4 as it stands (no model
 * call), and the analyst's decisions folded from the journal (tool 7-checks).
 * Every decision needs a reason and can be undone for 10 s.
 */
export function useChecks(ex: Extraction, rv: Review, rf: Reformulate, sic: string | null | undefined, roic?: RoicCheckInput | null) {
  const r = rf.result;
  const facts = rf.facts.status === "ready" ? rf.facts.facts : null;
  const checks = useMemo((): Check[] => (r && facts ? runChecks({ sic, facts, r, rows: rv.rows, journal: ex.journal, pending: rf.pending, ...(roic ? { roic } : {}) }) : []), [r, facts, sic, rv.rows, ex.journal, rf.pending, roic]);
  const state = useMemo(() => checksState(ex.journal, checks), [ex.journal, checks]);
  const [lastAction, setLastAction] = useState<ChecksAction | null>(null);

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
    ready: !!r && !!facts,
    checks,
    summary: summarize(checks),
    state,
    lastAction,
    clearLastAction: () => setLastAction(null),
    confirmCheck: (c: Check, reason: string) => guard(() => confirmCheckEntry(ex.journal, c, { reason, checks }), "Confirmed"),
    sendBack: (c: Check, step: ToolId, reason: string) => guard(() => sendBackEntry(ex.journal, c, step, { reason }), `Sent to step ${step}`),
    revert: (c: Check, reason: string) => guard(() => revertCheckEntry(ex.journal, c, { reason }), "Withdrawn"),
    reset: (reason: string) => guard(() => resetChecksEntry(ex.journal, checks, { reason }), "Step 7 reset"),
    confirm: (note?: string) => guard(() => confirmChecksEntry(ex.journal, checks, { reason: note }), "Checks confirmed"),
    reopen: (reason: string) => guard(() => reopenChecksEntry(ex.journal, checks, reason), "Decision changed"),
    undo: (): string | null => {
      const e = undoChecksEntry(ex.journal, checks);
      if (!e) return "Too late to undo: change it again instead.";
      ex.appendJournal(e);
      setLastAction(null);
      return null;
    },
  };
}

export type ChecksHook = ReturnType<typeof useChecks>;
