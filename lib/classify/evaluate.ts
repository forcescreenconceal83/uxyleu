// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
// Man + Machine on the classifier: each hand-labelled item (data/testset/)
// is matched to the AI's item by its quote, then scored three ways per
// model: the AI alone (its own answer), AI + code rules (what the desk
// proposes) and AI + analyst (the confirmed classification). Every
// disagreement is listed. Also, labels or not: how items were confirmed
// (one by one or in bulk) and the model's confidence against what the
// analyst changed (calibration). Pure, unit-tested.

import type { ExtractedItem } from "../ai/verify";
import { normalize } from "../ai/verify";
import type { ClassificationValue, JournalEntry } from "../journal";
import type { TestsetFile, TestsetItem } from "../testset/schema";
import { itemState } from "../decisions";
import { reviewState } from "../review";
import { classifyState, thresholdOf } from "./decisions";
import type { Classification } from "./verify";

export const FIELDS = ["operating", "recurring", "treatment"] as const;
export type Field = (typeof FIELDS)[number];

export interface EvalRun {
  accession: string;
  company: string;
  /** The AI proposals as stored (statuses are folded from the journal here). */
  items: ExtractedItem[];
  classifications: Record<string, Classification>;
  journal: JournalEntry[];
}

/** Correct answers per field, and all three at once, out of n. */
export interface Score {
  n: number;
  operating: number;
  recurring: number;
  treatment: number;
  all: number;
}

export interface Disagreement {
  accession: string;
  company: string;
  item: string;
  model: string;
  field: Field;
  expected: string;
  ai: string;
  withRules: string;
  /** The analyst's confirmed answer; null while not confirmed. */
  final: string | null;
  labeller: string;
  justification: string;
}

export interface ModelScore {
  model: string;
  aiAlone: Score;
  withRules: Score;
  /** Confirmed items only. */
  final: Score;
  /** Errors of the AI + rules proposal that the analyst fixed, and correct proposals the analyst changed to a wrong answer. */
  fixedByAnalyst: number;
  brokenByAnalyst: number;
}

export interface ConfirmationCounts {
  oneByOne: number;
  bulk: number;
  /** Confirmed with the analyst's own classification. */
  changed: number;
  open: number;
}

export interface ClassifierEvaluation {
  labelled: number;
  matched: number;
  /** Labels with no AI item or no classification in the runs. */
  unmatched: { accession: string; item: string; why: "no item" | "not classified" }[];
  models: ModelScore[];
  disagreements: Disagreement[];
}

const zero = (): Score => ({ n: 0, operating: 0, recurring: 0, treatment: 0, all: 0 });

function add(score: Score, got: ClassificationValue, expected: TestsetItem) {
  score.n++;
  let all = true;
  for (const f of FIELDS) {
    if (got[f] === expected[f]) score[f]++;
    else all = false;
  }
  if (all) score.all++;
}

const same = (a: ClassificationValue, e: TestsetItem) => FIELDS.every((f) => a[f] === e[f]);

/** The run's item for a label: same quote (normalised, either contains the other), else same amount on the same page. */
export function matchItem(label: TestsetItem, items: ExtractedItem[]): ExtractedItem | null {
  const q = normalize(label.quote);
  const byQuote = items.filter((i) => {
    const iq = normalize(i.quote);
    return iq.includes(q) || q.includes(iq);
  });
  const near = (i: ExtractedItem) => label.amountM === undefined || label.amountM === null || (i.amountM !== null && Math.abs(i.amountM - label.amountM) <= 0.15);
  return byQuote.find(near) ?? byQuote[0] ?? items.find((i) => label.amountM != null && near(i) && i.page === label.page) ?? null;
}

export function evaluateClassifier(runs: EvalRun[], sets: TestsetFile[]): ClassifierEvaluation {
  const models = new Map<string, ModelScore>();
  const disagreements: Disagreement[] = [];
  const unmatched: ClassifierEvaluation["unmatched"] = [];
  let labelled = 0;
  let matched = 0;

  for (const set of sets) {
    const run = runs.find((r) => r.accession === set.filing.accession);
    for (const label of set.items) {
      labelled++;
      // Every item the analyst has not rejected was classified (one review of both parts).
      const accepted = run?.items.filter((i) => itemState(i, run.journal).status !== "rejected") ?? [];
      const item = matchItem(label, accepted);
      const c = item ? run!.classifications[item.id] : undefined;
      if (!item || !c) {
        unmatched.push({ accession: set.filing.accession, item: label.item, why: item ? "not classified" : "no item" });
        continue;
      }
      matched++;
      const model = `${c.provider}/${c.model}`;
      const m = models.get(model) ?? { model, aiAlone: zero(), withRules: zero(), final: zero(), fixedByAnalyst: 0, brokenByAnalyst: 0 };
      models.set(model, m);
      const state = classifyState(item.id, c, run!.journal);
      add(m.aiAlone, c.ai, label);
      add(m.withRules, c, label);
      const final = state.decided ? state.value : null;
      if (final) {
        add(m.final, final, label);
        if (!same(c, label) && same(final, label)) m.fixedByAnalyst++;
        if (same(c, label) && !same(final, label)) m.brokenByAnalyst++;
      }
      for (const f of FIELDS) {
        if (c.ai[f] === label[f] && c[f] === label[f] && (!final || final[f] === label[f])) continue;
        disagreements.push({
          accession: set.filing.accession,
          company: run!.company,
          item: label.item,
          model,
          field: f,
          expected: label[f],
          ai: c.ai[f],
          withRules: c[f],
          final: final ? final[f] : null,
          labeller: label.labeller,
          justification: label.justification,
        });
      }
    }
  }
  return { labelled, matched, unmatched, models: [...models.values()], disagreements };
}

/** The analyst's amount differs from the AI's (the first journal snapshot holds the AI's amount). */
function amountEdited(item: ExtractedItem, journal: JournalEntry[]): boolean {
  const ai = journal.find((e) => e.tool !== "3-classify" && e.itemId === item.id && e.aiProposal)?.aiProposal?.amountM ?? item.amountM;
  return itemState(item, journal).amountM !== ai;
}

/** How the analyst decided the run's items: one by one, in bulk ("Confirm all"), or with a change to either part. */
export function confirmationCounts(run: Omit<EvalRun, "accession" | "company">): ConfirmationCounts {
  const out: ConfirmationCounts = { oneByOne: 0, bulk: 0, changed: 0, open: 0 };
  const threshold = thresholdOf(run.journal);
  for (const item of run.items) {
    const r = reviewState(item, run.classifications[item.id] ?? null, run.journal, threshold);
    if (r.status === "rejected") continue;
    if (!r.decided) out.open++;
    else if (r.classify.changed || amountEdited(item, run.journal)) out.changed++;
    else if (r.bulk) out.bulk++;
    else out.oneByOne++;
  }
  return out;
}

export const CONFIDENCE_BANDS = [
  { label: "below 0.80", min: 0, max: 0.8 },
  { label: "0.80–0.89", min: 0.8, max: 0.9 },
  { label: "0.90–0.94", min: 0.9, max: 0.95 },
  { label: "0.95–1.00", min: 0.95, max: 1.01 },
] as const;

export interface CalibrationRow {
  band: string;
  /** Extractions decided by the analyst, and how many were edited or rejected. */
  extraction: { decided: number; changed: number };
  /** Classifications decided, and how many the analyst changed. */
  classification: { decided: number; changed: number };
}

/**
 * The model's self-reported confidence against what the analyst did:
 * a calibrated model's high-confidence answers are rarely changed. Only
 * decided parts count; bulk confirmations count as decided unchanged.
 */
export function calibration(runs: Omit<EvalRun, "accession" | "company">[]): CalibrationRow[] {
  const rows: CalibrationRow[] = CONFIDENCE_BANDS.map((b) => ({ band: b.label, extraction: { decided: 0, changed: 0 }, classification: { decided: 0, changed: 0 } }));
  const band = (x: number) => rows[CONFIDENCE_BANDS.findIndex((b) => x >= b.min && x < b.max)];
  for (const run of runs) {
    for (const item of run.items) {
      const ex = itemState(item, run.journal);
      if (ex.decided) {
        const row = band(item.confidence);
        row.extraction.decided++;
        if (ex.status === "rejected" || amountEdited(item, run.journal)) row.extraction.changed++;
      }
      const c = run.classifications[item.id];
      if (!c || ex.status === "rejected") continue;
      const cs = classifyState(item.id, c, run.journal);
      if (cs.decided) {
        const row = band(c.confidence);
        row.classification.decided++;
        if (cs.changed) row.classification.changed++;
      }
    }
  }
  return rows;
}
