import { describe, expect, it } from "vitest";
import nvdaRun from "../../../test/fixtures/demo-runs-v4/nvda-fy2015.json";
import { analystRun } from "../../../test/demoRuns";
import { classificationInForce } from "../../classify/decisions";
import { buildExplainPrompt as v2 } from "./explain.v2";
import { buildExplainPrompt } from "./explain.v3";

const base = { company: "X Corp", fiscalYear: "FY2025", periodEnd: "2025-12-31", item: { label: "Impairments", category: "impairment", amountAsPrinted: "40", unit: "millions", quote: "Impairments | (40)", page: "55" }, context: "[b1 · p.55] text" };

describe("explain.v3: the classification in force is told to the model", () => {
  it("between the item and the filing text, with who set it and the rule's reason", () => {
    const text = buildExplainPrompt({ ...base, classification: { operating: "non-operating", recurring: "recurring", treatment: "no adjustment", by: "rule", rule: "Below-operating-income rule: …" } });
    expect(text).toContain("Classification in force (set by a code rule):\n- operating: non-operating\n- recurring: recurring\n- treatment: no adjustment\n- code rule: Below-operating-income rule: …\n\nFiling text:");
  });

  it("without a classification, the prompt is v2's", () => {
    expect(buildExplainPrompt({ ...base, classification: null })).toBe(v2(base));
  });
});

describe("classificationInForce: what the desk sends", () => {
  const run = analystRun(nvdaRun);
  const id = (cat: string) => run.items.find((i) => i.category === cat)!.id;

  it("the AI's, a rule's (with its reason), the analyst's", () => {
    const lease = classificationInForce(id("operating_leases"), run.classifications![id("operating_leases")], run.journal)!;
    expect(lease).toMatchObject({ by: "rule", treatment: "capitalise as asset and debt (pre-ASC 842)" });
    expect(lease.rule).toMatch(/^Lease rule/);
    expect(classificationInForce(id("acquisition_costs"), run.classifications![id("acquisition_costs")], run.journal)).toMatchObject({ by: "ai", treatment: "add back to operating income", rule: null });
    expect(classificationInForce("none", null, run.journal)).toBeNull();
  });
});
