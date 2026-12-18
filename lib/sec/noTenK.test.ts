// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it } from "vitest";
import { noTenKMessage, noTenKReason, signalForms } from "./noTenK";
import { extractTenKs, type FilingColumns } from "./parse";

/** Submissions columns with one row per form (other columns are placeholders). */
function cols(forms: string[]): FilingColumns {
  return {
    accessionNumber: forms.map((_, i) => `0000000000-26-${String(i).padStart(6, "0")}`),
    filingDate: forms.map(() => "2026-11-19"),
    reportDate: forms.map(() => "2026-09-30"),
    form: forms,
    primaryDocument: forms.map((_, i) => `doc${i}.htm`),
  };
}

describe("noTenKMessage", () => {
  it("foreign filer (20-F) keeps the 20-F message", () => {
    const forms = signalForms(cols(["20-F", "6-K", "6-K", "20-F/A"]));
    expect(noTenKReason(forms)).toEqual({ kind: "foreign", form: "20-F" });
    expect(noTenKMessage({ name: "Foreign Co", fiscalYearEnd: "1231", forms })).toBe(
      "Foreign Co has no 10-K on EDGAR. Foreign companies file a 20-F instead, which Footnote doesn’t analyse.",
    );
  });

  it("names the 40-F for a Canadian filer", () => {
    const forms = signalForms(cols(["40-F", "6-K"]));
    expect(noTenKMessage({ name: "Maple Co", fiscalYearEnd: "1231", forms })).toContain("file a 40-F instead");
  });

  it("20-F wins over an older F-1", () => {
    expect(noTenKReason(["F-1", "424B4", "20-F"])).toEqual({ kind: "foreign", form: "20-F" });
  });

  it("newly listed US company (S-1 + 424B4, no 10-K)", () => {
    const c = cols(["S-1", "S-1/A", "424B4", "8-K", "3", "4"]);
    expect(extractTenKs(2130357, c)).toEqual([]);
    const forms = signalForms(c);
    expect(noTenKReason(forms)).toEqual({ kind: "newlyListed", prospectus: "S-1" });
    expect(noTenKMessage({ name: "New Listing, PBC", fiscalYearEnd: "1231", forms })).toBe(
      "New Listing, PBC has no 10-K on EDGAR yet. It listed recently: newly public companies file their first 10-K after their first full fiscal year (fiscal year ends December). Footnote doesn’t analyse IPO prospectuses (S-1).",
    );
  });

  it("uses the company's own fiscal-year-end month, and omits it when unknown", () => {
    expect(noTenKMessage({ name: "X", fiscalYearEnd: "0630", forms: ["424B4"] })).toContain("(fiscal year ends June)");
    const noMonth = noTenKMessage({ name: "X", fiscalYearEnd: null, forms: ["S-1"] });
    expect(noMonth).not.toContain("fiscal year ends");
    expect(noMonth).toContain("first full fiscal year. Footnote");
  });

  it("newly listed foreign company (F-1, no 20-F yet) will file a 20-F", () => {
    const forms = signalForms(cols(["F-1", "F-1/A", "424B4", "6-K"]));
    expect(noTenKReason(forms)).toEqual({ kind: "newlyListed", prospectus: "F-1" });
    expect(noTenKMessage({ name: "Overseas Ltd", fiscalYearEnd: "1231", forms })).toBe(
      "Overseas Ltd has no annual report on EDGAR yet. It listed recently as a foreign company: it will file a 20-F, which Footnote doesn’t analyse.",
    );
  });

  it("no relevant forms → neutral fallback", () => {
    const forms = signalForms(cols(["8-K", "3", "4", "D"]));
    expect(forms).toEqual([]);
    expect(noTenKReason(forms)).toEqual({ kind: "none" });
    expect(noTenKMessage({ name: "Quiet Corp", fiscalYearEnd: "1231", forms })).toBe(
      "Quiet Corp has no 10-K on EDGAR, so Footnote can’t analyse it.",
    );
  });

  it("a 10-K filer like NVIDIA is unaffected: its 10-Ks are still listed and it has no signal forms", () => {
    const c = cols(["10-K", "10-Q", "8-K", "4"]);
    const tenKs = extractTenKs(1045810, c);
    expect(tenKs.map((f) => f.form)).toEqual(["10-K"]);
    expect(signalForms(c)).toEqual([]);
  });
});
