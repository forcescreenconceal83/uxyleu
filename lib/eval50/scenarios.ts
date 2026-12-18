// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
// Evaluation on 50 filings: the item scenarios step 4 is computed under when no
// analyst is present (docs/evaluation-50.md). They exist in memory only: the
// stored run keeps an empty journal, and nothing here writes a decision. Pure.
//
// - reported: no item is applied (step 4's "basic" reformulation gives the same).
// - aiOnly: every item with an amount, as if accepted, with the model's own
//   classification (Classification.ai, before code rules). An item the
//   classifier never saw (its quote was not found) takes the extraction's
//   proposed adjustment.
// - rulesAll: only items whose quote code found, with the classification in
//   force after the code rules (lease, tax, below operating income; the
//   recurrence rule changes nothing but queues). Items in "To decide" are
//   applied as proposed.
// - rulesQueueOut: as rulesAll, but items in "To decide" are left out.
// The two rules scenarios bracket what the analyst's decisions can change.

import type { ProposedAdjustment } from "../ai/prompts/current";
import type { Treatment } from "../ai/prompts/classify";
import type { SettledRow } from "../finance/adjustments";
import type { ClassValue } from "../classify/rules";
import type { Classification } from "../classify/verify";

export const SCENARIOS = ["reported", "aiOnly", "rulesAll", "rulesQueueOut"] as const;
export type Scenario = (typeof SCENARIOS)[number];

export const SCENARIO_LABEL: Record<Scenario, string> = {
  reported: "Reported (no item adjustments)",
  aiOnly: "AI only",
  rulesAll: "AI + code rules, To-decide applied",
  rulesQueueOut: "AI + code rules, To-decide left out",
};

const FROM_EXTRACTION: Record<ProposedAdjustment, Treatment> = {
  "add back to operating income": "add back to operating income",
  "remove from operating income": "remove from operating income",
  "capitalise as asset and debt": "capitalise as asset and debt (pre-ASC 842)",
  "already on balance sheet – no adjustment": "already on balance sheet – no adjustment",
  "reclassify out of income tax": "reclassify (e.g. tax, not operating)",
  "no adjustment": "no adjustment",
};

/**
 * The extraction's adjustment as a treatment. Step 4 reads only the treatment, so operating and
 * recurring are placeholders here; they are never reported as the AI's answer.
 */
export function valueFromExtraction(adj: ProposedAdjustment | undefined): ClassValue | null {
  if (!adj) return null;
  return { operating: "operating", recurring: "non-recurring", treatment: FROM_EXTRACTION[adj] };
}

const valueOf = (c: Classification): ClassValue => ({ operating: c.operating, recurring: c.recurring, treatment: c.treatment });

/** The row as if the analyst had accepted both parts with `value` (no journal entry is made). */
function accepted(r: SettledRow, value: ClassValue, c: Classification | null): SettledRow {
  return {
    ...r,
    c,
    state: { ...r.state, status: "accepted", decided: true, bulk: false, classify: { ...r.state.classify, value, decided: true, changed: false, bulk: false } },
  };
}

/** The rows step 4 is computed with under `scenario`, from the run's rows folded with an empty journal. */
export function scenarioRows(rows: SettledRow[], scenario: Scenario): SettledRow[] {
  if (scenario === "reported") return [];
  const out: SettledRow[] = [];
  for (const r of rows) {
    if (r.item.amountM === null) continue;
    if (scenario === "aiOnly") {
      // The model's answer alone: no rule, no recurrence flag.
      const c = r.c ? { ...r.c, ...r.c.ai, rule: null, recurrence: null } : null;
      const value = r.c ? r.c.ai : valueFromExtraction(r.proposal.proposedAdjustment);
      if (value) out.push(accepted(r, value, c));
      continue;
    }
    if (r.item.blockIndex === null || !r.c) continue;
    if (scenario === "rulesQueueOut" && r.state.status === "to_decide") continue;
    out.push(accepted(r, valueOf(r.c), r.c));
  }
  return out;
}
