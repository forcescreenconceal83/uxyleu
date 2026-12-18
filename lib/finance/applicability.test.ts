// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it } from "vitest";
import alcy from "../../test/fixtures/xbrl/alcy-fy2025.json";
import jpm from "../../test/fixtures/xbrl/jpm-fy2025.json";
import nvda from "../../test/fixtures/xbrl/nvda-fy2015.json";
import sbux from "../../test/fixtures/xbrl/sbux-fy2024.json";
import { REFERENCE_ASSUMPTIONS } from "../reformulate/decisions";
import { NEGATIVE_EQUITY_NOTES, capitalScene } from "../reformulate/scene";
import { FINANCIAL_TEXT, SPAC_TEXT, applicability } from "./applicability";
import type { FactSet } from "./facts";
import { computeReformulation } from "./reformulation";

describe("SIC screening (step 1)", () => {
  it("blank checks are blocked, banks and insurers get the banner, operating companies nothing", () => {
    // Alchemy Investments Acquisition Corp 1 (SIC 6770, 0001104659-26-041050); JPMorgan Chase (6021); PTC (7372).
    expect(applicability("6770")).toEqual({ kind: "blocked", badge: "Blank check (SPAC)", text: SPAC_TEXT });
    expect(applicability("6021")).toEqual({ kind: "financial", badge: "Bank / insurer", text: FINANCIAL_TEXT });
    expect(applicability("6331").kind).toBe("financial");
    expect(applicability("6499").kind).toBe("financial");
    expect(applicability("6500").kind).toBe("operating");
    expect(applicability("7372").kind).toBe("operating");
    expect(applicability(null).kind).toBe("operating");
  });

  it("JPMorgan's statements do not fit the method (no current subtotals): shown for illustration only", () => {
    const r = computeReformulation(jpm as FactSet, [], REFERENCE_ASSUMPTIONS);
    expect(r.blocking.some((b) => /subtotal not reported/.test(b))).toBe(true);
  });
});

describe("why equity is negative", () => {
  it("Starbucks FY2024: buybacks (PaymentsForRepurchaseOfCommonStock)", () => {
    const r = computeReformulation(sbux as FactSet, [], REFERENCE_ASSUMPTIONS);
    expect(r.current.statements.equityReason).toBe("buybacks");
    const s = capitalScene(r.current, null);
    expect(s.negativeEquity).toBe(true);
    expect(s.negativeEquityNote).toBe(NEGATIVE_EQUITY_NOTES.buybacks);
  });

  it("Alchemy (a SPAC): redeemable shares outside equity — a financing claim in total capital", () => {
    const r = computeReformulation(alcy as unknown as FactSet, [], REFERENCE_ASSUMPTIONS);
    const st = r.current.statements;
    expect(st.equityReason).toBe("temporaryEquity");
    expect(st.temporaryEquity!.valueM).toBeGreaterThan(0);
    expect(r.current.bs.totalCapitalM).toBeCloseTo(r.current.bs.netDebtM + r.current.bs.equityM + st.temporaryEquity!.valueM, 9);
    expect(capitalScene(r.current, null).negativeEquityNote).toBe("Shares that investors can redeem are classified outside equity (temporary equity), so equity looks negative.");
  });

  it("neither: liabilities exceed assets", () => {
    const set = nvda as FactSet;
    const strip = { ...set, facts: set.facts.filter((f) => !/Repurchase|Treasury|TemporaryEquity/.test(f.tag)) };
    expect(computeReformulation(strip, [], REFERENCE_ASSUMPTIONS).current.statements.equityReason).toBe("liabilities");
    expect(NEGATIVE_EQUITY_NOTES.liabilities).toBe("Liabilities exceed assets.");
  });
});
