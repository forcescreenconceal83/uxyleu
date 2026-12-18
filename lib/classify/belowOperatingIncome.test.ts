import { describe, expect, it } from "vitest";
import nvdaRun from "../../test/fixtures/demo-runs-v4/nvda-fy2015.json";
import { checksRun } from "../../test/checksRuns";
import { analystRun } from "../../test/demoRuns";
import { parseFiling } from "../filing/document";
import type { LeaseRegimeResult } from "../filing/leaseRegime";
import type { ModelClassification } from "../ai/prompts/classify";
import { runChecks } from "../checks/runChecks";
import { mappingEntry } from "../reformulate/decisions";
import { belowOperatingIncome, saysBelow, type BelowInput } from "./belowOperatingIncome";
import { ruleFor } from "./rules";
import { verifyClassification, type ClassifyItem } from "./verify";

const input = (over: Partial<BelowInput>): BelowInput => ({ label: "Impairments and unrealized losses on private equity securities", amountM: 40, quote: "Impairments and unrealized losses | (40)", supportingQuote: null, noteText: [], ...over });

describe("saysBelow: a sentence that places the item outside operating income", () => {
  it.each([
    ["Gains and losses on these investments, realized and unrealized, are recognized in Other income, net.", "Other income, net"],
    ["The gain of $2.1 billion was recognized within interest and other, net.", "interest and other, net"],
    ["These amounts are included in other income (expense), net in our statements of income.", "other income (expense), net"],
    ["Fair value changes are recorded as a component of non-operating income (expense).", "non-operating income (expense)"],
    ["The loss is reported below operating income.", "below operating income"],
  ])("%s", (s, line) => expect(saysBelow(s)).toBe(line));

  it.each([
    ["an impairment charged in operating expenses", "Impairment of goodwill of $45 million is included in operating expenses."],
    ["a gain on sale included in operating income", "The gain on sale of the building, $12 million, is included in operating income."],
    ["other operating income", "Royalty gains are recognized in other operating income (expense), net."],
    ["no recognition verb", "Other income, net increased in fiscal 2025."],
  ])("not: %s", (_, s) => expect(saysBelow(s)).toBeNull());
});

describe("belowOperatingIncome: the evidence and where it comes from", () => {
  it("the AI's verified supporting quote, when it names the same thing as the item", () => {
    const e = belowOperatingIncome(input({ supportingQuote: "Gains and losses on these investments, realized and unrealized, are recognized in Other income, net." }));
    expect(e).toMatchObject({ via: "wording", source: "supporting quote", line: "Other income, net" });
  });

  it("a sentence of the item's Note", () => {
    const e = belowOperatingIncome(input({ noteText: ["We hold private equity securities.", "Unrealized losses on these securities are recorded in other income (expense), net."] }));
    expect(e).toMatchObject({ via: "wording", source: "Note" });
  });

  it("not a Note sentence about another line (no word in common with the item)", () => {
    expect(belowOperatingIncome(input({ noteText: ["Interest earned on cash balances is recognized in other income, net."] }))).toBeNull();
  });

  it("the 10-K's XBRL: the amount is this year's value of a non-operating element", () => {
    const gain = input({ label: "Gains on private and public equity securities, net", amountM: 2500, quote: "Gains on private and public equity securities, net | (2,500) | (300)" });
    expect(belowOperatingIncome(gain, [{ tag: "GainLossOnInvestments", valueM: 2500 }])).toMatchObject({ via: "xbrl", line: "us-gaap:GainLossOnInvestments", source: "XBRL" });
    expect(belowOperatingIncome(gain, [{ tag: "GainLossOnInvestments", valueM: 2650 }])).toBeNull();
  });

  it("nothing for an operating impairment or gain", () => {
    expect(belowOperatingIncome(input({ label: "Goodwill impairment", quote: "Impairment of goodwill of $45 million is included in operating expenses." }))).toBeNull();
    expect(belowOperatingIncome(input({ label: "Gain on sale of building", amountM: 12, quote: "The gain on sale of the building, $12 million, is included in operating income." }), [{ tag: "OtherNonoperatingIncomeExpense", valueM: 90 }])).toBeNull();
  });
});

describe("the rule: no adjustment, the AI's answer kept", () => {
  const evidence = { via: "wording" as const, line: "Other income, net", text: "Gains and losses on these investments are recognized in Other income, net.", source: "supporting quote" as const };
  const item = { category: "impairment", label: "Impairments and unrealized losses", quote: "Impairments and unrealized losses | (40)", sectionTitle: "Note 8" };

  it("sets non-operating / no adjustment and says why", () => {
    const r = ruleFor({ ...item, below: evidence }, null)!;
    expect(r.id).toBe("below-operating-income");
    expect(r.sets).toEqual({ operating: "non-operating", treatment: "no adjustment" });
    expect(r.reason).toMatch(/^Below-operating-income rule: recognized below operating income .*already outside NOPAT; adjusting it would count it twice\.$/);
  });

  it("the tax rule keeps precedence", () => {
    expect(ruleFor({ ...item, category: "tax_item", below: evidence }, null)?.id).toBe("tax-item");
  });

  it("verifyClassification: the supporting quote in the filing triggers it; the AI's answer stays visible", () => {
    const HR = '<hr style="page-break-after:always">';
    const doc = parseFiling(`<div><b>Note 8. Investments</b></div><div>Gains and losses on these investments, realized and unrealized, are recognized in Other income, net.</div><table><tr><td>Impairments and unrealized losses</td><td>(40)</td></tr></table><div>55</div>${HR}`);
    const at = (n: string) => doc.blocks.findIndex((b) => (b.kind === "text" ? b.text.includes(n) : b.rows.some((r) => r.join(" | ").includes(n))));
    const it: ClassifyItem = { id: "imp", label: "Impairments and unrealized losses on private equity securities", category: "impairment", amountAsPrinted: "40", unit: "millions", amountM: 40, quote: "Impairments and unrealized losses | (40)", blockIndex: at("Impairments and"), page: "55", sectionId: null, sectionTitle: "Investments", negative: true, proposedAdjustment: "add back to operating income" };
    const raw: ModelClassification = { operating: "non-operating", recurring: "non-recurring", treatment: "add back to operating income", confidence: 0.9, rationale: "A one-off loss.", supportingQuote: "Gains and losses on these investments, realized and unrealized, are recognized in Other income, net.", blockId: `b${at("Gains and losses")}` };
    const lease: LeaseRegimeResult = { regime: "asc842", basis: "confirmed", fiscalYearStart: "2025-01-27", evidence: null, summary: "ASC 842", itemTag: "" };
    const c = verifyClassification(doc, [{ start: 0, end: doc.blocks.length }], raw, it, lease, { provider: "p", model: "m", promptVersion: "classify.v2", usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 }, contextTokens: 1, computedAt: "2026-11-11T00:00:00Z" });
    expect(c).toMatchObject({ operating: "non-operating", treatment: "no adjustment", effectOnNopat: "none" });
    expect(c.ai.treatment).toBe("add back to operating income");
    expect(c.rule).toMatchObject({ id: "below-operating-income", overrode: true, below: { source: "supporting quote" } });
    expect(c.flags).toContain("rule_override");
  });
});

describe("safety net: an item the rule placed below operating income, adjusted all the same", () => {
  // NVIDIA FY2015's acquisition-related costs (accepted, add back) given the rule's evidence, as if the
  // analyst had set the treatment back to add back after the rule.
  const flagged = () => {
    const run = analystRun(nvdaRun);
    const id = run.items.find((i) => i.category === "acquisition_costs")!.id;
    const c = run.classifications![id];
    run.classifications![id] = { ...c, rule: { id: "below-operating-income", reason: "x", overrode: true, below: { via: "wording", line: "Other income, net", text: "These costs are recognized in Other income, net.", source: "Note" } } };
    return { run, id };
  };

  it("step 4 keeps it out with the rule's evidence; step 7 warns", () => {
    const { run, id } = flagged();
    const x = checksRun("nvda-fy2015", { run });
    const a = x.r.items.applied.find((y) => y.itemId === id)!;
    expect(a).toMatchObject({ kind: "excluded", signedM: 0, location: { where: "below", evidence: { via: "wording", line: "Other income, net" } } });
    const c = runChecks(x).find((y) => y.id === "items.belowOperatingIncome")!;
    expect(c.status).toBe("warn");
    expect(c.explanation).toMatch(/^Adjustment on an item outside operating income: possible double count\. .*step 4 keeps it out/);
  });

  it("the analyst says it is inside in step 4: applied, and step 7 still warns", () => {
    const { run, id } = flagged();
    const inside = mappingEntry({ kind: "location", period: "current", itemId: id, where: "inside" }, "Acquisition-related costs", { reason: "Shown in operating expenses", now: new Date("2026-11-11T10:00:00Z") });
    const x = checksRun("nvda-fy2015", { run, journal: [inside] });
    expect(x.r.items.applied.find((y) => y.itemId === id)).toMatchObject({ kind: "operating" });
    expect(runChecks(x).find((y) => y.id === "items.belowOperatingIncome")!.explanation).toMatch(/applied, .* because step 4 was told it is inside operating income/);
  });

  it("the demo runs (no rule on any item): passes, figures unchanged", () => {
    expect(runChecks(checksRun("nvda-fy2015")).find((y) => y.id === "items.belowOperatingIncome")!.status).toBe("pass");
  });
});
