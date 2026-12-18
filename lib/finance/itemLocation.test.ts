import { describe, expect, it } from "vitest";
import { factsOf, intcRun, printedOf, textOf } from "../../test/deskInput";
import type { FaceSet } from "../filing/faceStatements";
import type { ContentBlock } from "../filing/pages";
import { settledRowsFrom } from "./adjustments";
import { amountForms, locateItem, locationIndex, type LocatableItem } from "./itemLocation";

// Where each item is reported: inside operating income (adjusted), below it (already excluded), or unclear
// (to decide). Intel FY2025 from its 10-K (fixtures from SEC; the run is transcribed by hand, not AI output).

const intc = () => {
  const facts = factsOf("intc-fy2025");
  const p = printedOf("intc-fy2025");
  return { index: locationIndex(p.face, facts.periodEnd, p.text!.blocks), rows: settledRowsFrom(intcRun()) };
};

describe("Intel FY2025: where each item sits", () => {
  it("the Notes parts of the face lines are read from the calculation linkbase, with their values", () => {
    const { index } = intc();
    const by = (tag: string) => index.lines.find((l) => l.tag === tag);
    expect(by("intc:DisposalGroupNotDiscontinuedOperationGainLossOnSale")).toMatchObject({ valueM: 5553, where: "below", line: "Interest and other, net" });
    expect(by("us-gaap:UnrealizedGainLossOnDerivatives")).toMatchObject({ valueM: -1796, where: "below", line: "Interest and other, net" });
    expect(by("intc:GainsLossesOnEquityInvestments")).toMatchObject({ valueM: 514, where: "below", line: "Gains (losses) on equity investments, net" });
    expect(by("us-gaap:SeveranceCosts1")).toMatchObject({ valueM: 1790, where: "inside", line: "Restructuring and other charges" });
    expect(by("us-gaap:AssetImpairmentCharges")).toMatchObject({ valueM: 522, where: "inside" });
  });

  it("each item: the gains and the Escrowed Shares loss below operating income; restructuring, impairments and the EC fine inside", () => {
    const { index, rows } = intc();
    const table = Object.fromEntries(
      rows.map((r) => {
        const l = locateItem(r.item, index);
        return [r.item.label, l.where === "unclear" ? "unclear" : `${l.where} · ${l.evidence.via} · ${l.evidence.line ?? "—"}`];
      }),
    );
    expect(table).toEqual({
      "Gain on divestiture of Altera": "below · structure · Interest and other, net",
      "Loss on mark-to-market of Escrowed Shares": "below · structure · Interest and other, net",
      "Gains on equity investments, net": "below · structure · Gains (losses) on equity investments, net",
      "Employee severance and benefit arrangements": "inside · structure · Restructuring and other charges",
      "Asset impairment charges": "inside · structure · Restructuring and other charges",
      "Impairment of equipment not yet placed in service": "inside · wording · Cost of sales",
      "Reduction of previously accrued EC fine": "inside · wording · Restructuring and other charges",
    });
  });

  it("the wording evidence quotes the filing's sentence and its page", () => {
    const { index, rows } = intc();
    const ec = locateItem(rows.find((r) => r.item.label.includes("EC fine"))!.item, index);
    expect(ec).toMatchObject({ where: "inside", evidence: { via: "wording", page: "82", quote: expect.stringMatching(/^Litigation charges and other includes a \$163 million benefit/) } });
  });

  it("without the structure, the 10-K's wording alone places the Altera gain below operating income", () => {
    const facts = factsOf("intc-fy2025");
    const p = printedOf("intc-fy2025");
    const faceOnly: FaceSet = { ...p.face!, incomeDetail: [] };
    const index = locationIndex(faceOnly, facts.periodEnd, p.text!.blocks);
    const altera = rowsOf().find((r) => r.item.label.includes("Altera"))!;
    expect(locateItem(altera.item, index)).toMatchObject({ where: "below", evidence: { via: "wording", quote: expect.stringMatching(/\$5\.6 billion recognized within interest and other, net/) } });
  });
});

const rowsOf = () => settledRowsFrom(intcRun());

// ── Synthetic cases ──────────────────────────────────────────────────────────

const END = "2024-12-31";
const face: FaceSet = {
  balance: null,
  income: {
    kind: "income",
    source: "inline XBRL",
    role: "test",
    lines: [
      { tag: "us-gaap:Revenues", label: "Revenue", values: { [END]: 1000 }, parent: "us-gaap:OperatingIncomeLoss", weight: 1, order: 0 },
      { tag: "us-gaap:CostOfRevenue", label: "Cost of revenue", values: { [END]: 600 }, parent: "us-gaap:OperatingIncomeLoss", weight: -1, order: 1 },
      { tag: "us-gaap:RestructuringCharges", label: "Restructuring", values: { [END]: 40 }, parent: "us-gaap:OperatingIncomeLoss", weight: -1, order: 2 },
      { tag: "us-gaap:OperatingIncomeLoss", label: "Operating income", values: { [END]: 360 }, parent: "us-gaap:IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest", weight: 1, order: 3 },
      { tag: "us-gaap:NonoperatingIncomeExpense", label: "Other income (expense), net", values: { [END]: 25 }, parent: "us-gaap:IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest", weight: 1, order: 4 },
      { tag: "us-gaap:IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest", label: "Income before taxes", values: { [END]: 385 }, parent: null, weight: 1, order: 5 },
    ],
  },
  incomeDetail: [{ tag: "co:GainOnSaleOfBuilding", label: "Gain on sale of building", values: { [END]: 30 }, parent: "us-gaap:NonoperatingIncomeExpense", weight: 1, order: 0 }],
};
const text = (s: string): ContentBlock[] => [{ kind: "text", text: s, bold: false, pageIndex: 0, page: "41" }];
const item = (over: Partial<LocatableItem>): LocatableItem => ({ label: "Item", category: "other", amountM: 12, unit: "millions", quote: "", blockIndex: null, ...over });

describe("the location rule", () => {
  it("(a) structure: the amount on a face line or one of its Notes parts", () => {
    const index = locationIndex(face, END);
    expect(locateItem(item({ label: "Gain on sale of building", category: "gain_loss_sale", amountM: 30 }), index)).toMatchObject({ where: "below", evidence: { via: "structure", line: "Other income (expense), net", tag: "co:GainOnSaleOfBuilding" } });
    expect(locateItem(item({ label: "Restructuring", category: "restructuring", amountM: 40 }), index)).toMatchObject({ where: "inside", evidence: { via: "structure", line: "Restructuring" } });
  });

  it("without calculation links, a face line's place between operating and pre-tax income decides", () => {
    const flat: FaceSet = { balance: null, income: { ...face.income!, lines: face.income!.lines.map((l) => ({ ...l, parent: null })) } };
    const index = locationIndex(flat, END);
    expect(locateItem(item({ amountM: 25, category: "gain_loss_sale" }), index)).toMatchObject({ where: "below", evidence: { line: "Other income (expense), net" } });
    expect(locateItem(item({ amountM: 40, category: "gain_loss_sale" }), index)).toMatchObject({ where: "inside" });
  });

  it("(b) wording: “recognized within …” after the amount, or “<line> includes a $…”, in thousands or millions", () => {
    const index = (s: string) => locationIndex(face, END, text(s));
    expect(locateItem(item({ category: "gain_loss_sale" }), index("We recorded a gain of $12 million recognized within other income (expense), net."))).toMatchObject({ where: "below", evidence: { via: "wording", line: "Other income (expense), net", page: "41" } });
    expect(locateItem(item({ category: "gain_loss_sale" }), index("Cost of revenue includes a $12.0 million gain on the sale of equipment."))).toMatchObject({ where: "inside", evidence: { via: "wording", line: "Cost of revenue" } });
    expect(locateItem(item({ category: "gain_loss_sale", amountM: 16.549, unit: "thousands" }), index("A net gain of $16,549 was included in non-operating income."))).toMatchObject({ where: "below", evidence: { via: "wording" } });
    // Another amount in the sentence says nothing about this item.
    expect(locateItem(item({ category: "gain_loss_sale" }), index("A gain of $13 million was recognized within other income (expense), net."))).toEqual({ where: "unclear", text: expect.any(String) });
  });

  it("(c) by nature: operating charges inside; gains, losses and other items unclear", () => {
    const index = locationIndex(face, END);
    for (const category of ["restructuring", "impairment", "acquisition_costs", "inventory_writedown", "inventory_recovery", "litigation"]) expect(locateItem(item({ category, amountM: 7 }), index)).toMatchObject({ where: "inside", evidence: { via: "by nature" } });
    expect(locateItem(item({ category: "other", label: "Business and operational taxes charge", amountM: 7 }), index)).toMatchObject({ where: "inside", evidence: { via: "by nature" } });
    expect(locateItem(item({ category: "gain_loss_sale", amountM: 7 }), index).where).toBe("unclear");
    expect(locateItem(item({ category: "other", label: "Fair-value change of a warrant", amountM: 7 }), index).where).toBe("unclear");
  });

  it("an amount that matches lines on both sides, or sentences that disagree: unclear", () => {
    const both: FaceSet = { ...face, incomeDetail: [...face.incomeDetail!, { tag: "co:Other", label: "Other", values: { [END]: 40 }, parent: "us-gaap:NonoperatingIncomeExpense", weight: 1, order: 1 }] };
    expect(locateItem(item({ category: "restructuring", amountM: 40 }), locationIndex(both, END)).where).toBe("unclear");
    const index = locationIndex(face, END, text("A gain of $12 million was recognized within other income (expense), net. The same $12 million was recorded in cost of revenue."));
    expect(locateItem(item({ category: "gain_loss_sale" }), index).where).toBe("unclear");
  });

  it("amounts as sentences write them", () => {
    expect(amountForms(5553).test("a pre-tax gain of $5.6 billion recognized")).toBe(true);
    expect(amountForms(163).test("includes a $163 million benefit")).toBe(true);
    expect(amountForms(163).test("includes a $1,163 million benefit")).toBe(false);
    expect(amountForms(16.549).test("net gain of $16,549")).toBe(true);
    expect(amountForms(16.5).test("$16.5 million")).toBe(true);
  });

  it("NVIDIA FY2015: the 16.5 net gain on sale is neither on a face line nor placed by the 10-K's wording: unclear", () => {
    const facts = factsOf("nvda-fy2015");
    const p = printedOf("nvda-fy2015");
    const index = locationIndex(p.face, facts.periodEnd, textOf("nvda-fy2015"));
    const gain = { label: "Net gain on sale and disposal of long-lived assets and investments", category: "gain_loss_sale", amountM: 16.549, unit: "thousands" as const, quote: "", blockIndex: null };
    expect(locateItem(gain, index).where).toBe("unclear");
  });
});
