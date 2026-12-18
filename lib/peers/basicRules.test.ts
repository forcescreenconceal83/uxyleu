import { describe, expect, it } from "vitest";
import type { MappedLine } from "../finance/mapping";
import type { LeaseLocation } from "../finance/printedLines";
import type { Reformulation } from "../finance/reformulation";
import type { OpenLine } from "../reformulate/lineProposals";
import { leasePlacements, otherLiabilitiesRule } from "./basicRules";

const line = (key: string, label: string, valueM: number, extra: Partial<MappedLine> = {}): MappedLine => ({ key, label, valueM, source: null, status: "mapped", ...extra });
const face = (tag: string) => ({ face: { tag, parentLabel: null, source: "inline XBRL" as const } });

/** A one-year reformulation with a current-liabilities section (only what the rule reads). */
const run = (lines: MappedLine[]) => ({ current: { period: "current", end: "2025-12-27", statements: { sections: [{ key: "cl", lines }] } }, prior: null }) as unknown as Reformulation;

const loc = (element: string, located: string, end = "2025-12-27"): LeaseLocation => ({ element, end, located: [located] });

// AMD FY2025: the current operating lease liability (159) is not on the face; two lines could hold it.
const amd = () => [
  line("accrued", "Accrued liabilities", 5250, { side: "operating", ...face("us-gaap:AccruedLiabilitiesCurrent") }),
  line("otherCl", "Other current liabilities", 402, { side: "operating", ...face("us-gaap:OtherLiabilitiesCurrent") }),
  line("opLeaseCurrent", "Operating lease liabilities (current, ASC 842)", 159, { side: "financial", status: "needs_mapping" }),
];

describe("leasePlacements: where the filing's XBRL says the lease liability is", () => {
  it("an operating line: carved out of it", () => {
    const [p] = leasePlacements(run(amd()), [loc("OperatingLeaseLiabilityCurrent", "OtherLiabilitiesCurrent")]);
    expect(p.choice).toEqual({ kind: "container", period: "current", section: "cl", line: "opLeaseCurrent", container: "otherCl", by: "rule" });
    expect(p.side).toBe("operating");
  });

  it("a financial line (Micron's current debt): placed there, net debt unchanged", () => {
    const lines = [line("currentDebt", "Current portion of long-term debt", 560, { side: "financial", ...face("us-gaap:DebtCurrent") }), line("finLeaseCurrent", "Finance lease liabilities (current)", 560, { side: "financial", status: "needs_mapping" })];
    const [p] = leasePlacements(run(lines), [loc("FinanceLeaseLiabilityCurrent", "DebtCurrent")]);
    expect(p.choice).toMatchObject({ container: "currentDebt" });
    expect(p.side).toBe("financial");
  });

  it("overrides a carve-out the single-home assumption made elsewhere", () => {
    const lines = [line("otherCl", "Other current liabilities", 243, { side: "operating", carvedOut: [{ key: "opLeaseCurrent", valueM: 159 }], ...face("us-gaap:OtherLiabilitiesCurrent") }), line("accrued", "Accrued liabilities", 5250, { side: "operating", ...face("us-gaap:AccruedLiabilitiesCurrent") }), line("opLeaseCurrent", "Operating lease liabilities (current, ASC 842)", 159, { side: "financial", status: "carved", carvedFrom: "otherCl" })];
    expect(leasePlacements(run(lines), [loc("OperatingLeaseLiabilityCurrent", "AccruedLiabilitiesCurrent")])[0].choice).toMatchObject({ container: "accrued" });
  });

  it("the prior year's column follows a location tagged on the current year only", () => {
    const r = { ...run(amd()), prior: { period: "prior", end: "2024-12-28", statements: { sections: [{ key: "cl", lines: amd() }] } } } as unknown as Reformulation;
    expect(leasePlacements(r, [loc("OperatingLeaseLiabilityCurrent", "OtherLiabilitiesCurrent")]).map((p) => p.period)).toEqual(["current", "prior"]);
  });

  it("nothing is guessed: no location, a line not on the balance sheet, a line too small, a line with no side yet", () => {
    expect(leasePlacements(run(amd()), [])).toEqual([]);
    expect(leasePlacements(run(amd()), [loc("OperatingLeaseLiabilityCurrent", "OtherAccruedLiabilitiesCurrent")])).toEqual([]);
    const small = amd().map((l) => (l.key === "otherCl" ? { ...l, valueM: 100 } : l));
    expect(leasePlacements(run(small), [loc("OperatingLeaseLiabilityCurrent", "OtherLiabilitiesCurrent")])).toEqual([]);
    const noSide = amd().map((l) => (l.key === "otherCl" ? { ...l, side: undefined } : l));
    expect(leasePlacements(run(noSide), [loc("OperatingLeaseLiabilityCurrent", "OtherLiabilitiesCurrent")])).toEqual([]);
  });

  it("a lease liability that is a line of its own on the face is left alone", () => {
    const lines = [line("opLeaseCurrent", "Operating lease liabilities (current, ASC 842)", 159, { side: "financial", ...face("us-gaap:OperatingLeaseLiabilityCurrent") })];
    expect(leasePlacements(run(lines), [loc("OperatingLeaseLiabilityCurrent", "OperatingLeaseLiabilityCurrent")])).toEqual([]);
  });
});

const open = (label: string, tag: string | null, section: OpenLine["section"] = "ncl"): OpenLine => ({ key: `side:current:${section}:face_x`, period: "current", section, kind: "side", lineKey: "face_x", label, valueM: 4911, tag, line: line("face_x", label, 4911) });

describe("otherLiabilitiesRule: a generic “Other liabilities” line", () => {
  it("Qualcomm's us-gaap:OtherLiabilities → operating, by rule", () => {
    const p = otherLiabilitiesRule(open("Other liabilities", "us-gaap:OtherLiabilities"))!;
    expect(p).toMatchObject({ by: "rule", side: "operating", needsConfirm: false });
    expect(p.reason).toContain("Mauboussin & Callahan, 2022");
  });

  it("by its label when the company uses its own element", () => {
    expect(otherLiabilitiesRule(open("Other long-term liabilities", "abc:MiscLiabs"))?.side).toBe("operating");
  });

  it("not when a word rule decides (debt-like words make it financing) or another kind of line", () => {
    expect(otherLiabilitiesRule(open("Other long-term debt", "us-gaap:OtherLongTermDebtNoncurrent"))).toBeNull();
    expect(otherLiabilitiesRule(open("Other liabilities", "us-gaap:OtherLiabilities", "nca"))).toBeNull();
    expect(otherLiabilitiesRule(open("Noncurrent unearned government incentives", "us-gaap:GovernmentAssistanceLiabilityNoncurrent"))).toBeNull();
  });
});
