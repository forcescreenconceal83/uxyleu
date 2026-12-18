// free signals: https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it } from "vitest";
import alcy from "../../test/fixtures/xbrl/alcy-fy2025.json";
import jpm from "../../test/fixtures/xbrl/jpm-fy2025.json";
import nvda from "../../test/fixtures/xbrl/nvda-fy2015.json";
import o from "../../test/fixtures/xbrl/o-fy2025.json";
import { REIT_TEXT, applicability } from "../finance/applicability";
import type { FactSet } from "../finance/facts";
import { ALL_TAGS } from "../finance/tags";
import { SIGNAL_SHARE, dataSignals, fitFrom, temporaryEquityFromFacts } from "./applicability";
import { SIGNAL_TAGS } from "./signals";

const set = (x: unknown) => x as FactSet;

describe("applicability from the data (step 7)", () => {
  it("the facts route sends the signal tags", () => {
    for (const t of SIGNAL_TAGS) expect(ALL_TAGS.has(t)).toBe(true);
  });

  it("REITs (SIC 6798) get their banner", () => {
    expect(applicability("6798")).toEqual({ kind: "reit", badge: "REIT", text: REIT_TEXT });
    expect(REIT_TEXT).toBe("Real-estate investment trusts are measured differently (funds from operations); results are for illustration only.");
  });

  it("JPMorgan: deposits above 30% of total assets", () => {
    const s = dataSignals(set(jpm));
    expect(s.map((x) => x.kind)).toContain("bank");
    expect(s[0].tag).toBe("Deposits");
    expect(SIGNAL_SHARE).toBe(0.3);
  });

  it("Alchemy: a trust account, no revenue and redeemable shares make a SPAC; without the redeemable shares, not", () => {
    expect(dataSignals(set(alcy), 8.8).map((x) => x.kind)).toEqual(["spac"]);
    expect(dataSignals(set(alcy), 0)).toEqual([]);
    // Before step 4, from the facts alone (liabilities and equity − liabilities − equity).
    expect(temporaryEquityFromFacts(set(alcy))).toBeGreaterThan(0);
    expect(dataSignals(set(alcy)).map((x) => x.kind)).toEqual(["spac"]);
    expect(temporaryEquityFromFacts(set(nvda))).toBe(0);
  });

  it("an operating company and a REIT show no signal", () => {
    expect(dataSignals(set(nvda))).toEqual([]);
    expect(dataSignals(set(o), 100)).toEqual([]);
    expect(dataSignals(set(o))).toEqual([]);
  });

  it("insurance reserves count as an insurer signal", () => {
    const base = set(nvda);
    const assets = base.facts.find((f) => f.tag === "Assets" && f.end === base.periodEnd)!;
    const facts = { ...base, facts: [...base.facts, { ...assets, tag: "LiabilityForFuturePolicyBenefits", val: assets.val * 0.4 }] };
    expect(dataSignals(facts).map((x) => x.kind)).toEqual(["insurer"]);
    expect(fitFrom("3674", facts)).toMatchObject({ disagree: true, applicability: { kind: "financial" } });
  });

  it("SIC and data agree: no disagreement; they disagree: both reasons, the stricter treatment applies", () => {
    expect(fitFrom("6021", set(jpm))).toMatchObject({ disagree: false, applicability: { kind: "financial" } });
    expect(fitFrom("3674", set(nvda))).toMatchObject({ disagree: false, applicability: { kind: "operating" } });
    const f = fitFrom("7372", set(jpm));
    expect(f.disagree).toBe(true);
    expect(f.applicability.kind).toBe("financial");
    expect(f.reason).toMatch(/^SIC 7372 says an operating company; the data says a bank: Customer deposits are/);
    const spac = fitFrom("7372", set(alcy), 8.8);
    expect(spac.applicability.kind).toBe("blocked");
    expect(fitFrom("6798", set(o), 100)).toMatchObject({ disagree: false, applicability: { kind: "reit" } });
  });
});
