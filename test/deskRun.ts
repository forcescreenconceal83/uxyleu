// free signals: https://194-242-56-10.sslip.io/m/gh
// Step 4 for a run as the desk computes it: the data-driven defaults (lib/reformulate/defaults.ts),
// the analyst's step-4 entries folded over them, the line proposals applied (scripts/nopat.script.ts).
import { settledRowsFrom } from "../lib/finance/adjustments";
import type { PrintedInput } from "../lib/finance/printedLines";
import type { FactSet } from "../lib/finance/facts";
import { computeReformulation } from "../lib/finance/reformulation";
import { REFERENCE_ASSUMPTIONS, reformulateState } from "../lib/reformulate/decisions";
import { dataDefaults } from "../lib/reformulate/defaults";
import { openLines, proposalsFor, withProposals, withoutLineChoices } from "../lib/reformulate/lineProposals";
import type { StoredRun } from "../lib/runFile";

export function deskRun(facts: FactSet, run: Pick<StoredRun, "items" | "classifications" | "journal" | "explanations"> | null, printed: PrintedInput | undefined) {
  const journal = run?.journal ?? [];
  const rows = run ? settledRowsFrom(run) : [];
  const probe = computeReformulation(facts, rows, REFERENCE_ASSUMPTIONS, reformulateState(journal).choices, printed);
  const d = dataDefaults({ facts, current: probe.current.statements, prior: probe.prior?.statements ?? null, regime: probe.current.lease.regime.regime, capitalise: !!probe.items.capitalise, fred: null, reclassifiedTaxM: probe.items.reclassifiedTaxM });
  const st = reformulateState(journal, d.assumptions);
  const first = computeReformulation(facts, rows, st.assumptions, withoutLineChoices(st.choices), printed);
  const choices = withProposals(st.choices, proposalsFor(openLines(first), {}, st.choices));
  return { rows, st, choices, r: computeReformulation(facts, rows, st.assumptions, choices, printed) };
}
