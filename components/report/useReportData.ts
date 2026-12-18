"use client";

import { useMemo, useState } from "react";
import { DecisionError, type JournalEntry } from "@/lib/journal";
import { assumptionBoxes } from "@/lib/reformulate/boxes";
import { confidenceFor, confidenceInput } from "@/lib/report/confidence";
import { neutralBandEntry, neutralBandRevertEntry, reportResetEntry, reportState, reportUndoEntry, signOffBlockers, signOffEntry, signOffStatus } from "@/lib/report/decisions";
import { buildReport, type ReportPeers } from "@/lib/report/model";
import { ratingFor, ratingInput } from "@/lib/report/rating";
import { highRoicSentence, roicBoxes, waccTable } from "@/lib/roic/scene";
import { shortName } from "@/lib/reformulate/story";
import type { FilingText as FilingTextData } from "@/lib/run";
import { useChecks } from "../desk/checks/useChecks";
import type { Extraction } from "../desk/extract/useExtraction";
import { useReformulation } from "../desk/reformulate/useReformulation";
import type { Review } from "../desk/review/useReview";
import { useRoic } from "../desk/roic/useRoic";
import { useEps } from "./useEps";

export interface ReportFilingArg {
  cik: string;
  accession: string;
  company: string;
  fiscalYear: string;
  ticker: string;
  doc: string;
  sic: string | null | undefined;
}

export interface ReportAction {
  entryId: string;
  word: string;
  label: string;
  at: number;
}

/**
 * Step 8, shared by the desk view and the report page: the figures of steps 4, 5 and 7 as the
 * desk computes them (the same hooks, no model call), the rating and the analysis confidence on
 * them, the report model, and the step-8 decisions folded from the journal (tool 8-report).
 */
export function useReportData(ex: Extraction, rv: Review, filing: ReportFilingArg, doc: FilingTextData | null, opts: { peers?: ReportPeers | null } = {}) {
  const rf = useReformulation(ex, rv, filing, doc);
  const roic = useRoic(ex, rf, filing, filing.sic);
  const result = rf.result;
  const figures = roic.figures;
  const company = shortName(filing.company, filing.ticker);
  const roicInput = useMemo(() => (figures && result ? { ratios: figures.ratios, wacc: figures.wacc, open: roic.open, highRoic: highRoicSentence(company, result.current, figures.ratios.economic.current) } : null), [figures, roic.open, result, company]);
  const ch = useChecks(ex, rv, rf, filing.sic, roicInput);
  const [now] = useState(() => new Date());
  const [lastAction, setLastAction] = useState<ReportAction | null>(null);

  const journal = ex.journal;
  const rep = useMemo(() => reportState(journal), [journal]);
  const signOff = useMemo(() => signOffStatus(journal), [journal]);
  const eps = useEps(filing.cik, filing.accession, result?.current.end ?? null, result?.prior?.end ?? null);
  // The EPS object comes from the hook's cache: stable across renders once loaded.
  const epsValue = eps.status === "ready" ? eps.value : undefined;
  const ri = useMemo(() => (figures && result && epsValue !== undefined ? ratingInput(figures.ratios, figures.wacc.wacc, { eps: epsValue, statements: result.current.statements }) : null), [figures, result, epsValue]);
  const rating = useMemo(() => (ri ? ratingFor(ri, { neutralBand: rep.neutralBand }) : null), [ri, rep.neutralBand]);
  const confidence = useMemo(
    () => (ri && rating && result && ch.ready ? confidenceFor(confidenceInput({ reviews: rv.rows.map((r) => ({ label: r.item.label, decided: r.state.decided, bulk: r.state.bulk })), journal, checkRows: ch.state.rows, provisionalTax: result.current.provisionalTax, rating })) : null),
    [ri, rating, result, ch.ready, ch.state.rows, rv.rows, journal],
  );
  const story = rf.story;
  const d = roic.defaults;
  const st = roic.state;
  const model = useMemo(() => {
    if (!result || !figures || !rating || !confidence || !story || !d || !st || !ch.ready) return null;
    return buildReport({
      filing: { company: filing.company, ticker: filing.ticker, cik: filing.cik, accession: filing.accession, doc: filing.doc, fiscalYear: filing.fiscalYear, periodEnd: result.current.end },
      r: result,
      headline: story.headline.sentence,
      items: ex.proposals,
      journal,
      ratios: figures.ratios,
      wacc: figures.wacc,
      ee: figures.ee,
      waccRows: waccTable(figures.wacc, st.assumptions, d, st.edited, roic.reasons),
      roicMeta: d.meta,
      boxes4: assumptionBoxes(result, rf.state.assumptions, rf.defaults, rf.state.edited, rf.reasons),
      boxes5: roicBoxes(figures.wacc, st.assumptions, d, st.edited, roic.reasons, figures.ratios.economic.current),
      checks: ch.state,
      checkSummary: ch.summary.text,
      rating,
      confidence,
      report: rep,
      signOff,
      peers: opts.peers ?? null,
      now,
    });
  }, [result, figures, rating, confidence, story, d, st, ch.ready, ch.state, ch.summary.text, filing, ex.proposals, journal, roic.reasons, rf.state, rf.defaults, rf.reasons, rep, signOff, opts.peers, now]);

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
    ready: !!model,
    error: roic.error ?? rf.error,
    company,
    model,
    rating,
    confidence,
    ratingInput: ri,
    state: rep,
    signOff,
    blockers: signOffBlockers(journal),
    lastAction,
    clearLastAction: () => setLastAction(null),
    /** The rating with another neutral band, nothing saved (the drawer's live preview). */
    preview: (u: number) => (ri ? ratingFor(ri, { neutralBand: u }) : null),
    setBand: (to: number, reason: string) => guard(() => neutralBandEntry(journal, to, { reason }), "Rule changed"),
    revert: (reason: string) => guard(() => neutralBandRevertEntry(journal, { reason }), "Reverted"),
    reset: (reason: string) => guard(() => reportResetEntry(journal, { reason }), "Step 8 reset"),
    sign: (name: string, reviewed: boolean, comment: string) => guard(() => signOffEntry(journal, { name, reviewed, comment, rating: rating?.word ?? "Not rated" }), "Signed off"),
    history: () => rep.history.filter(({ entry: e }) => e.decision !== "sign_off"),
    undo: (): string | null => {
      const e = reportUndoEntry(journal);
      if (!e) return "Too late to undo: change it again instead.";
      ex.appendJournal(e);
      setLastAction(null);
      return null;
    },
  };
}

export type ReportData = ReturnType<typeof useReportData>;
