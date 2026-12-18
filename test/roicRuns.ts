// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
// Step 5 on the demo runs and fixtures, as the tests use it: NVIDIA and Symantec FY2015 with the
// reference assumptions of step 4 (NVIDIA's open inventory item settled as an add-back, as the
// presenter does), Apple FY2024 and Starbucks FY2024 with the defaults from the filing.
import abnbRun from "../data/demo-runs/abnb-fy2023.json";
import aaplRun from "./fixtures/demo-runs-v4/aapl-fy2024.json";
import nvdaRun from "./fixtures/demo-runs-v4/nvda-fy2015.json";
import symcRun from "./fixtures/demo-runs-v4/symc-fy2015.json";
import aapl from "./fixtures/xbrl/aapl-fy2024.json";
import abnb from "./fixtures/xbrl/abnb-fy2023.json";
import nvda from "./fixtures/xbrl/nvda-fy2015.json";
import sbux from "./fixtures/xbrl/sbux-fy2024.json";
import symc from "./fixtures/xbrl/symc-fy2015.json";
import floats from "./fixtures/roic/public-float.json";
import { analystRun } from "./demoRuns";
import { changeEntry } from "../lib/classify/decisions";
import type { ClassValue } from "../lib/classify/rules";
import { settledRowsFrom } from "../lib/finance/adjustments";
import type { FactSet } from "../lib/finance/facts";
import { computeReformulation } from "../lib/finance/reformulation";
import { REFERENCE_ASSUMPTIONS, referenceAssumptionsFor, reformulateState, type Assumptions } from "../lib/reformulate/decisions";
import { dataDefaults } from "../lib/reformulate/defaults";
import { roicState } from "../lib/roic/decisions";
import { economicEarnings } from "../lib/roic/economic";
import { publicFloatFrom } from "../lib/roic/publicFloat";
import { computeRoicRatios } from "../lib/roic/ratios";
import { computeWacc, roicDefaults } from "../lib/roic/wacc";
import type { JournalEntry } from "../lib/journal";
import type { StoredRun } from "../lib/runFile";

export function settleInventory(run: StoredRun): StoredRun {
  const item = run.items.find((i) => i.label.includes("inventory provisions"))!;
  const value: ClassValue = { operating: "operating", recurring: "non-recurring", treatment: "add back to operating income" };
  run.journal.push(changeEntry({ ...item, status: "validated" }, run.classifications![item.id], run.journal, value, { reason: "Distorts gross margin: added back, as the group decided" }));
  return run;
}

const RUNS = {
  NVDA: { facts: nvda, run: () => settleInventory(analystRun(nvdaRun)), sic: "3674", ref: "NVDA2015", company: "NVIDIA" },
  SYMC: { facts: symc, run: () => analystRun(symcRun), sic: "7372", ref: "SYMC2015", company: "Symantec" },
  AAPL: { facts: aapl, run: () => analystRun(aaplRun), sic: "3571", ref: null, company: "Apple" },
  SBUX: { facts: sbux, run: () => null, sic: "5810", ref: null, company: "Starbucks" },
  // Airbnb FY2023 (step 8's demo runs): no public-float fixture, so the WACC weights use book equity.
  ABNB: { facts: abnb, run: () => analystRun(abnbRun), sic: "7370", ref: null, company: "Airbnb" },
} as const;

export type RoicKey = keyof typeof RUNS;

/** Everything step 5 computes for one company; `journal` adds step-5 entries; `sic` overrides the company's. */
export function roicOf(key: RoicKey, opts: { journal?: JournalEntry[]; sic?: string | null } = {}) {
  const c = RUNS[key];
  const facts = c.facts as unknown as FactSet;
  const run = c.run();
  const rows = run ? settledRowsFrom(run) : [];
  const probe = computeReformulation(facts, rows, REFERENCE_ASSUMPTIONS);
  const base: Assumptions = c.ref ? referenceAssumptionsFor(c.ref) : dataDefaults({ facts, current: probe.current.statements, prior: probe.prior?.statements ?? null, regime: probe.current.lease.regime.regime, capitalise: !!probe.items.capitalise, fred: null, reclassifiedTaxM: probe.items.reclassifiedTaxM }).assumptions;
  const st = run ? reformulateState(run.journal, base) : { assumptions: base, choices: [] };
  const r = computeReformulation(facts, rows, st.assumptions, st.choices);
  const float = (floats as { accession: string }[]).find((f) => f.accession === facts.accession);
  const pf = float ? publicFloatFrom(float as never, facts.accession) : null;
  const d = roicDefaults({ fyEnd: facts.periodEnd, sic: opts.sic === undefined ? c.sic : opts.sic, current: r.current, priorStatements: r.prior?.statements ?? null, publicFloat: pf, fred: null });
  const state = roicState(opts.journal ?? [], d.assumptions);
  const ratios = computeRoicRatios(r, facts, state.assumptions.balanceBasis);
  const wacc = computeWacc(state.assumptions, { current: r.current, publicFloat: pf, betaFile: d.betaFile });
  const ee = economicEarnings(ratios.economic.current, wacc.wacc);
  return { company: c.company, facts, r, pf, d, state, ratios, wacc, ee };
}
