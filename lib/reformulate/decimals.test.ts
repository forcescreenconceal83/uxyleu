// No amount on step 4 shows more than one decimal (584.0, 129.5; never 584.000
// or 129.528). Rates may show two ("3.32%"); XBRL conversion evidence keeps the
// filed figure ("129,528 thousand $ → 129.5 M$"), which has no decimal point.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { FactSet } from "../finance/facts";
import type { PrintedInput } from "../finance/printedLines";
import { computeReformulation } from "../finance/reformulation";
import { assumptionBoxes } from "./boxes";
import { REFERENCE_ASSUMPTIONS, formatAssumption } from "./decisions";
import { dataDefaults } from "./defaults";
import { openLines, proposalsFor, withProposals } from "./lineProposals";
import { balanceTable, capitalScene, earningsScene, earningsTable } from "./scene";

/** An amount with two or more decimals that is not a rate. */
const LONG = /\d\.\d{2,}(?!\d*\s*%)/;

function strings(n: string): string[] {
  const facts = JSON.parse(readFileSync(`test/fixtures/xbrl/${n}.json`, "utf8")) as FactSet;
  const printed = JSON.parse(readFileSync(`test/fixtures/statements/${n}.json`, "utf8")) as PrintedInput;
  const probe = computeReformulation(facts, [], REFERENCE_ASSUMPTIONS, [], printed);
  const d = dataDefaults({ facts, current: probe.current.statements, prior: probe.prior?.statements ?? null, regime: probe.current.lease.regime.regime, capitalise: false, fred: null });
  const first = computeReformulation(facts, [], d.assumptions, [], printed);
  const choices = withProposals([], proposalsFor(openLines(first), {}));
  const r = computeReformulation(facts, [], d.assumptions, choices, printed);
  const out: string[] = [...r.blocking, ...r.issues.map((i) => i.text)];
  for (const p of [r.current, r.prior]) {
    if (!p) continue;
    const t = earningsTable(p, r.items, []);
    out.push(...t.rows.flatMap((x) => [x.label, x.note ?? ""]));
    const sc = earningsScene(p, t, []);
    out.push(sc.caption, sc.tax.label, sc.tax.reportedLabel, ...sc.cards.map((c) => c.name));
    const b = balanceTable(p);
    out.push(...b.rows.flatMap((x) => [x.label, x.note ?? ""]), ...b.financing.flatMap((f) => [f.label, f.note ?? ""]));
    const cs = capitalScene(p, null);
    out.push(cs.negativeEquityNote, cs.netDebtWords, ...cs.unclassified.map((u) => u.label));
    if (p.provisionalTax) out.push(p.provisionalTax.calc);
    const st = p.statements;
    const lines = [...st.sections.flatMap((s) => [...s.lines, ...(s.residual ? [s.residual] : [])]), st.revenue, st.operatingIncome, st.pretax, st.tax, st.netIncome, st.equity, ...st.nonop, ...st.afterTax];
    out.push(...lines.flatMap((l) => [l.note ?? "", l.source?.conversion ?? ""]));
  }
  for (const box of assumptionBoxes(r, d.assumptions, d, new Set(), {})) out.push(box.value, box.sub ?? "", box.line, box.pill);
  for (const m of Object.values(d.meta)) out.push(m!.calc, m!.why);
  out.push(formatAssumption("leaseSchedule", [76.741, 66.242, 34.07, 26.793, 9.988, 27.477]));
  return out;
}

describe("one decimal for every amount on step 4", () => {
  for (const n of ["nvda-fy2015", "symc-fy2015", "aapl-fy2024", "sbux-fy2024", "abnb-fy2023", "ptc-fy2024"]) {
    it(n, () => {
      expect(strings(n).filter((s) => LONG.test(s))).toEqual([]);
    });
  }
});
