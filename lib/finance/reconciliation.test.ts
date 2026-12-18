// free signals: https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it } from "vitest";
import { factsOf, intcRun, printedOf } from "../../test/deskInput";
import { deskRun } from "../../test/deskRun";
import type { FaceSet } from "../filing/faceStatements";
import { REFERENCE_ASSUMPTIONS } from "../reformulate/decisions";
import { settledRowsFrom } from "./adjustments";
import type { Fact, FactSet } from "./facts";
import { computeReformulation, otherNonopOf } from "./reformulation";

// Top-down and bottom-up NOPAT agree when the lines between operating and pre-tax income are all counted:
// top-down − bottom-up = operating income + other non-operating income − net interest − pre-tax income.

const FIXTURES = ["intc-fy2025", "nvda-fy2015", "symc-fy2015", "aapl-fy2024", "abnb-fy2023", "sbux-fy2024", "ptc-fy2024"];

describe("NOPAT reconciliation", () => {
  it.each(FIXTURES)("%s: the non-operating lines take operating income to pre-tax income, and both methods agree", (n) => {
    const r = computeReformulation(factsOf(n), [], REFERENCE_ASSUMPTIONS, [], printedOf(n));
    const st = r.current.statements;
    const interest = st.nonop.filter((l) => ["interestExpense", "interestIncome", "netInterest"].includes(l.key)).reduce((s, l) => s + (l.key === "interestExpense" ? -l.valueM : l.valueM), 0);
    expect(st.operatingIncome.valueM + otherNonopOf(st) + interest - st.pretax.valueM).toBeCloseTo(0, 6);
    expect(r.current.nopat.checkM).toBeCloseTo(0, 6);
    expect(r.blocking.some((b) => /NOPAT differ/.test(b))).toBe(false);
  });

  it("Intel FY2025: the company's own face line (gains on equity investments, 514) is other non-operating income", () => {
    const r = computeReformulation(factsOf("intc-fy2025"), [], REFERENCE_ASSUMPTIONS, [], printedOf("intc-fy2025"));
    const st = r.current.statements;
    expect(st.nonop.find((l) => l.key.startsWith("face_"))).toMatchObject({ label: "Gains (losses) on equity investments, net", valueM: 514 });
    expect(otherNonopOf(st)).toBe(514 + 3257);
    // ProfitLoss 26 = NetIncomeLoss −267 + noncontrolling interest 293.
    expect(st.netIncome).toMatchObject({ valueM: 26, source: { tag: "ProfitLoss" } });
  });

  it("Intel FY2025 as the desk computes it: both methods agree, the three items below operating income are kept out", () => {
    const { r } = deskRun(factsOf("intc-fy2025"), intcRun(), printedOf("intc-fy2025"));
    const c = r.current;
    expect(c.nopat.checkM).toBeCloseTo(0, 6);
    expect(r.items.applied.filter((a) => a.kind === "excluded").map((a) => a.label)).toEqual(["Gain on divestiture of Altera", "Loss on mark-to-market of Escrowed Shares", "Gains on equity investments, net"]);
    // Inside operating income: severance 1,790 + impairments 522 + 494 − the EC fine reduction 163.
    expect(c.adjustmentsM).toBe(1790 + 522 + 494 - 163);
    // Statutory 21% (the effective rate, 98.3%, is unusual): (−2,214 + 2,643) − operating taxes.
    expect(c.nopat.taxRate).toBe(0.21);
    expect(c.nopat.adjustedOperatingIncomeM).toBe(429);
    expect(c.nopat.topDownM).toBeCloseTo(429 * 0.79, 6);
    expect(c.nopat.bottomUpM).toBeCloseTo(c.nopat.topDownM, 6);
  });

  it("without the rule, the three items would move NOPAT by −4,271 before tax (5,553 + 514 − 1,796)", () => {
    const run = intcRun();
    const { r } = deskRun(factsOf("intc-fy2025"), run, printedOf("intc-fy2025"));
    const ifInside = r.items.applied.filter((a) => a.kind === "excluded").reduce((s, a) => s + (a.effectIfInsideM ?? 0), 0);
    expect(ifInside).toBe(-5553 + 1796 - 514);
  });
});

// ── A synthetic company with a noncontrolling interest ───────────────────────

const END = "2024-12-31";
const START = "2024-01-01";
const f = (tag: string, valM: number, duration = true): Fact => ({ tag, unit: "USD", val: valM * 1e6, ...(duration ? { start: START } : {}), end: END, accn: "0000000000-25-000001", form: "10-K", filed: "2025-02-01" });
const nci: FactSet = {
  cik: 1,
  accession: "0000000000-25-000001",
  priorAccession: null,
  periodEnd: END,
  priorEnd: null,
  url: "synthetic",
  fetchedAt: "2026-10-27T00:00:00.000Z",
  facts: [
    f("Revenues", 1000),
    f("OperatingIncomeLoss", 200),
    f("InterestExpense", 20),
    f("OtherNonoperatingIncomeExpense", 10),
    f("IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest", 205),
    f("IncomeTaxExpenseBenefit", 45),
    f("ProfitLoss", 160),
    f("NetIncomeLoss", 130),
    f("NetIncomeLossAttributableToNoncontrollingInterest", 30),
    f("CashAndCashEquivalentsAtCarryingValue", 100, false),
    f("AccountsReceivableNetCurrent", 300, false),
    f("AssetsCurrent", 400, false),
    f("PropertyPlantAndEquipmentNet", 600, false),
    f("Assets", 1000, false),
    f("AccountsPayableCurrent", 200, false),
    f("LiabilitiesCurrent", 200, false),
    f("LongTermDebtNoncurrent", 300, false),
    f("Liabilities", 500, false),
    f("StockholdersEquity", 420, false),
    f("MinorityInterest", 80, false),
    f("StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest", 500, false),
    f("LiabilitiesAndStockholdersEquity", 1000, false),
  ],
};
// The face income statement with a line of the company's own (a 15 M$ gain on investments).
const PRE = "us-gaap:IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest";
const nciFace: FaceSet = {
  balance: null,
  income: {
    kind: "income",
    source: "inline XBRL",
    role: "test",
    lines: [
      { tag: "us-gaap:Revenues", label: "Revenue", values: { [END]: 1000 }, parent: "us-gaap:OperatingIncomeLoss", weight: 1, order: 0 },
      { tag: "us-gaap:OperatingIncomeLoss", label: "Operating income", values: { [END]: 200 }, parent: PRE, weight: 1, order: 1 },
      { tag: "co:GainsOnInvestments", label: "Gains on investments, net", values: { [END]: 15 }, parent: PRE, weight: 1, order: 2 },
      { tag: "us-gaap:InterestExpense", label: "Interest expense", values: { [END]: 20 }, parent: PRE, weight: -1, order: 3 },
      { tag: "us-gaap:OtherNonoperatingIncomeExpense", label: "Other, net", values: { [END]: 10 }, parent: PRE, weight: 1, order: 4 },
      { tag: PRE, label: "Income before taxes", values: { [END]: 205 }, parent: null, weight: 1, order: 5 },
    ],
  },
};

describe("a company with a noncontrolling interest", () => {
  const printed = { balance: null, income: null, extensions: [], face: nciFace };
  it("NOPAT starts from consolidated net income (ProfitLoss) and NOA ties to equity including the noncontrolling interest", () => {
    for (const taxMode of ["effective", "statutory"] as const) {
      const r = computeReformulation(nci, [], { ...REFERENCE_ASSUMPTIONS, taxMode }, [], printed);
      const c = r.current;
      expect(c.statements.netIncome).toMatchObject({ valueM: 160, source: { tag: "ProfitLoss" } });
      expect(c.statements.equity.valueM).toBe(500);
      expect(c.nopat.checkM).toBeCloseTo(0, 9);
      expect(c.bs.tieOut.ok).toBe(true);
    }
  });

  it("the company's own face line counts in both methods; from the company facts alone it is the unexplained remainder, still counted", () => {
    const withFace = computeReformulation(nci, [], REFERENCE_ASSUMPTIONS, [], printed).current;
    const factsOnly = computeReformulation(nci, [], REFERENCE_ASSUMPTIONS, []).current;
    expect(otherNonopOf(withFace.statements)).toBe(25);
    expect(otherNonopOf(factsOnly.statements)).toBeCloseTo(25, 9);
    expect(factsOnly.nopat.checkM).toBeCloseTo(0, 9);
    expect(withFace.nopat.topDownM).toBeCloseTo(factsOnly.nopat.topDownM, 9);
  });

  it("an item located below operating income has no effect in either method", () => {
    const run = intcRun();
    // Any settled row will do: the face says nothing about it, and the analyst places it below.
    const rows = settledRowsFrom(run).slice(0, 1).map((r) => ({ ...r, item: { ...r.item, amountM: 15, category: "gain_loss_sale" as const } }));
    const id = rows[0].proposal.id;
    const below = computeReformulation(nci, rows, REFERENCE_ASSUMPTIONS, [{ kind: "location", period: "current", itemId: id, where: "below" }], printed).current;
    const none = computeReformulation(nci, [], REFERENCE_ASSUMPTIONS, [], printed).current;
    expect(below.nopat.topDownM).toBeCloseTo(none.nopat.topDownM, 9);
    expect(below.nopat.checkM).toBeCloseTo(0, 9);
    const inside = computeReformulation(nci, rows, REFERENCE_ASSUMPTIONS, [{ kind: "location", period: "current", itemId: id, where: "inside" }], printed).current;
    expect(inside.adjustmentsM).toBe(-15);
    expect(inside.nopat.checkM).toBeCloseTo(0, 9);
  });
});
