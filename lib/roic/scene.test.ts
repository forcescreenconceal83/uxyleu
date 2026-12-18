// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it } from "vitest";
import { roicOf } from "../../test/roicRuns";
import { roicAssumptionEntry } from "./decisions";
import { economicEarnings } from "./economic";
import { dupontTable, explainRoicChapter, highRoicSentence, roicBoxes, roicCaption, roicScene, waccTable, type AmountRow } from "./scene";

/** Every row adds across; every column adds down to its total. */
function expectAddsUp(rows: AmountRow[]) {
  const t = (n: number) => Math.round(n * 10) + 0;
  for (const r of rows) expect(t(r.show.r) + t(r.show.a), r.id).toBe(t(r.show.e));
  const total = rows.at(-1)!;
  for (const col of ["r", "a", "e"] as const) expect(rows.slice(0, -1).reduce((s, r) => s + t(r.show[col]), 0), `${total.id} ${col}`).toBe(t(total.show[col]));
}

describe("captions", () => {
  it("NVIDIA FY2015: return above the cost of capital, the economic earnings", () => {
    const { company, ee } = roicOf("NVDA");
    expect(roicCaption(company, ee)).toBe("NVIDIA's business earned 41.6% on its operating capital, 33.3 points above its cost of capital (8.27%): 547.2 M$ of economic earnings.");
  });

  it("below the cost of capital: value destroyed", () => {
    const { company, ratios } = roicOf("NVDA");
    expect(roicCaption(company, economicEarnings(ratios.economic.current, { ok: true, value: 0.5 }))).toBe("NVIDIA's business earned 41.6% on its operating capital, 8.4 points below its cost of capital (50.00%): −138.1 M$ of economic earnings, value destroyed this year.");
  });

  it("no WACC yet: the reason; ROIC n/m: the reason", () => {
    const { company, ratios } = roicOf("NVDA");
    expect(roicCaption(company, economicEarnings(ratios.economic.current, { ok: false, nm: "Needs choice: industry" }))).toBe("NVIDIA's business earned 41.6% on its operating capital. Its cost of capital is not computed yet: Needs choice: industry.");
    const s = { ...ratios.economic.current, alternative: { ...ratios.economic.current.alternative, roic: { ok: false as const, nm: "Net operating assets are zero or negative." } } };
    expect(roicCaption(company, economicEarnings(s, { ok: true, value: 0.08 }))).toBe("ROIC is not meaningful: Net operating assets are zero or negative.");
  });

  it("Apple FY2024: a very high ROIC explained in plain words from the balance sheet", () => {
    const { company, r, ratios, ee } = roicOf("AAPL");
    const s = ratios.economic.current;
    expect(highRoicSentence(company, r.current, s)).toBe(`Apple runs on very little operating capital (NOA is 7% of sales): suppliers and customers fund most of it, and its large securities portfolio (${((r.current.bs.financialCashM + r.current.bs.ltInvestmentsM) / 1000).toFixed(1)} B$) is counted as financial, not operating. A small denominator makes ROIC look very high.`);
    expect(r.current.bs.nowcM).toBeLessThan(0);
    expect(roicScene(company, r.current, s, ee).note).toContain("very little operating capital");
  });

  it("NVIDIA: no high-ROIC sentence (turnover 2.85); Starbucks: the negative-equity sentence", () => {
    const n = roicOf("NVDA");
    expect(highRoicSentence(n.company, n.r.current, n.ratios.economic.current)).toBeNull();
    expect(roicScene(n.company, n.r.current, n.ratios.economic.current, n.ee).note).toBeNull();
    const s = roicOf("SBUX");
    expect(roicScene(s.company, s.r.current, s.ratios.economic.current, s.ee).note).toBe("Equity is negative (share buybacks above accumulated earnings): ROE and leverage are not meaningful; ROIC and the spread over the cost of capital still are.");
  });
});

describe("chapter ① table", () => {
  it("every row adds across and every column adds down; net income is the same in both columns", () => {
    for (const k of ["NVDA", "SYMC", "AAPL", "SBUX"] as const) {
      const { r, ratios } = roicOf(k);
      const t = dupontTable(ratios.reported.current, ratios.economic.current, r.basic.current, r.current);
      expectAddsUp(t.earnings);
      expectAddsUp(t.capital);
      expect(t.earnings.at(-1)!.show.a).toBe(0);
    }
  });

  it("NVIDIA: the ratio rows reported vs economic, net cash wording", () => {
    const { r, ratios } = roicOf("NVDA");
    const t = dupontTable(ratios.reported.current, ratios.economic.current, r.basic.current, r.current);
    expect(t.netCash).toBe(true);
    expect(t.ratios.map((x) => x.id)).toEqual(["nopatMargin", "turnover", "roic", "netInterestCost", "spread", "leverage", "spreadLeverage", "oneOffEquity", "roe"]);
    expect(t.ratios.find((x) => x.id === "netInterestCost")!.label).toBe("Return on net financial assets, after tax");
    expect(t.capital.find((x) => x.id === "netDebt")!.label).toBe("Net debt (negative: net cash)");
  });
});

describe("chapter ② and ③", () => {
  it("the WACC build-up: every input with its source pill and calculation", () => {
    const { wacc, state, d } = roicOf("NVDA");
    const rows = waccTable(wacc, state.assumptions, d, state.edited, {});
    expect(rows.map((x) => x.id)).toEqual(["rf", "erp", "betaU", "de", "betaL", "ke", "kd", "t", "kdAfter", "weights", "wacc"]);
    expect(rows.find((x) => x.id === "rf")).toMatchObject({ value: "1.81%", pill: "FRED · snapshot", key: "riskFree" });
    expect(rows.find((x) => x.id === "erp")).toMatchObject({ value: "5.78%", pill: "Damodaran" });
    expect(rows.find((x) => x.id === "kd")).toMatchObject({ value: "3.32%", pill: "from the 10-K · implied" });
    expect(rows.find((x) => x.id === "wacc")).toMatchObject({ value: "8.27%", total: true });
  });

  it("the boxes: the defaults with their sources; an unmapped SIC makes the industry box hatched “Needs choice”", () => {
    const { wacc, state, d, ratios } = roicOf("NVDA");
    const boxes = roicBoxes(wacc, state.assumptions, d, state.edited, {}, ratios.economic.current);
    expect(boxes.map((b) => b.key)).toEqual(["riskFree", "erp", "industry", "costOfDebt", "marginalTaxRate", "equityBasis", "balanceBasis"]);
    for (const b of boxes) expect(b.line.split(/\s+/).length, b.key).toBeLessThanOrEqual(8);
    expect(boxes.find((b) => b.key === "industry")).toMatchObject({ value: "1.17", sub: "Semiconductor", pill: "Damodaran", open: false });
    const u = roicOf("NVDA", { sic: "7370" });
    expect(roicBoxes(u.wacc, u.state.assumptions, u.d, u.state.edited, {}, u.ratios.economic.current).find((b) => b.key === "industry")).toMatchObject({ value: "—", sub: "Needs choice", pill: "Needs choice", open: true });
  });

  it("an analyst's change turns the box yellow with the reason", () => {
    const base = roicOf("NVDA").d.assumptions;
    const e = roicAssumptionEntry([], "erp", 0.05, { reason: "Use a 5% premium", base, now: new Date("2026-10-27T10:00:00Z") });
    const { wacc, state, d, ratios } = roicOf("NVDA", { journal: [e] });
    expect(roicBoxes(wacc, state.assumptions, d, state.edited, { erp: "Use a 5% premium" }, ratios.economic.current).find((b) => b.key === "erp")).toMatchObject({ value: "5.00%", edited: true, pill: "changed by analyst · Use a 5% premium" });
  });

  it("explanations are written from the figures", () => {
    const { company, ratios, wacc, ee, d } = roicOf("NVDA");
    const one = explainRoicChapter(1, company, ratios, wacc, ee, d.meta);
    expect(one[1].lines[0]).toBe("NOPAT 683.0 M$ ÷ NOA 1,642.2 M$ = ROIC 41.6% (NOPAT margin 14.6% × turnover 2.85).");
    expect(explainRoicChapter(2, company, ratios, wacc, ee, d.meta)[1].lines.at(-1)).toContain("= 8.27%");
  });
});

describe("headline", () => {
  it("margin × turnover = ROIC, then ROE; negative equity says so", async () => {
    const { roicHeadline } = await import("./scene");
    const n = roicOf("NVDA");
    expect(roicHeadline(n.company, n.ratios.economic.current)).toBe("NVIDIA: a NOPAT margin of 14.6% turned over 2.85 times a year gives a ROIC of 41.6%; for shareholders, ROE is 14.3%.");
    const s = roicOf("SBUX");
    expect(roicHeadline(s.company, s.ratios.economic.current)).toMatch(/^Starbucks: a NOPAT margin of 12\.0% turned over 2\.38 times a year gives a ROIC of 28\.5%; ROE is not meaningful \(equity is negative\)\.$/);
  });
});
