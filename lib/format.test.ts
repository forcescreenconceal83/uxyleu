// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it } from "vitest";
import { asPrinted, contextBefore, formatM, formatSigned, itemNature } from "./format";

const base = {
  category: "other" as const,
  label: "Item",
  quote: "",
  sectionId: "note-3" as string | null,
  negative: false,
  amountM: 951 as number | null,
};

describe("formatM", () => {
  it("uses one decimal, and B$ from 1,000 M$ up", () => {
    expect(formatM(999.94)).toBe("999.9 M$");
    expect(formatM(1000)).toBe("1.0 B$");
    expect(formatM(4725)).toBe("4.7 B$");
    expect(formatM(25481)).toBe("25.5 B$");
    expect(formatM(178701)).toBe("178.7 B$");
    expect(formatM(0.1)).toBe("0.1 M$");
    expect(formatM(241.311)).toBe("241.3 M$");
  });
  it("uses a real minus sign", () => {
    expect(formatM(-951)).toBe("−951.0 M$");
  });
});

describe("itemNature", () => {
  it("reads the category first", () => {
    expect(itemNature({ ...base, category: "operating_leases" })).toBe("commitment");
    expect(itemNature({ ...base, category: "inventory_recovery" })).toBe("recovery");
    expect(itemNature({ ...base, category: "restructuring", label: "Restructuring charges" })).toBe("charge");
    expect(itemNature({ ...base, category: "impairment", label: "Impairment loss on investments" })).toBe("loss");
    expect(itemNature({ ...base, category: "litigation", label: "Gain on litigation settlement" })).toBe("gain");
  });

  it("reads gain / loss from the label, then the quote", () => {
    expect(itemNature({ ...base, category: "gain_loss_sale", label: "Net gain on sale of investments" })).toBe("gain");
    expect(itemNature({ ...base, category: "gain_loss_sale", label: "Loss on disposal of assets" })).toBe("loss");
    expect(itemNature({ ...base, label: "Equity investments", quote: "Net recognized losses on equity investments were $951 million." })).toBe("loss");
  });

  it("lets the printed sign decide 'gains (losses)', inverted in the cash flow statement", () => {
    const mixed = { ...base, category: "gain_loss_sale" as const, label: "Net gains (losses) on investments" };
    expect(itemNature({ ...mixed, negative: true, sectionId: "note-3" })).toBe("loss");
    expect(itemNature({ ...mixed, negative: false, sectionId: "note-3" })).toBe("gain");
    expect(itemNature({ ...mixed, negative: true, sectionId: "stmt-cash-flows" })).toBe("gain");
    expect(itemNature({ ...mixed, negative: false, sectionId: "stmt-cash-flows" })).toBe("loss");
  });

  it("says unclear when nothing tells", () => {
    expect(itemNature({ ...base, label: "Other item", quote: "An amount of $5 million." })).toBe("unclear");
  });
});

describe("formatSigned", () => {
  it("formats losses, gains and commitments as specified", () => {
    expect(formatSigned({ ...base, category: "gain_loss_sale", label: "Net loss on investments", amountM: 951 }).text).toBe("−951.0 M$ · loss");
    expect(formatSigned({ ...base, category: "gain_loss_sale", label: "Net gain on derivatives", amountM: 83 }).text).toBe("+83.0 M$ · gain");
    expect(formatSigned({ ...base, category: "operating_leases", label: "Operating lease commitments", amountM: 25481 }).text).toBe(
      "25.5 B$ · commitment",
    );
  });

  it("matches the NVIDIA reference items", () => {
    expect(formatSigned({ ...base, category: "gain_loss_sale", label: "Net gain on sale and disposal of long-lived assets and investments", sectionId: "stmt-cash-flows", negative: true, amountM: 16.549 }).text).toBe("+16.5 M$ · gain");
    expect(formatSigned({ ...base, category: "acquisition_costs", label: "Acquisition-related costs, net", amountM: 37.355 }).text).toBe("−37.4 M$ · charge");
    expect(formatSigned({ ...base, category: "inventory_writedown", label: "Inventory provisions", amountM: 59.4 }).text).toBe("−59.4 M$ · charge");
    expect(formatSigned({ ...base, category: "inventory_recovery", label: "Sales of written-off inventory", amountM: 32.4 }).text).toBe("+32.4 M$ · recovery");
  });

  it("leaves unclear amounts unsigned and handles a missing amount", () => {
    expect(formatSigned({ ...base, label: "Other", amountM: 5 })).toMatchObject({ amount: "5.0 M$", natureLabel: "gain/loss unclear" });
    expect(formatSigned({ ...base, amountM: null }).amount).toBe("—");
  });
});

describe("asPrinted", () => {
  it("keeps the figure exactly as printed", () => {
    expect(asPrinted({ amountAsPrinted: "(951)" })).toBe("as printed: (951)");
    expect(asPrinted({ amountAsPrinted: " $241,311 " })).toBe("as printed: $241,311");
  });
});

describe("tables presented as gains (losses)", () => {
  const ctx = "Net recognized gains (losses) on debt investments were as follows: (In millions) Year Ended June 30,";
  const credit = { ...base, category: "impairment" as const, label: "Impairments and allowance for credit losses on debt investments" };

  it("lets the printed sign decide over the label (Microsoft Note 3)", () => {
    expect(formatSigned({ ...credit, negative: false, amountM: 8 }, ctx).text).toBe("+8.0 M$ · gain");
    expect(formatSigned({ ...credit, negative: true, amountM: 951 }, ctx).text).toBe("−951.0 M$ · loss");
    expect(formatSigned({ ...base, category: "gain_loss_sale", label: "Realized losses from sales", negative: true, amountM: 65 }, ctx).text).toBe(
      "−65.0 M$ · loss",
    );
  });

  it("keeps the category rule without such a caption", () => {
    expect(itemNature({ ...credit, negative: false })).toBe("loss");
  });

  it("reads the caption from the blocks above the item", () => {
    const blocks = [
      { kind: "text", text: "Other text." },
      { kind: "text", text: "Net recognized gains (losses) on equity investments were as follows:" },
      { kind: "table", rows: [["Year Ended June 30,", "2025"], ["Impairments of investments", "(951)"]] },
    ];
    expect(contextBefore(blocks, 2)).toMatch(/gains \(losses\)/);
    expect(contextBefore(blocks, null)).toBe("");
  });
});
