// free signals: https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it } from "vitest";
import { parseFiling } from "./document";
import { balanceSheetLeaseLine, detectLeaseRegime, fiscalYearStart, regimeByDate } from "./leaseRegime";

const HR = '<hr style="page-break-after:always">';
const page = (label: string, body: string) => `${body}<div>${label}</div>${HR}`;
const balanceSheet = (rows: string[]) =>
  page(
    "50",
    "<div>CONSOLIDATED BALANCE SHEETS</div><div>(In millions)</div><table>" +
      ["Property and equipment, net | 100", ...rows, "Total assets | 1,000"]
        .map((r) => `<tr>${r.split(" | ").map((c) => `<td>${c}</td>`).join("")}</tr>`)
        .join("") +
      "</table>",
  );
const doc = (rows: string[]) => parseFiling(balanceSheet(rows) + page("51", "<div><b>Note 1 - Policies</b></div><div>Text.</div>"));

describe("regime by date (fiscal years beginning after 15 Dec 2018)", () => {
  it("derives the fiscal-year start from the period end", () => {
    expect(fiscalYearStart("2015-01-25")).toBe("2014-01-26");
    expect(fiscalYearStart("2025-06-30")).toBe("2024-07-01");
    expect(fiscalYearStart("2019-12-31")).toBe("2019-01-01");
    expect(fiscalYearStart("bad")).toBeNull();
  });

  it("puts the boundary at a start on 16 Dec 2018", () => {
    expect(regimeByDate("2019-12-14")).toBe("asc840"); // year from 2018-12-15
    expect(regimeByDate("2019-12-15")).toBe("asc842"); // year from 2018-12-16
    expect(regimeByDate("2019-12-31")).toBe("asc842"); // calendar 2019
    expect(regimeByDate("2019-06-30")).toBe("asc840"); // year from 1 Jul 2018
    expect(regimeByDate("2020-01-26")).toBe("asc842"); // NVIDIA FY2020, year from 28 Jan 2019
    expect(regimeByDate("2015-01-25")).toBe("asc840"); // NVIDIA FY2015
  });
});

describe("balance-sheet evidence", () => {
  it("finds the lease lines in each wording seen in real filings", () => {
    expect(balanceSheetLeaseLine(doc(["Operating lease right-of-use assets | 24,823"]))).toBe("Operating lease right-of-use assets | 24,823");
    expect(balanceSheetLeaseLine(doc(["Operating lease assets | 13,588"]))).toBe("Operating lease assets | 13,588");
    expect(balanceSheetLeaseLine(doc(["Operating lease liabilities | 11,691"]))).toBe("Operating lease liabilities | 11,691");
    expect(balanceSheetLeaseLine(doc(["Operating lease ROU assets | 2,000"]))).toBe("Operating lease ROU assets | 2,000");
  });

  it("ignores lease wording outside the balance sheet", () => {
    const html = balanceSheet([]) + page("76", "<div><b>Note 12 - Leases</b></div><div>Operating lease right-of-use assets are reviewed.</div>");
    expect(balanceSheetLeaseLine(parseFiling(html))).toBeNull();
  });
});

describe("detectLeaseRegime", () => {
  it("pre-ASC 842 filing without lease assets (NVIDIA FY2015): capitalisation candidate", () => {
    const r = detectLeaseRegime(doc([]), "2015-01-25");
    expect(r).toMatchObject({ regime: "asc840", basis: "confirmed", fiscalYearStart: "2014-01-26", evidence: null });
    expect(r.itemTag).toBe("Off-balance-sheet (pre-ASC 842) — candidate for capitalisation");
  });

  it("ASC 842 year with a right-of-use line (Microsoft FY2025): confirmed, no capitalisation", () => {
    const r = detectLeaseRegime(doc(["Operating lease right-of-use assets | 24,823"]), "2025-06-30");
    expect(r).toMatchObject({ regime: "asc842", basis: "confirmed" });
    expect(r.itemTag).toBe("Already on balance sheet (ASC 842) — no capitalisation, avoid double counting");
  });

  it("Alphabet's wording confirms ASC 842 too", () => {
    expect(detectLeaseRegime(doc(["Operating lease assets | 13,588"]), "2025-12-31")).toMatchObject({ regime: "asc842", basis: "confirmed" });
  });

  it("detects early adoption (June 2019 year-end with lease assets)", () => {
    const r = detectLeaseRegime(doc(["Operating lease right-of-use assets | 7,379"]), "2019-06-30");
    expect(r).toMatchObject({ regime: "asc842", basis: "early_adoption" });
    expect(r.summary).toMatch(/adopted early/);
  });

  it("flags an ASC 842 year with no lease line found", () => {
    const r = detectLeaseRegime(doc([]), "2025-12-31");
    expect(r).toMatchObject({ regime: "asc842", basis: "date_only" });
    expect(r.summary).toMatch(/check$/);
  });
});

describe("Notes evidence (lease assets folded into other balance-sheet lines, as Apple does)", () => {
  const appleLike = (noteBody: string) =>
    parseFiling(balanceSheet(["Other non-current assets | 74,834"]) + page("44", `<div><b>Note 9 - Leases</b></div>${noteBody}`));

  it("confirms ASC 842 from a right-of-use row in a Note table", () => {
    const r = detectLeaseRegime(
      appleLike("<table><tr><td>Right-of-use assets:</td></tr><tr><td>Operating leases</td><td>Other non-current assets</td><td>$11,205</td></tr><tr><td>Total right-of-use assets</td><td>$12,238</td></tr></table>"),
      "2025-09-27",
    );
    expect(r).toMatchObject({ regime: "asc842", basis: "confirmed", evidence: "Note 9: Total right-of-use assets | $12,238" });
    expect(r.summary).toMatch(/Note table row/);
  });

  it("does not take a sentence about the upcoming standard as evidence", () => {
    const r = detectLeaseRegime(appleLike("<div>The new standard will require right-of-use assets on the balance sheet.</div>"), "2017-09-30");
    expect(r).toMatchObject({ regime: "asc840", basis: "confirmed" });
  });
});
