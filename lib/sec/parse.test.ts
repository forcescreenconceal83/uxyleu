import { describe, expect, it } from "vitest";
import {
  extractTenKs,
  filingDocumentUrl,
  findTicker,
  padCik,
  sortFilings,
  submissionsUrl,
  type FilingColumns,
} from "./parse";

const NVDA_CIK = 1045810;

describe("padCik", () => {
  it("zero-pads to 10 digits", () => {
    expect(padCik(NVDA_CIK)).toBe("0001045810");
    expect(padCik("320193")).toBe("0000320193");
  });
  it("rejects empty or over-long input", () => {
    expect(() => padCik("")).toThrow();
    expect(() => padCik("12345678901")).toThrow();
  });
});

describe("URLs", () => {
  it("builds the submissions URL", () => {
    expect(submissionsUrl(NVDA_CIK)).toBe("https://data.sec.gov/submissions/CIK0001045810.json");
  });
  it("strips dashes from the accession number and the CIK padding", () => {
    expect(filingDocumentUrl("0001045810", "0001045810-15-000036", "nvda-2015x10k.htm")).toBe(
      "https://www.sec.gov/Archives/edgar/data/1045810/000104581015000036/nvda-2015x10k.htm",
    );
  });
});

describe("findTicker", () => {
  const table = {
    "0": { cik_str: NVDA_CIK, ticker: "NVDA", title: "NVIDIA CORP" },
    "1": { cik_str: 849399, ticker: "GEN", title: "Gen Digital Inc." },
  };
  it("matches case-insensitively", () => {
    expect(findTicker(table, " nvda ")?.cik_str).toBe(NVDA_CIK);
  });
  it("returns null for an unknown ticker", () => {
    expect(findTicker(table, "ZZZZ")).toBeNull();
  });
});

describe("extractTenKs / sortFilings", () => {
  const cols: FilingColumns = {
    accessionNumber: [
      "0001045810-16-000205",
      "0001045810-15-000040",
      "0001045810-15-000036",
      "0001045810-14-000012",
    ],
    filingDate: ["2016-03-17", "2015-03-20", "2015-03-12", "2014-03-13"],
    reportDate: ["2016-01-31", "", "2015-01-25", "2014-01-26"],
    form: ["10-K", "4", "10-K", "10-K/A"],
    primaryDocument: ["nvda-2016x10k.htm", "xslF345X03/doc4.xml", "nvda-2015x10k.htm", "a.htm"],
  };

  it("keeps only 10-K and 10-K/A rows and flags amendments", () => {
    const rows = extractTenKs(NVDA_CIK, cols);
    expect(rows.map((r) => r.accessionNumber)).toEqual([
      "0001045810-16-000205",
      "0001045810-15-000036",
      "0001045810-14-000012",
    ]);
    expect(rows.map((r) => r.isAmendment)).toEqual([false, false, true]);
    expect(rows[1]).toMatchObject({ form: "10-K", reportDate: "2015-01-25" });
    expect(rows[1].url).toContain("/1045810/000104581015000036/nvda-2015x10k.htm");
  });

  it("deduplicates and sorts newest first", () => {
    const rows = extractTenKs(NVDA_CIK, cols);
    const sorted = sortFilings([rows[2], ...rows, rows[0]]);
    expect(sorted.map((r) => r.filingDate)).toEqual(["2016-03-17", "2015-03-12", "2014-03-13"]);
  });
});
