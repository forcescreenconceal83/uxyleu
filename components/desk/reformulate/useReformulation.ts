// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
"use client";

import { useEffect, useMemo, useState } from "react";
import type { MappingChoice } from "@/lib/finance/mapping";
import { computeReformulation, type Reformulation } from "@/lib/finance/reformulation";
import { DecisionError, type JournalEntry } from "@/lib/journal";
import {
  ASSUMPTION_LABEL,
  REFERENCE_ASSUMPTIONS,
  assumptionEntry,
  bulkConfirmEntry,
  confirmStepEntry,
  historyFor,
  mappingEntry,
  reformulateState,
  reopenStepEntry,
  resetStepEntry,
  revertEntry,
  undoReformulateEntry,
  type AssumptionKey,
  type Assumptions,
} from "@/lib/reformulate/decisions";
import { needsAi, openLines, proposalsFor, toConfirm, withProposals, withoutLineChoices, type LineProposal, type OpenLine, type StoredLineProposal } from "@/lib/reformulate/lineProposals";
import { printedStatement } from "@/lib/filing/statementRows";
import type { PrintedInput } from "@/lib/finance/printedLines";
import type { FilingText } from "@/lib/run";
import { dataDefaults, type DataDefaults, type FredRate } from "@/lib/reformulate/defaults";
import { headline, sensitivities, shortName, type Headline, type Sensitivity } from "@/lib/reformulate/story";
import type { Extraction } from "../extract/useExtraction";
import type { Review } from "../review/useReview";
import { useExtensions, useFace, useFacts, useFred, type FactsState } from "./useFacts";
import { taxItemProposals, type TaxItemProposal } from "@/lib/finance/taxItems";
import { xbrlItemId, xbrlTaxItem } from "@/lib/classify/xbrlItem";

/** The data-driven defaults from a first pass (its statements, regime and lease item). */
function defaultsFor(probe: Reformulation | null, facts: FactsState, fred: FredRate | null): DataDefaults | null {
  if (!probe || facts.status !== "ready") return null;
  const cur = probe.current;
  return dataDefaults({ facts: facts.facts, current: cur.statements, prior: probe.prior?.statements ?? null, regime: cur.lease.regime.regime, capitalise: !!probe.items.capitalise, fred, reclassifiedTaxM: probe.items.reclassifiedTaxM });
}

export interface StepAction {
  entryId: string;
  word: string;
  label: string;
  at: number;
}

/**
 * Step 4 on the desk: the facts, the settled items of step 3 and the step-4
 * journal folded into one reformulation (lib/finance, no model call). The
 * journal folds over defaults chosen from the filing itself (lib/reformulate/
 * defaults.ts). Every change is a journal entry with a reason; undo for 10 s.
 */
/** AI line calls in flight (filing|line key), so a re-render never sends the same call twice. */
const MAPLINE_INFLIGHT = new Set<string>();

const SECTION_NAME: Record<string, string> = { ca: "current assets", cl: "current liabilities", nca: "non-current assets", ncl: "non-current liabilities" };

export function useReformulation(ex: Extraction, rv: Review, filing: { cik: string; accession: string; company: string; ticker: string; doc: string }, filingText: FilingText | null) {
  const facts = useFacts(filing.cik, filing.accession);
  const extensions = useExtensions(filing.cik, filing.accession);
  // The filing's own statement structure (inline XBRL, linkbases or the SEC-rendered statements).
  const ends = facts.status === "ready" ? [facts.facts.periodEnd, ...(facts.facts.priorEnd ? [facts.facts.priorEnd] : [])] : null;
  const face = useFace(filing.cik, filing.accession, filing.doc, ends);
  // The balance sheet and income statement as printed: the face lines, with their labels and pages; the text says where items are reported.
  const printed = useMemo((): PrintedInput | undefined => (filingText ? { balance: printedStatement(filingText, "balance"), income: printedStatement(filingText, "income"), extensions, face: face ?? null, text: filingText } : undefined), [filingText, extensions, face]);
  const [lastAction, setLastAction] = useState<StepAction | null>(null);
  const choices = useMemo(() => reformulateState(ex.journal).choices, [ex.journal]);

  // The regime, the lease item and the statements, to choose the defaults (a first pass at fixed values; only its inputs are read).
  const probe = useMemo(() => {
    if (facts.status !== "ready") return null;
    try {
      return computeReformulation(facts.facts, rv.rows, REFERENCE_ASSUMPTIONS, choices, printed);
    } catch {
      return null;
    }
  }, [facts, rv.rows, choices, printed]);
  // The market rate is fetched only when no rate comes from the filing (lease discount rate or implied cost of debt).
  const needsFred = useMemo(() => !!defaultsFor(probe, facts, null)?.wantsFred, [probe, facts]);
  const fred = useFred(facts.status === "ready" ? facts.facts.periodEnd : null, needsFred);
  const defaults = useMemo(() => defaultsFor(probe, facts, fred), [probe, facts, fred]);
  const base = defaults?.assumptions ?? REFERENCE_ASSUMPTIONS;
  const state = useMemo(() => reformulateState(ex.journal, base), [ex.journal, base]);

  type Computed = { result: Reformulation; headline: Headline; sensitivities: Sensitivity[]; open: OpenLine[]; proposals: LineProposal[]; choices: typeof state.choices } | { error: string } | null;
  const stored = ex.lineProposals;
  const computed = useMemo((): Computed => {
    if (facts.status !== "ready" || !defaults) return null;
    try {
      // The lines no tag explains get a proposal (a code rule, else the AI's), applied before the analyst's choices.
      const first = computeReformulation(facts.facts, rv.rows, state.assumptions, withoutLineChoices(state.choices), printed);
      const open = openLines(first);
      const years = { current: facts.facts.periodEnd.slice(0, 4), prior: (facts.facts.priorEnd ?? "").slice(0, 4) };
      const proposals = proposalsFor(open, stored, state.choices, years);
      const choices = withProposals(state.choices, proposals);
      const out = computeReformulation(facts.facts, rv.rows, state.assumptions, choices, printed);
      // What the screen says (templates over these figures, see lib/reformulate/story.ts).
      const story = { facts: facts.facts, rows: rv.rows, assumptions: state.assumptions, choices, r: out, taxFromDefault: !state.edited.has("taxMode") && !state.edited.has("taxRate"), printed };
      return { result: out, headline: headline(story, shortName(filing.company, filing.ticker)), sensitivities: sensitivities(story), open, proposals, choices };
    } catch (e) {
      return { error: (e as Error).message };
    }
  }, [facts, defaults, rv.rows, state, filing.company, filing.ticker, printed, stored]);
  const r = computed && "result" in computed ? computed.result : null;
  const story = computed && "headline" in computed ? { headline: computed.headline, sensitivities: computed.sensitivities } : null;
  const proposals = computed && "proposals" in computed ? computed.proposals : [];
  const open = computed && "open" in computed ? computed.open : [];
  const allChoices = computed && "choices" in computed ? computed.choices : state.choices;
  /** AI or section-default proposals of the current year with no analyst choice: they block the confirmation. */
  const pending = toConfirm(proposals, state.choices);

  // An AI proposal for each current-year printed line no rule classifies, one call at a time (cached on
  // the server). State changes only in the call's callbacks; the calls in flight are kept outside React.
  const [failed, setFailed] = useState<Record<string, string>>({});
  const wanted = needsAi(open, stored).filter((o) => !failed[o.key]);
  const nextAi = wanted[0] ?? null;
  const aiBusy = nextAi && MAPLINE_INFLIGHT.has(`${filing.accession}|${nextAi.key}`) ? nextAi.key : null;
  const aiError = Object.values(failed)[0] ?? null;
  useEffect(() => {
    if (!nextAi || !filing.doc || !nextAi.line.printed) return;
    const o = nextAi;
    const id = `${filing.accession}|${o.key}`;
    if (MAPLINE_INFLIGHT.has(id)) return;
    MAPLINE_INFLIGHT.add(id);
    const pr = o.line.printed!;
    fetch("/api/ai/mapline", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cik: filing.cik, accession: filing.accession, doc: filing.doc, line: { key: o.key, label: pr.label, section: SECTION_NAME[o.section], amountAsPrinted: pr.raw ?? String(o.valueM), unit: pr.scale, blockIndex: pr.blockIndex, page: pr.page, tag: o.tag, parent: o.line.face?.parentLabel ?? null } }),
    })
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
        ex.setLineProposal(body.proposal as StoredLineProposal);
      })
      .catch((e: Error) => setFailed((f) => ({ ...f, [o.key]: `AI proposal for “${o.label}” unavailable: ${e.message}` })))
      .finally(() => MAPLINE_INFLIGHT.delete(id));
  }, [nextAi, filing.cik, filing.accession, filing.doc, ex]);

  /** The reason of the analyst's latest change of each assumption (shown on its box). */
  const reasons = useMemo(() => {
    const out: Partial<Record<AssumptionKey, string>> = {};
    for (const h of state.history) if (!h.undone && h.entry.decision === "set_assumption" && h.entry.assumption) out[h.entry.assumption.key as AssumptionKey] = h.entry.reason ?? "";
    return out;
  }, [state.history]);
  // One-off tax items the XBRL rate reconciliation shows, not yet added as step-3 items (offered while the rate is unusual).
  const itemIds = new Set(rv.rows.map((x) => x.proposal.id));
  const taxProposals: TaxItemProposal[] = r && facts.status === "ready" ? taxItemProposals(facts.facts, "current", r.current.statements.pretax.valueM).filter((p) => !itemIds.has(xbrlItemId(filing.accession, p))) : [];
  // A pre-842 lease with no rate at all: the analyst must enter one before confirming.
  const leaseRateNeeded = !!defaults?.leaseRateNeeded && !state.edited.has("leaseRate");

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
    facts,
    /** The items as settled in steps 2–3. */
    rows: rv.rows,
    error: computed && "error" in computed ? computed.error : facts.status === "error" ? facts.error : null,
    result: r,
    state,
    defaults,
    reasons,
    leaseRateNeeded,
    taxProposals,
    /** Proposals for the lines no standard tag explains (rule or AI), and those still to confirm. */
    proposals,
    pending,
    aiBusy,
    aiError,
    /** The choices in force: proposals, then the analyst's (what the figures use). */
    allChoices,
    /** Confirm one proposal as it stands (journaled, reason required). */
    confirmProposal: (p: LineProposal, label: string, reason: string) => guard(() => mappingEntry(p.choice, label, { reason, confirms: p.by }), "Confirmed"),
    /** "Confirm all AI proposals": one entry, one reason. */
    confirmAll: (reason: string) => guard(() => bulkConfirmEntry(pending.map((p) => p.choice), { reason, allAi: pending.every((p) => p.by === "ai") }), "Proposals confirmed"),
    /** Back to code's proposal or default, at any time; a new entry with a reason. */
    revert: (target: string, label: string, reason: string) => guard(() => revertEntry(ex.journal, target, label, { reason, base }), "Reverted"),
    /** Every step-4 assumption and line back to code's proposals. */
    reset: (reason: string) => guard(() => resetStepEntry(ex.journal, { reason, base }), "Step 4 reset"),
    history: (target: string) => historyFor(state, target),
    /** Add an XBRL tax proposal as a step-3 item (unverified: accepting it in the review needs a note). */
    addTaxItem: (p: TaxItemProposal): string => {
      const { item, classification } = xbrlTaxItem(p, filing.accession);
      ex.addCodeItem(item, classification);
      return item.id;
    },
    story,
    lastAction,
    clearLastAction: () => setLastAction(null),
    setAssumption: <K extends AssumptionKey>(key: K, to: Assumptions[K], reason: string) => guard(() => assumptionEntry(ex.journal, key, to, { reason, base }), `${ASSUMPTION_LABEL[key]} changed`),
    map: (choice: MappingChoice, label: string, reason: string) => guard(() => mappingEntry(choice, label, { reason }), "Mapped"),
    /** Where an item is reported, when the filing does not say: inside operating income (adjusted) or below (already excluded). */
    setLocation: (itemId: string, label: string, where: "inside" | "below", reason: string) => guard(() => mappingEntry({ kind: "location", period: "current", itemId, where }, label, { reason }), where === "inside" ? "Inside operating income" : "Below operating income"),
    confirm: (reason?: string) =>
      guard(() => {
        if (!r) throw new DecisionError("The figures are not ready yet.");
        const c = r.current;
        return confirmStepEntry(ex.journal, { NOPAT: c.nopat.topDownM, NOA: c.bs.noaM, netDebt: c.bs.netDebtM, equity: c.bs.equityM, taxRate: c.nopat.taxRate }, { reason, open: [...r.blocking, ...(leaseRateNeeded ? ["Lease rate: enter a rate"] : []), ...(pending.length ? [`${pending.length} proposal${pending.length === 1 ? "" : "s"} to confirm`] : [])] });
      }, "Step 4 confirmed"),
    reopen: (reason: string) => guard(() => reopenStepEntry(ex.journal, reason), "Decision changed"),
    undo: (): string | null => {
      const e = undoReformulateEntry(ex.journal);
      if (!e) return "Too late to undo: change it again instead.";
      ex.appendJournal(e);
      setLastAction(null);
      return null;
    },
  };
}

export type Reformulate = ReturnType<typeof useReformulation>;
