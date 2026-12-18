// Step 7 test runs: each fixture as the desk holds it after step 4 — the filing's face structure and
// printed statements, the rule proposals, and (for the demo runs) the items settled in steps 2–3.
import { readFileSync } from "node:fs";
import aaplRun from "./fixtures/demo-runs-v4/aapl-fy2024.json";
import nvdaRun from "./fixtures/demo-runs-v4/nvda-fy2015.json";
import symcRun from "./fixtures/demo-runs-v4/symc-fy2015.json";
import { analystRun } from "./demoRuns";
import type { ChecksInput } from "../lib/checks/runChecks";
import { settledRowsFrom } from "../lib/finance/adjustments";
import type { FactSet } from "../lib/finance/facts";
import type { PrintedInput } from "../lib/finance/printedLines";
import { computeReformulation } from "../lib/finance/reformulation";
import type { FaceSet } from "../lib/filing/faceStatements";
import type { JournalEntry } from "../lib/journal";
import { REFERENCE_ASSUMPTIONS, reformulateState } from "../lib/reformulate/decisions";
import { openLines, proposalsFor, toConfirm, withProposals, withoutLineChoices } from "../lib/reformulate/lineProposals";
import type { StoredRun } from "../lib/runFile";

const read = <T,>(p: string): T | undefined => {
  try {
    return JSON.parse(readFileSync(p, "utf8")) as T;
  } catch {
    return undefined;
  }
};

const RUNS: Record<string, unknown> = { "nvda-fy2015": nvdaRun, "symc-fy2015": symcRun, "aapl-fy2024": aaplRun };
export const SIC: Record<string, string> = { "nvda-fy2015": "3674", "symc-fy2015": "7372", "aapl-fy2024": "3571", "sbux-fy2024": "5810", "ptc-fy2024": "7372", "abnb-fy2023": "7389", "alcy-fy2025": "6770", "jpm-fy2025": "6021", "o-fy2025": "6798" };

/** The run's checks input; `journal` adds the analyst's step-4 entries on top of the demo run's. */
export function checksRun(n: string, opts: { journal?: JournalEntry[]; run?: StoredRun } = {}): ChecksInput & { run: StoredRun | null } {
  const facts = read<FactSet>(`test/fixtures/xbrl/${n}.json`)!;
  const printed = read<PrintedInput>(`test/fixtures/statements/${n}.json`);
  const face = read<FaceSet>(`test/fixtures/face/${n}.json`);
  const input = printed ? { ...printed, ...(face ? { face } : {}) } : undefined;
  const run = opts.run ?? (RUNS[n] ? analystRun(RUNS[n]) : null);
  const journal = [...(run?.journal ?? []), ...(opts.journal ?? [])];
  const rows = run ? settledRowsFrom({ ...run, journal }) : [];
  const st = reformulateState(journal, REFERENCE_ASSUMPTIONS);
  const first = computeReformulation(facts, rows, st.assumptions, withoutLineChoices(st.choices), input);
  const proposals = proposalsFor(openLines(first), {}, st.choices);
  const r = computeReformulation(facts, rows, st.assumptions, withProposals(st.choices, proposals), input);
  return { sic: SIC[n], facts, r, rows, journal, pending: toConfirm(proposals, st.choices), run };
}
