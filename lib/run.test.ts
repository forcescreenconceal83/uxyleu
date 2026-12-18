// free signals: https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it } from "vitest";
import { filingTextUrl, pickFiscalYear } from "./run";
import type { TenKFiling } from "./sec/parse";

const filing = (accessionNumber: string, reportDate: string, isAmendment = false): TenKFiling => ({
  form: isAmendment ? "10-K/A" : "10-K",
  accessionNumber,
  filingDate: "",
  reportDate,
  primaryDocument: "",
  isAmendment,
  url: "",
});

describe("pickFiscalYear", () => {
  const filings = [
    filing("a-2016", "2016-01-31"),
    filing("a-2015-amend", "2015-01-25", true),
    filing("0001045810-15-000036", "2015-01-25"),
    filing("a-2014", "2014-01-26"),
  ];

  it("prefers the original 10-K of that fiscal year", () => {
    expect(pickFiscalYear(filings, 2015)?.accessionNumber).toBe("0001045810-15-000036");
  });
  it("falls back to an amendment, then null", () => {
    expect(pickFiscalYear([filings[1]], 2015)?.accessionNumber).toBe("a-2015-amend");
    expect(pickFiscalYear(filings, 2009)).toBeNull();
  });
});

describe("filingTextUrl", () => {
  it("carries the parser version, so a browser-cached parse from an older parser is never reused", async () => {
    const { PARSER_VERSION } = await import("./filing/version");
    const url = new URL(filingTextUrl(789019, "0000950170-25-100235", "msft-20250630.htm"), "http://x");
    expect(url.pathname).toBe("/api/sec/filing");
    expect(Object.fromEntries(url.searchParams)).toEqual({ cik: "789019", accession: "0000950170-25-100235", doc: "msft-20250630.htm", v: PARSER_VERSION });
  });
});
