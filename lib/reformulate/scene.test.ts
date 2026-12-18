// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it } from "vitest";
import { analystRun } from "../../test/demoRuns";
import aaplRun from "../../test/fixtures/demo-runs-v4/aapl-fy2024.json";
import nvdaRun from "../../test/fixtures/demo-runs-v4/nvda-fy2015.json";
import symcRun from "../../test/fixtures/demo-runs-v4/symc-fy2015.json";
import aapl from "../../test/fixtures/xbrl/aapl-fy2024.json";
import nvda from "../../test/fixtures/xbrl/nvda-fy2015.json";
import symc from "../../test/fixtures/xbrl/symc-fy2015.json";
import { changeEntry } from "../classify/decisions";
import { settledRowsFrom, type Adjustment, type ItemAdjustments } from "../finance/adjustments";
import { findFact, type FactSet } from "../finance/facts";
import { computeNopat } from "../finance/nopat";
import { computeReformulation, type PeriodResult } from "../finance/reformulation";
import type { StoredRun } from "../runFile";
import { REFERENCE_ASSUMPTIONS, reformulateState, type Assumptions } from "./decisions";
import { MAX_CARDS, balanceTable, capitalScene, earningsCaption, earningsTable, sceneCards, sensitivityWords, taxBreakdown, type Cells, type EarningsTable } from "./scene";
import { headline, openItems, type OpenItem } from "./story";

// The demo runs with the items outside the reference set decided as an analyst would (test/demoRuns.ts).
const runOf = analystRun;
function settle(run: StoredRun) {
  const item = run.items.find((i) => i.label.includes("inventory provisions"))!;
  run.journal.push(changeEntry({ ...item, status: "validated" }, run.classifications![item.id], run.journal, { operating: "operating", recurring: "non-recurring", treatment: "add back to operating income" }, { reason: "test" }));
  return run;
}
function build(run: StoredRun, facts: unknown, over: Partial<Assumptions> = {}) {
  const st = reformulateState(run.journal, REFERENCE_ASSUMPTIONS);
  const rows = settledRowsFrom(run);
  const assumptions = { ...st.assumptions, ...over };
  const r = computeReformulation(facts as FactSet, rows, assumptions, st.choices);
  const s = { facts: facts as FactSet, rows, assumptions, choices: st.choices, r };
  const open = openItems(s);
  const sources = rows.filter((x) => open.some((o) => o.id === x.proposal.id)).map((x) => ({ ...x.item, id: x.proposal.id }));
  return { r, open, s, table: earningsTable(r.current, r.items, open, sources) };
}

/** Every row adds across (r + a = d) and every column adds down to the subtotal and NOPAT rows. */
function expectAddsUp(t: EarningsTable) {
  const tenth = (x: number | null) => Math.round((x ?? 0) * 10);
  for (const row of t.rows) if (row.show.r !== null && row.show.d !== null && row.show.a !== null) expect(tenth(row.show.r) + tenth(row.show.a), row.label).toBe(tenth(row.show.d));
  const at = (k: string) => t.rows.findIndex((r) => r.kind === k);
  const sumCol = (from: number, to: number, c: keyof Cells) => t.rows.slice(from, to).reduce((s, r) => s + tenth(r.show[c]), 0);
  const sub = t.rows[at("subtotal")];
  for (const c of ["r", "a", "d"] as const) {
    expect(sumCol(0, at("subtotal"), c), `pre-tax ${c}`).toBe(tenth(sub.show[c]));
    expect(sumCol(at("subtotal"), at("nopat"), c), `NOPAT ${c}`).toBe(tenth(t.rows[at("nopat")].show[c]));
  }
}

describe("tax breakdown", () => {
  it("on reported income + on the adjustments − tax items = operating taxes, for any rate", () => {
    for (const [run, facts, over] of [
      [runOf(nvdaRun), nvda, {}],
      [settle(runOf(nvdaRun)), nvda, {}],
      [runOf(nvdaRun), nvda, { taxMode: "statutory" as const }],
      [settle(runOf(nvdaRun)), nvda, { taxRate: 0.3 }],
      [runOf(aaplRun), aapl, {}],
      [runOf(aaplRun), aapl, { taxMode: "statutory" as const }],
    ] as const) {
      const { r } = build(run, facts, over);
      const t = taxBreakdown(r.current);
      expect(t.onReportedM - t.taxItemsM + t.onAdjustmentsM).toBeCloseTo(r.current.nopat.operatingTaxesM, 9);
    }
  });

  it("NVIDIA effective rate: 124.9 on reported income, −0.1 on the adjustments (open); +9.6 once added back", () => {
    const open = taxBreakdown(build(runOf(nvdaRun), nvda).r.current);
    expect(open.plain).toBe(true);
    expect(open.onReportedM).toBeCloseTo(124.93, 2);
    expect(open.onAdjustmentsM).toBeCloseTo(-0.14, 2);
    const settled = taxBreakdown(build(settle(runOf(nvdaRun)), nvda).r.current);
    expect(settled.onAdjustmentsM).toBeCloseTo(9.64, 2);
    expect(settled.totalM).toBeCloseTo(134.57, 2);
    expect(taxBreakdown(build(runOf(nvdaRun), nvda, { taxMode: "statutory" }).r.current).reportedLabel).toMatch(/^reported tax 124\.2 \+ 35\.0% × \(interest − other income/);
  });
});

describe("chapter ① table", () => {
  it("NVIDIA with 59.4 open: before-items 823.2, subtotal 759.0 | −0.9 | 758.1 with a Rounding row, tax −124.9 | +0.1 | −124.8, NOPAT 634.1 | −0.8 | 633.3", () => {
    const { table } = build(runOf(nvdaRun), nvda);
    const row = (k: string) => table.rows.find((r) => r.kind === k || r.id === k)!;
    // 759.0 without the five adjusted/open items (817.6) and the 3dfx litigation kept as reported (−5.6): 823.2.
    expect(row("before").show).toEqual({ r: 823.2, a: null, d: 823.2 });
    expect(row("rounding").show).toEqual({ r: 0, a: -0.1, d: -0.1 });
    expect(row("subtotal").show).toEqual({ r: 759, a: -0.9, d: 758.1 });
    expect(row("tax").show).toEqual({ r: -124.9, a: 0.1, d: -124.8 });
    expect(row("nopat").show).toEqual({ r: 634.1, a: -0.8, d: 633.3 });
    expect(table.rows.filter((r) => r.kind === "item").map((r) => [r.short, r.show.r, r.show.a, r.show.d])).toEqual([
      ["Inventory sold", 32.4, -32.4, 0],
      ["Gain on sale", 16.5, -16.5, 0],
      ["Acquisition costs", -37.4, 37.4, 0],
    ]);
    expect(row("lease").show).toEqual({ r: -10.7, a: 10.7, d: 0 });
    expect(row("open").show).toEqual({ r: -59.4, a: 0, d: -59.4 });
    expect(table.rows.find((r) => r.kind === "kept")!.show).toEqual({ r: -5.6, a: 0, d: -5.6 });
    expect(table.roundingNote).toBe(true);
    expectAddsUp(table);
  });

  it("the Reported column equals reported operating income; adjusted NOPAT equals NOPAT (unrounded)", () => {
    for (const [run, facts] of [[runOf(nvdaRun), nvda], [settle(runOf(nvdaRun)), nvda], [runOf(aaplRun), aapl], [runOf(symcRun), symc]] as const) {
      const { r, table } = build(run, facts);
      const pre = table.rows.slice(0, table.rows.findIndex((x) => x.kind === "subtotal"));
      expect(pre.reduce((s, x) => s + x.trueR, 0)).toBeCloseTo(r.current.statements.operatingIncome.valueM, 9);
      expect(pre.reduce((s, x) => s + x.trueD, 0)).toBeCloseTo(r.current.nopat.adjustedOperatingIncomeM, 9);
      const nopat = table.rows.find((x) => x.kind === "nopat")!;
      const taxRows = table.rows.filter((x) => x.kind === "tax" || x.kind === "taxItem");
      expect(r.current.nopat.adjustedOperatingIncomeM + taxRows.reduce((s, x) => s + x.trueD, 0)).toBeCloseTo(nopat.trueD, 9);
      expect(nopat.trueD).toBeCloseTo(r.current.nopat.topDownM, 9);
      expectAddsUp(table);
    }
  });

  it("NVIDIA settled and at the statutory rate: still adds up", () => {
    const settled = build(settle(runOf(nvdaRun)), nvda).table;
    expect(settled.rows.find((r) => r.kind === "nopat")!.show.d).toBe(683);
    // The tax row matches the tax card (−134.6); the 0.1 goes to a Rounding row before NOPAT.
    expect(settled.rows.find((r) => r.kind === "tax")!.show.d).toBe(-134.6);
    expect(settled.rows.find((r) => r.id === "rounding2")!.show).toEqual({ r: 0, a: 0.1, d: 0.1 });
    expectAddsUp(settled);
    expectAddsUp(build(runOf(nvdaRun), nvda, { taxMode: "statutory" }).table);
    expectAddsUp(build(settle(runOf(nvdaRun)), nvda, { taxRate: 0.21 }).table);
  });

  it("Apple: the State Aid tax item is a row in the tax section, not a pre-tax card; the ASC 842 lease interest is a code card", () => {
    const { r, table } = build(runOf(aaplRun), aapl);
    expect(table.rows.find((r) => r.kind === "taxItem")!.show.d).toBe(10200);
    // At the reference lease rate (5.07%) × the average operating-lease liability avg(11,534; 11,818).
    const lease = table.rows.find((r) => r.kind === "lease")!;
    expect(lease).toMatchObject({ label: "Lease interest inside rent", note: "5.07% × avg lease liability 11,676.0", by: "code" });
    expect(lease.trueR).toBeCloseTo(-0.0507 * 11676, 6);
    expect(r.current.lease).toMatchObject({ capitalised: false, pv: null });
    expect(sceneCards(table).map((c) => [c.name, c.by])).toEqual([["Lease interest", "code"]]);
  });
});

describe("captions", () => {
  it("NVIDIA open: the adjustments nearly cancel out; the one decision adds +59.4 / +49.6", () => {
    const { r, open, table } = build(runOf(nvdaRun), nvda);
    expect(earningsCaption(r.current, table, open)).toBe("Before the inventory-provisions decision, the adjustments nearly cancel out (less than 1 M$ before tax). That one decision adds +59.4 before tax, +49.6 after tax.");
  });
  it("NVIDIA settled: the adjustments add, in the figures shown", () => {
    const { r, open, table } = build(settle(runOf(nvdaRun)), nvda);
    expect(table.appliedAdjShown).toBe(58.6);
    expect(earningsCaption(r.current, table, open)).toBe("The adjustments add +58.6 before tax (+48.9 after tax).");
  });
  it("Apple: no pre-tax adjustment; the tax item in B$", () => {
    const { r, open, table } = build(runOf(aaplRun), aapl);
    // The only pre-tax change is the ASC 842 lease interest (reference lease rate 5.07%).
    expect(earningsCaption(r.current, table, open)).toBe("The adjustments add +592.0 before tax (+498.3 after tax). One-off tax items of 10.2 B$ are taken out of the tax, not out of operating income.");
    expect(headline(build(runOf(aaplRun), aapl).s, "Apple").sentence).toBe("Apple's business earned 104.2 B$ after tax on 38.9 B$ of operating capital.");
  });
});

describe("chapter ② table and scene", () => {
  it("reported total = equity, reclassification total = net debt, economic total = NOA; rows and columns add", () => {
    for (const [run, facts] of [[settle(runOf(nvdaRun)), nvda], [runOf(aaplRun), aapl], [runOf(symcRun), symc]] as const) {
      const { r } = build(run, facts);
      const t = balanceTable(r.current);
      const total = t.rows.find((x) => x.kind === "total")!;
      expect(total.trueR).toBeCloseTo(r.current.bs.equityM, 6);
      expect(total.trueD).toBeCloseTo(r.current.bs.noaM, 9);
      expect(total.show.a).toBeCloseTo(Math.round(r.current.bs.noaM * 10) / 10 - Math.round(total.trueR * 10) / 10, 9);
      const tenth = (x: number | null) => Math.round((x ?? 0) * 10);
      for (const row of t.rows) expect(tenth(row.show.r) + tenth(row.show.a), row.label).toBe(tenth(row.show.d));
      for (const c of ["r", "a", "d"] as const) expect(t.rows.filter((x) => x.kind !== "total").reduce((s, x) => s + tenth(x.show[c]), 0)).toBe(tenth(total.show[c]));
      expect(t.financing.filter((x) => x.kind !== "total").reduce((s, x) => s + tenth(x.show), 0)).toBe(tenth(t.financing.at(-1)!.show));
      expect(t.ok).toBe(true);
    }
  });
  it("NVIDIA: total assets as filed (us-gaap:Assets 7,201.368 → 7,201.4); leases on both sides; net debt in words", () => {
    const { r } = build(settle(runOf(nvdaRun)), nvda);
    const filed = findFact(nvda as FactSet, "Assets", "current", "instant")!.valueM;
    const sc = capitalScene(r.current, filed);
    expect(sc.totalAssetsM).toBe(7201.368);
    expect(sc.leaseM).toBeCloseTo(211.65, 2);
    expect(sc.netDebtWords).toBe("more cash than debt");
    expect(sc.leaseSentence).toMatch(/^Before 2019/);
    expect(balanceTable(r.current).rows.find((x) => x.id === "cl:accrued")!.note).toMatch(/3\.4 moved to debt/);
    expect(capitalScene(build(runOf(aaplRun), aapl).r.current, null).leaseSentence).toMatch(/^Since 2019/);
  });
});

describe("sensitivity words", () => {
  it("a near-zero tax sensitivity is written in words", () => {
    expect(sensitivityWords("tax", -0.63, 0, 683, "NVIDIA", "x")).toBe("Barely changes NOPAT (−0.6): only the adjustments use this rate; the tax NVIDIA paid stays as filed.");
    expect(sensitivityWords("tax", -8.2, 0, 683, "NVIDIA", "fallback")).toBe("fallback");
  });
});

// ── Synthetic runs: shapes the demo runs don't have ──────────────────────────

interface Fake {
  oi: number;
  tax: number;
  intExp?: number;
  intInc?: number;
  other?: number;
  adjustments?: number[];
  lease?: { pv: number; rate: number };
  R?: number;
}
function fake(f: Fake, open: OpenItem[] = []): { p: PeriodResult; items: ItemAdjustments } {
  const intExp = f.intExp ?? 0;
  const intInc = f.intInc ?? 0;
  const other = f.other ?? 0;
  const pretax = f.oi - intExp + intInc + other;
  const adj = f.adjustments ?? [];
  const A = adj.reduce((s, x) => s + x, 0);
  const L = f.lease ? f.lease.rate * f.lease.pv : 0;
  const nopat = computeNopat({ operatingIncomeM: f.oi, interestExpenseM: intExp, interestIncomeM: intInc, otherNonopM: other, pretaxM: pretax, taxM: f.tax, netIncomeM: pretax - f.tax, afterTaxItemsM: 0, adjustmentsM: A, reclassifiedTaxM: f.R ?? 0, leaseInterestM: L, nonOperatingOut: true, taxMode: "effective", statutoryRate: 0.21, taxRateOverride: null });
  const applied = adj.map(
    (s, i) =>
      ({ itemId: `i${i}`, label: `Item number ${i}`, category: s < 0 ? "gain_loss_sale" : "restructuring", amountM: Math.abs(s), treatment: s < 0 ? "remove from operating income" : "add back to operating income", kind: "operating", signedM: s, decidedBy: "AI, confirmed by the analyst", amountEdited: false, row: { item: { label: `Item number ${i}`, quote: "q", blockIndex: 1, sectionId: "note-1", page: "1", category: "other", negative: false, amountM: Math.abs(s) } } }) as unknown as Adjustment,
  );
  const items = { applied, notApplied: [], operatingM: A, reclassifiedTaxM: f.R ?? 0, capitalise: null } as ItemAdjustments;
  const p = {
    period: "current",
    end: "2025-12-31",
    statements: { operatingIncome: { valueM: f.oi }, tax: { valueM: f.tax }, statutoryRate: { value: 0.21 } },
    lease: f.lease ? { capitalised: true, pv: { pvM: f.lease.pv, rate: f.lease.rate, rows: [], thereafterYears: 3 }, interestM: L, regime: { regime: "asc840" } } : { capitalised: false, pv: null, interestM: 0, regime: { regime: "asc842" } },
    nopat,
    adjustmentsM: A,
    reclassifiedTaxM: f.R ?? 0,
    itemsApplied: true,
  } as unknown as PeriodResult;
  void open;
  return { p, items };
}
const openOf = (id: string, amount: number, base: number): OpenItem => ({
  id,
  label: `Open ${id}`,
  amountM: amount,
  outcomes: [
    { treatment: "add back to operating income", proposedBy: ["extraction"], nopatM: base + amount * 0.8, effectM: amount * 0.8 },
    { treatment: "no adjustment", proposedBy: ["classification"], nopatM: base, effectM: 0 },
  ],
});

describe("synthetic runs", () => {
  it("no adjustments: one plain caption, no card, the table still adds", () => {
    const { p, items } = fake({ oi: 500, tax: 100 });
    const t = earningsTable(p, items, []);
    expect(sceneCards(t)).toEqual([]);
    expect(earningsCaption(p, t, [])).toBe("No footnote adjustments: NOPAT is reported operating income after tax.");
    expectAddsUp(t);
  });

  it("9 adjustments: 7 cards, the smallest folded into 'Other (3 items)'; the table lists all 9", () => {
    const { p, items } = fake({ oi: 1000, tax: 210, adjustments: [50, -40, 30, -20, 10, 3, -2, 1.04, -0.66] });
    const t = earningsTable(p, items, []);
    expect(t.rows.filter((r) => r.kind === "item")).toHaveLength(9);
    const cards = sceneCards(t);
    expect(cards).toHaveLength(MAX_CARDS);
    expect(cards.at(-1)).toMatchObject({ id: "other", name: "Other (3 items)" });
    expect(cards.at(-1)!.amountM).toBeCloseTo(-2 + 1.04 - 0.66, 9);
    expect(cards.at(-1)!.members).toHaveLength(3);
    expectAddsUp(t);
  });

  it("only negative adjustments: 'remove', red-ish cards, signs kept", () => {
    const { p, items } = fake({ oi: 800, tax: 160, adjustments: [-30, -12.34] });
    const t = earningsTable(p, items, []);
    expect(sceneCards(t).every((c) => !c.raises && c.amountM < 0)).toBe(true);
    expect(earningsCaption(p, t, [])).toMatch(/^The adjustments remove −42\.3 before tax \(−33\.9 after tax\)\.$/);
    expectAddsUp(t);
  });

  it("two open items: each its own card with buttons; the caption covers both", () => {
    const { p, items } = fake({ oi: 600, tax: 120, adjustments: [25] });
    const base = p.nopat.topDownM;
    const open = [openOf("a", 40, base), openOf("b", 10.55, base)];
    const t = earningsTable(p, items, open, open.map((o) => ({ id: o.id, category: "inventory_writedown", label: o.label, quote: "q", sectionId: "note-2", negative: false, amountM: o.amountM, blockIndex: 2, page: "2" })));
    const cards = sceneCards(t);
    expect(cards.filter((c) => c.open)).toHaveLength(2);
    expect(earningsCaption(p, t, open)).toMatch(/^Before the 2 open decisions, the adjustments add \+25\.0 before tax/);
    expectAddsUp(t);
  });

  it("lease interest: a code card and a row with its formula; none without a schedule", () => {
    const withLease = fake({ oi: 300, tax: 60, lease: { pv: 211.65, rate: 0.0507 } });
    const t = earningsTable(withLease.p, withLease.items, []);
    expect(t.rows.find((r) => r.kind === "lease")).toMatchObject({ note: "5.07% × 211.7", by: "code" });
    expect(sceneCards(t)[0]).toMatchObject({ name: "Lease interest", by: "code", raises: true });
    expectAddsUp(t);
  });

  it("negative operating income and a tax benefit: signs, wording and sums stay right", () => {
    const { p, items } = fake({ oi: -250, tax: -50, adjustments: [80] });
    const t = earningsTable(p, items, []);
    expect(t.rows.find((r) => r.kind === "tax")!.label).toMatch(/^Tax benefit on operations/);
    expect(taxBreakdown(p).label).toMatch(/^Tax benefit/);
    const caption = earningsCaption(p, t, []);
    expect(caption).toMatch(/^The adjustments add \+80\.0 before tax/);
    expect(caption).toMatch(/Operations made a loss, so the tax line is a benefit: NOPAT is the operating loss after the tax it would save\.$/);
    expectAddsUp(t);
  });

  it("large amounts: B$ in the caption above 10,000 M$, M$ in the table", () => {
    const { p, items } = fake({ oi: 120_000, tax: 25_000, adjustments: [15_432.1] });
    const t = earningsTable(p, items, []);
    expect(t.rows.find((r) => r.kind === "item")!.show.a).toBe(15432.1);
    expect(earningsCaption(p, t, [])).toMatch(/add \+15,432\.1 before tax/);
    expectAddsUp(t);
  });
});
