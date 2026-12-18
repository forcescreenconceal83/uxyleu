// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
// The demo runs as the tests use them: data/demo-runs leaves every item outside the group's
// reference set open (no decision is made by script), so the tests that need those items settled
// apply them here as an analyst's decisions (test/fixtures/demo-decisions, one file per run).
import aapl from "./fixtures/demo-decisions/aapl-fy2024.json";
import nvda from "./fixtures/demo-decisions/nvda-fy2015.json";
import symc from "./fixtures/demo-decisions/symc-fy2015.json";
import type { JournalEntry } from "../lib/journal";
import type { RunFile, StoredRun } from "../lib/runFile";

const BY_ACCESSION: Record<string, unknown[]> = { "0000320193-24-000123": aapl, "0001045810-15-000036": nvda, "0000849399-15-000007": symc };

/** The demo run as filed (only the reference items decided). */
export const demoRun = (f: unknown) => structuredClone((f as RunFile).run) as StoredRun;

/** The demo run with the other items decided too, in time order, as the tests before this change had them. */
export function analystRun(f: unknown): StoredRun {
  const file = f as RunFile;
  const run = demoRun(f);
  const extra = (BY_ACCESSION[file.filing.accession] ?? []) as JournalEntry[];
  run.journal = [...run.journal, ...structuredClone(extra)].sort((a, b) => a.at.localeCompare(b.at));
  return run;
}
