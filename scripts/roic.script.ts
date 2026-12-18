// Prints step 5's figures (ratios, WACC build-up, economic earnings) for the reference and demo
// companies from the test fixtures and the market snapshots, offline:
//   npm run demo:roic                       (FRED_RF="2015-01-25=0.0182,..." to pass FRED values read elsewhere)
// NVIDIA and Symantec FY2015 use the reference assumptions of step 4 (lib/reference); Apple FY2024
// the defaults from the filing with the analyst's item decisions (test/fixtures/demo-decisions);
// Starbucks FY2024 the defaults from the filing with no item decided (no demo run).
import "./env";
import { it } from "vitest";
import { analystRun } from "@/test/demoRuns";
import aaplRun from "@/data/demo-runs/aapl-fy2024.json";
import nvdaRun from "@/data/demo-runs/nvda-fy2015.json";
import symcRun from "@/data/demo-runs/symc-fy2015.json";
import aapl from "@/test/fixtures/xbrl/aapl-fy2024.json";
import nvda from "@/test/fixtures/xbrl/nvda-fy2015.json";
import sbux from "@/test/fixtures/xbrl/sbux-fy2024.json";
import symc from "@/test/fixtures/xbrl/symc-fy2015.json";
import floats from "@/test/fixtures/roic/public-float.json";
import { settledRowsFrom } from "@/lib/finance/adjustments";
import type { FactSet } from "@/lib/finance/facts";
import { computeReformulation } from "@/lib/finance/reformulation";
import { referenceAssumptionsFor, reformulateState, REFERENCE_ASSUMPTIONS, type Assumptions } from "@/lib/reformulate/decisions";
import { dataDefaults, type FredRate } from "@/lib/reformulate/defaults";
import { economicEarnings } from "@/lib/roic/economic";
import { publicFloatFrom } from "@/lib/roic/publicFloat";
import { computeRoicRatios, type Ratio, type RatioSet } from "@/lib/roic/ratios";
import { computeWacc, roicDefaults } from "@/lib/roic/wacc";
import { erpFor } from "@/lib/roic/market";
import { changeEntry } from "@/lib/classify/decisions";
import type { ClassValue } from "@/lib/classify/rules";
import { dgs10On } from "@/lib/fred";
import type { StoredRun } from "@/lib/runFile";

/** The presenter settles NVIDIA's open item (inventory provisions, 59.4 M$) as an add-back, as the reference does (lib/finance/reference.test.ts). */
function settleInventory(run: StoredRun): StoredRun {
  const item = run.items.find((i) => i.label.includes("inventory provisions"))!;
  const value: ClassValue = { operating: "operating", recurring: "non-recurring", treatment: "add back to operating income" };
  run.journal.push(changeEntry({ ...item, status: "validated" }, run.classifications![item.id], run.journal, value, { reason: "Distorts gross margin: added back, as the group decided" }));
  return run;
}

const RUNS: { name: string; facts: unknown; run: StoredRun | null; sic: string; reference: string | null }[] = [
  { name: "NVIDIA FY2015", facts: nvda, run: settleInventory(analystRun(nvdaRun)), sic: "3674", reference: "NVDA2015" },
  { name: "Symantec FY2015", facts: symc, run: analystRun(symcRun), sic: "7372", reference: "SYMC2015" },
  { name: "Apple FY2024", facts: aapl, run: analystRun(aaplRun), sic: "3571", reference: null },
  { name: "Starbucks FY2024", facts: sbux, run: null, sic: "5810", reference: null },
];

const fredGiven = Object.fromEntries((process.env.FRED_RF ?? "").split(",").filter(Boolean).map((kv) => kv.split("=")));
const p = (r: Ratio, d = 1) => (r.ok ? `${(r.value * 100).toFixed(d)}%` : `n/m (${r.nm})`);
const x = (r: Ratio, d = 2) => (r.ok ? r.value.toFixed(d) : `n/m (${r.nm})`);
const m = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

function rows(s: RatioSet) {
  const a = s.alternative;
  return {
    "NOPAT M$": m(s.nopatM),
    "NOA M$": m(s.balances.noaM),
    "net debt M$": m(s.balances.netDebtM),
    "equity M$": m(s.balances.equityM),
    "NOPAT margin": p(a.nopatMargin),
    "op. asset turnover": x(a.operatingAssetTurnover),
    ROIC: p(a.roic),
    "financing (after tax) M$": m(s.nfe.financingM),
    "one-off & other (after tax) M$": m(s.nfe.oneOffOtherM),
    [a.netCash ? "return on net financial assets" : "net interest cost"]: p(a.netInterestCost, 2),
    spread: p(a.spread),
    "net financial leverage": x(a.netFinancialLeverage),
    "spread × leverage": p(s.roeTerms.spreadTimesLeverage),
    "− one-off & other / equity": p(s.roeTerms.oneOffOtherOverEquity),
    "ROE (DuPont)": p(s.roeTerms.roe),
    "ROE (NI / equity)": p(s.traditional.roe),
    "identity residual": x(s.roeTerms.residual, 6),
    "net margin": p(s.traditional.netMargin),
    "asset turnover": x(s.traditional.assetTurnover),
    ROA: p(s.traditional.roa),
    "leverage (TA / E)": x(s.traditional.leverage),
  };
}

/** Without a FRED value: the WACC at Damodaran's year-end T-bond rate (the ERP's date), labelled as an illustration, never the default. */
function illustration(a: Parameters<typeof computeWacc>[0], fyEnd: string, current: Parameters<typeof computeWacc>[1]["current"], pf: Parameters<typeof computeWacc>[1]["publicFloat"], betaFile: Parameters<typeof computeWacc>[1]["betaFile"], s: RatioSet) {
  const e = erpFor(fyEnd);
  if (!e?.tbond) return {};
  const w = computeWacc({ ...a, riskFree: e.tbond, costOfDebt: a.costOfDebt ?? e.tbond }, { current, publicFloat: pf, betaFile });
  const ee = economicEarnings(s, w.wacc);
  return { "ILLUSTRATION (not the default): Rf = Damodaran T-bond rate": `${(e.tbond * 100).toFixed(2)}% at ${e.asOf} → Ke ${w.calc.costOfEquity}; WACC ${w.calc.wacc}; economic earnings ${ee.value.ok ? m(ee.value.value) : "n/m"} M$` };
}

it("roic", async () => {
  for (const c of RUNS) {
    const facts = c.facts as FactSet;
    const settled = c.run ? settledRowsFrom(c.run) : [];
    const probe = computeReformulation(facts, settled, REFERENCE_ASSUMPTIONS);
    let base: Assumptions;
    if (c.reference) base = referenceAssumptionsFor(c.reference);
    else base = dataDefaults({ facts, current: probe.current.statements, prior: probe.prior?.statements ?? null, regime: probe.current.lease.regime.regime, capitalise: !!probe.items.capitalise, fred: null, reclassifiedTaxM: probe.items.reclassifiedTaxM }).assumptions;
    const st = c.run ? reformulateState(c.run.journal, base) : { assumptions: base, choices: [] };
    const r = computeReformulation(facts, settled, st.assumptions, st.choices);
    const ratios = computeRoicRatios(r, facts);
    const pf = publicFloatFrom(floats.find((f) => f.accession === facts.accession)!, facts.accession);
    let fred: FredRate | null = fredGiven[facts.periodEnd] ? { rate: Number(fredGiven[facts.periodEnd]), date: facts.periodEnd } : null;
    if (!fred && process.env.FRED_API_KEY) fred = await dgs10On(facts.periodEnd).catch(() => null);
    const d = roicDefaults({ fyEnd: facts.periodEnd, sic: c.sic, current: r.current, priorStatements: r.prior?.statements ?? null, publicFloat: pf, fred });
    const w = computeWacc(d.assumptions, { current: r.current, publicFloat: pf, betaFile: d.betaFile });
    const ee = economicEarnings(ratios.economic.current, w.wacc);
    console.log(`\n=== ${c.name} (FYE ${facts.periodEnd}) ===`);
    console.log(JSON.stringify({ economic: rows(ratios.economic.current), reported: rows(ratios.reported.current) }, null, 1));
    console.log(JSON.stringify({
      Rf: `${p(w.riskFree, 2)} — ${d.meta.riskFree.pill}: ${d.meta.riskFree.calc}`,
      ERP: `${p(w.erp, 2)} — ${d.meta.erp.calc}`,
      industry: `${d.assumptions.industry ?? "Needs choice"} — ${d.meta.industry.calc}`,
      "βU (cash-corrected)": x(w.unleveredBeta),
      "D (book, incl. leases) M$": m(w.debtM),
      [`E (${d.meta.equityBasis.pill}) M$`]: w.equityValueM === null ? "n/m" : m(w.equityValueM),
      "βL": w.calc.leveredBeta,
      Ke: w.calc.costOfEquity,
      "Kd pre-tax": `${p(w.costOfDebtPreTax, 2)} — ${d.meta.costOfDebt.pill}: ${d.meta.costOfDebt.calc}`,
      "Kd after tax": w.calc.costOfDebtAfterTax,
      weights: w.calc.weights,
      WACC: w.calc.wacc,
      ...(w.riskFree.ok ? {} : illustration(d.assumptions, facts.periodEnd, r.current, pf, d.betaFile, ratios.economic.current)),
      "economic earnings M$": ee.value.ok ? `(${p(ee.roic)} − ${p(ee.wacc, 2)}) × ${m(ee.noaM)} = ${m(ee.value.value)}` : `n/m (${ee.value.nm})`,
    }, null, 1));
  }
});
