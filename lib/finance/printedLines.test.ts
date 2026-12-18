// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { extensionFacts, instanceFacts, leaseLocations } from "../filing/instance";
import { rowConversion, rowFigures } from "../filing/statementRows";
import { REFERENCE_ASSUMPTIONS } from "../reformulate/decisions";
import type { FactSet } from "./facts";
import { explainRemainder, type PrintedInput } from "./printedLines";
import { computeReformulation } from "./reformulation";

const load = (n: string) => ({
  facts: JSON.parse(readFileSync(`test/fixtures/xbrl/${n}.json`, "utf8")) as FactSet,
  printed: JSON.parse(readFileSync(`test/fixtures/statements/${n}.json`, "utf8")) as PrintedInput,
});

describe("printed statement rows", () => {
  it("figures after the label: '$' cells dropped, a split ')' joined, dashes kept as empty columns", () => {
    expect(rowFigures(["$", "265,808", "", "$", "288,103"])).toEqual(["265,808", "288,103"]);
    expect(rowFigures(["(16,549", ")", "(8,140", ")", "—"])).toEqual(["(16,549)", "(8,140)", "—"]);
    expect(rowConversion("129,528", "thousands")).toBe("129,528 thousand $ → 129.5 M$");
  });

  it("explainRemainder takes all rows that add up, else the one smallest combination, never a tie", () => {
    const row = (v: number, i: number) => ({ label: `r${i}`, valuesM: [v], raw: [String(v)], total: false, page: null, blockIndex: 0, rowIndex: i });
    expect(explainRemainder([row(10, 1), row(5, 2)], 0, 15, 0.01)!.map((r) => r.rowIndex)).toEqual([1, 2]);
    expect(explainRemainder([row(10, 1), row(5, 2), row(7, 3)], 0, 12, 0.01)!.map((r) => r.rowIndex)).toEqual([2, 3]);
    expect(explainRemainder([row(5, 1), row(5, 2), row(9, 3)], 0, 5, 0.01)).toBeNull();
  });

  it("the instance gives the company's own elements, USD, no dimensions", () => {
    const xml = `<xbrl xmlns:ptc="x" xmlns:us-gaap="y"><context id="c1"><entity><identifier>1</identifier></entity><period><instant>2024-09-30</instant></period></context>
      <context id="c2"><entity><identifier>1</identifier><segment><xbrldi:explicitMember dimension="a">b</xbrldi:explicitMember></segment></entity><period><instant>2024-09-30</instant></period></context>
      <unit id="usd"><measure>iso4217:USD</measure></unit>
      <ptc:AccruedExpensesAndOtherLiabilityCurrent contextRef="c1" unitRef="usd" decimals="-3">129528000</ptc:AccruedExpensesAndOtherLiabilityCurrent>
      <ptc:Other contextRef="c2" unitRef="usd">5</ptc:Other>
      <us-gaap:LiabilitiesCurrent contextRef="c1" unitRef="usd">1667193000</us-gaap:LiabilitiesCurrent></xbrl>`;
    expect(extensionFacts(xml)).toEqual([{ name: "ptc:AccruedExpensesAndOtherLiabilityCurrent", end: "2024-09-30", valueUsd: 129528000 }]);
  });

  it("the instance says where a lease liability sits (Micron FY2025, 0000723125-25-000028)", () => {
    const xml = `<xbrl xmlns:us-gaap="y"><context id="c-6"><entity><identifier>1</identifier></entity><period><instant>2025-08-28</instant></period></context>
      <context id="c-9"><entity><identifier>1</identifier><segment><xbrldi:explicitMember dimension="a">b</xbrldi:explicitMember></segment></entity><period><instant>2025-08-28</instant></period></context>
      <us-gaap:FinanceLeaseLiabilityCurrentStatementOfFinancialPositionExtensibleList contextRef="c-6">http://fasb.org/us-gaap/2025#DebtCurrent</us-gaap:FinanceLeaseLiabilityCurrentStatementOfFinancialPositionExtensibleList>
      <us-gaap:OperatingLeaseLiabilityCurrentStatementOfFinancialPositionExtensibleList contextRef="c-6">http://fasb.org/us-gaap/2025#AccountsPayableAndAccruedLiabilitiesCurrent</us-gaap:OperatingLeaseLiabilityCurrentStatementOfFinancialPositionExtensibleList>
      <us-gaap:OperatingLeaseLiabilityCurrentStatementOfFinancialPositionExtensibleList contextRef="c-9">http://fasb.org/us-gaap/2025#OtherLiabilitiesCurrent</us-gaap:OperatingLeaseLiabilityCurrentStatementOfFinancialPositionExtensibleList>
      <us-gaap:OperatingLeaseRightOfUseAssetStatementOfFinancialPositionExtensibleList contextRef="c-6">http://fasb.org/us-gaap/2025#OtherAssetsNoncurrent</us-gaap:OperatingLeaseRightOfUseAssetStatementOfFinancialPositionExtensibleList></xbrl>`;
    expect(leaseLocations(xml)).toEqual([
      { element: "FinanceLeaseLiabilityCurrent", end: "2025-08-28", located: ["DebtCurrent"] },
      { element: "OperatingLeaseLiabilityCurrent", end: "2025-08-28", located: ["AccountsPayableAndAccruedLiabilitiesCurrent"] },
    ]);
    // Non-numeric facts never reach the USD facts of the face statements.
    expect(instanceFacts(xml)).toEqual([]);
  });
});

describe("PTC FY2024: a face line with no standard tag", () => {
  it("the printed row replaces the unnamed remainder: label, page, conversion and extension element", () => {
    const { facts, printed } = load("ptc-fy2024");
    const without = computeReformulation(facts, [], REFERENCE_ASSUMPTIONS);
    expect(without.current.statements.sections.find((s) => s.key === "cl")!.residual!.valueM).toBeCloseTo(129.528, 6);
    const r = computeReformulation(facts, [], REFERENCE_ASSUMPTIONS, [], printed);
    const cl = r.current.statements.sections.find((s) => s.key === "cl")!;
    expect(cl.residual).toBeNull();
    const line = cl.lines.find((l) => l.key.startsWith("printed"))!;
    expect(line).toMatchObject({ label: "Accrued expenses and other current liabilities", valueM: 129.528, source: null, status: "needs_mapping" });
    expect(line.printed).toMatchObject({ page: "F-4", raw: "129,528", scale: "thousands", extensionTag: "ptc:AccruedExpensesAndOtherLiabilityCurrent", sectionId: "stmt-balance-sheet" });
    expect(r.issues.find((i) => i.key === `side:current:cl:${line.key}`)!.text).toBe("Accrued expenses and other current liabilities (129.5 M$, printed in the balance sheet, no standard XBRL tag): operating or financing?");
    // Matched lines keep their tag and gain their printed label.
    const debt = cl.lines.find((l) => l.key === "currentDebt")!;
    expect(debt.source!.tag).toBe("LongTermDebtCurrent");
    expect(debt.printed!.label).toBe("Current portion of long-term debt");
  });

  it("classified operating, every section ties out and NOPAT is unchanged", () => {
    const { facts, printed } = load("ptc-fy2024");
    const r = computeReformulation(facts, [], REFERENCE_ASSUMPTIONS, [{ kind: "side", period: "current", section: "cl", line: "printed19", side: "operating" }], printed);
    expect(r.current.bs.tieOut.ok).toBe(true);
    expect(r.blocking).toEqual([]);
    expect(r.current.nopat.topDownM).toBeCloseTo(computeReformulation(facts, [], REFERENCE_ASSUMPTIONS).current.nopat.topDownM, 9);
  });
});

describe("the reference and demo filings: printed rows add no question and change no figure", () => {
  for (const n of ["nvda-fy2015", "symc-fy2015", "aapl-fy2024", "sbux-fy2024", "abnb-fy2023"]) {
    it(n, () => {
      const { facts, printed } = load(n);
      const a = computeReformulation(facts, [], REFERENCE_ASSUMPTIONS);
      const b = computeReformulation(facts, [], REFERENCE_ASSUMPTIONS, [], printed);
      expect(b.issues.filter((i) => !i.settled).map((i) => i.text)).toEqual(a.issues.filter((i) => !i.settled).map((i) => i.text));
      expect(b.current.nopat.topDownM).toBe(a.current.nopat.topDownM);
      expect(b.current.bs.noaM).toBe(a.current.bs.noaM);
      // Most lines are found in the printed balance sheet (carved-out and Note-level lines are not on its face).
      const lines = b.current.statements.sections.flatMap((s) => s.lines);
      expect(lines.filter((l) => l.printed).length / lines.length).toBeGreaterThan(0.6);
    });
  }
});

describe("a balance sheet printed over two tables", () => {
  it("reads every table of the statement, skips the year header row and keeps row ids unique", async () => {
    const { parseFiling } = await import("../filing/document");
    const { printedStatement } = await import("../filing/statementRows");
    const HR = '<hr style="page-break-after:always">';
    const html =
      `<div>CONSOLIDATED BALANCE SHEETS</div><div>(In millions)</div>` +
      `<table><tr><td>In millions</td><td>2021</td><td>2020</td></tr><tr><td>Cash</td><td>$</td><td>100</td><td>90</td></tr><tr><td>Total current assets</td><td>100</td><td>90</td></tr></table><div>F-3</div>${HR}` +
      `<table><tr><td>Accounts payable</td><td>40</td><td>30</td></tr><tr><td>Total current liabilities</td><td>40</td><td>30</td></tr></table><div>F-4</div>${HR}` +
      `<div>CONSOLIDATED STATEMENTS OF CASH FLOWS</div>`;
    const doc = parseFiling(html);
    const st = printedStatement(doc, "balance")!;
    expect(st.scale).toBe("millions");
    expect(st.rows.map((r) => r.label)).toEqual(["Cash", "Total current assets", "Accounts payable", "Total current liabilities"]);
    expect(new Set(st.rows.map((r) => r.rowIndex)).size).toBe(4);
    expect(st.rows.map((r) => r.page)).toEqual(["F-3", "F-3", "F-4", "F-4"]);
  });
});
