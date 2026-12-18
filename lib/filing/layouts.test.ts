// free signals: https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it } from "vitest";
import { findCrossReference, mainRange, pageRefs } from "./crossRef";
import { parseFiling } from "./document";

const HR = '<hr style="page-break-after:always">';
const page = (label: string, body: string) => `${body}<div>${label}</div>${HR}`;
const oneCell = (...cells: string[]) => `<table><tr>${cells.map((c) => `<td>${c}</td>`).join("")}</tr></table>`;
const BODY = "<div>" + "Revenue grew in every segment and the gross margin improved on a richer product mix. ".repeat(4) + "</div>";
const TABLE = "<table><tr><td>Net revenue</td><td>1,000</td></tr><tr><td>Cost of sales</td><td>(400</td><td>)</td></tr></table>";

// An annual-report layout (invented wording, Intel's shapes): chapter titles
// instead of "Item" headings, statement and note headings set in one-row
// tables, a contents table listing the notes, and a cross-reference index.
const ANNUAL_REPORT = [
  page("2", "<table><tr><td>Note 1: Basis of Presentation</td><td>62</td></tr><tr><td>Note 2: Accounting Policies</td><td>62</td></tr></table>"),
  page("13", oneCell("Management's Discussion and Analysis") + BODY),
  page("28", BODY),
  page("30", BODY),
  page("31", oneCell("Risk Factors") + BODY),
  page("47", oneCell("Quantitative and Qualitative Disclosures About Market Risk") + BODY),
  page("50", BODY),
  page("53", oneCell("Financial Statements and Supplementary Data") + BODY),
  page("57", oneCell("Consolidated Statements of Operations") + "<div>Years Ended</div>" + TABLE),
  page("60", oneCell("Consolidated Statements of Cash Flows") + "<div>Years Ended</div>" + TABLE),
  page("62", oneCell("Notes to Consolidated Financial Statements") + oneCell("Note 1 :", "Basis of Presentation") + BODY + oneCell("Note 2 :", "Accounting Policies") + BODY),
  page("68", BODY),
  page("96", oneCell("Note 3 — Commitments and Contingencies") + BODY),
  page("101", BODY),
  page("105", oneCell("Other Key Information") + BODY),
  page(
    "108",
    oneCell("Form 10-K Cross-Reference Index") +
      "<table>" +
      "<tr><td>Item 1.</td><td>Business:</td><td></td></tr>" +
      "<tr><td></td><td>General development of business</td><td>Pages 4-12</td></tr>" +
      "<tr><td>Item 1A.</td><td>Risk Factors</td><td>Pages 31-46</td></tr>" +
      "<tr><td>Item 5.</td><td>Market for Common Equity</td><td>Page 104</td></tr>" +
      "<tr><td>Item 7.</td><td>Management's Discussion and Analysis:</td><td></td></tr>" +
      "<tr><td></td><td>Liquidity and capital resources</td><td>Pages 28-30</td></tr>" +
      "<tr><td></td><td>Critical accounting estimates</td><td>Pages 30, 62-68</td></tr>" +
      "<tr><td></td><td>Results of operations</td><td>Pages 13-27</td></tr>" +
      "<tr><td>Item 7A.</td><td>Market Risk</td><td>Pages 47-48</td></tr>" +
      "<tr><td>Item 8.</td><td>Financial Statements</td><td>Pages 53-101</td></tr>" +
      "<tr><td>Item 9.</td><td>Changes in Accountants</td><td>(a)</td></tr>" +
      "<tr><td>Item 15.</td><td>Exhibits</td><td>Pages 102-104</td></tr>" +
      "</table>",
  ),
].join("");

describe("annual-report layout (no Item headings)", () => {
  const doc = parseFiling(ANNUAL_REPORT);
  const byId = (id: string) => doc.sections.find((s) => s.id === id);

  it("takes Items 7, 7A and 8 from the cross-reference index", () => {
    expect(byId("item-7")).toMatchObject({ pageFrom: "13", pageTo: "30", via: "cross-reference" });
    expect(byId("item-7a")).toMatchObject({ pageFrom: "47", pageTo: "47" /* p.48 is not in the fixture */, via: "cross-reference" });
    expect(byId("item-8")).toMatchObject({ pageFrom: "53", pageTo: "101", via: "cross-reference" });
  });

  it("finds statement headings set in one-row tables", () => {
    expect(byId("stmt-income")).toMatchObject({ pageFrom: "57" });
    expect(byId("stmt-cash-flows")).toMatchObject({ pageFrom: "60" });
  });

  it("reads 'Note 1 : | Title' and 'Note 3 — Title' headings, not the contents table", () => {
    expect(doc.sections.filter((s) => s.kind === "note").map((s) => [s.number, s.title, s.pageFrom])).toEqual([
      ["1", "Basis of Presentation", "62"],
      ["2", "Accounting Policies", "62"],
      ["3", "Commitments and Contingencies", "96"],
    ]);
  });

  it("ends the last note with Item 8", () => {
    expect(byId("note-3")).toMatchObject({ pageTo: "101" });
  });
});

describe("MD&A by chapter title", () => {
  it("is used when there is neither an Item 7 heading nor an index", () => {
    const doc = parseFiling(
      [
        page("2", oneCell("Management's Discussion and Analysis") + "<div>Overview</div>"),
        page("13", oneCell("Management's Discussion and Analysis") + BODY),
        page("20", BODY),
        page("57", "<div>CONSOLIDATED STATEMENTS OF CASH FLOWS</div>" + TABLE),
      ].join(""),
    );
    expect(doc.sections.find((s) => s.id === "item-7")).toMatchObject({ pageFrom: "13", pageTo: "20", via: "chapter-title" });
  });
});

describe("full-filing fallback", () => {
  it("is used only when nothing at all is found", () => {
    const doc = parseFiling(page("1", BODY) + page("2", BODY));
    expect(doc.sections.map((s) => s.id)).toEqual(["full"]);
  });
});

describe("cross-reference index", () => {
  it("reads page references and ignores notes and empty cells", () => {
    expect(pageRefs("Pages 30, 62-68")).toEqual([[30, 30], [62, 68]]);
    expect(pageRefs("Page 48")).toEqual([[48, 48]]);
    expect(pageRefs("53–101")).toEqual([[53, 101]]);
    expect(pageRefs("(a)")).toEqual([]);
    expect(pageRefs("Item 7")).toEqual([]);
  });

  it("chooses the largest run of pages outside Item 8", () => {
    const item = { number: "7", title: "", pages: [[28, 30], [30, 30], [62, 68], [13, 27]] as [number, number][] };
    expect(mainRange(item, [53, 101])).toEqual([13, 30]);
    expect(mainRange(item)).toEqual([13, 30]);
  });

  it("needs five Items with pages", () => {
    const doc = parseFiling(page("2", "<table><tr><td>Item 7.</td><td>MD&amp;A</td><td>26</td></tr></table>"));
    expect(findCrossReference(doc.blocks)).toBeNull();
  });
});

// Shapes found in the coverage run (docs/decisions.md), with invented wording.
describe("annual-report layouts from the coverage run", () => {
  const titled = (title: string) =>
    `<table><tr><td>${title}</td></tr><tr><td>Year ended December 31,</td></tr><tr><td>(in millions)</td><td>2025</td><td>2024</td></tr>` +
    "<tr><td>Net income</td><td>1,000</td><td>900</td></tr><tr><td>Depreciation</td><td>200</td><td>180</td></tr></table>";

  it("reads page numbers and chapters from running header tables, and letter-numbered notes (IBM)", () => {
    const header = (chapter: string, n: string) => oneCell(`${chapter} Example Industries Corporation and Subsidiary Companies`, n);
    const doc = parseFiling(
      [
        ["Management Discussion", "6", BODY],
        ["Management Discussion", "7", BODY],
        ["Consolidated Statement of Cash Flows", "45", TABLE],
        ["Notes to Consolidated Financial Statements", "46", "<div>NOTE A. SIGNIFICANT ACCOUNTING POLICIES</div>" + BODY],
        ["Notes to Consolidated Financial Statements", "47", "<div>NOTE B. LEASES</div>" + BODY],
      ]
        .map(([chapter, n, body]) => `<div>Table of Contents</div>${header(chapter, n)}${body}${HR}`)
        .join(""),
    );
    expect(doc.pages.map((p) => p.label)).toEqual(["6", "7", "45", "46", "47"]);
    expect(doc.sections.map((s) => [s.id, s.pageFrom, s.pageTo])).toEqual([
      ["item-7", "6", "7"],
      ["stmt-cash-flows", "45", "45"],
      ["note-A", "46", "46"],
      ["note-B", "47", "47"],
    ]);
  });

  it("finds statements titled inside their own table, and bare-numbered notes (Caterpillar, Progressive)", () => {
    const doc = parseFiling(
      [
        page("40", "<div>Results of operations</div><table><tr><td>Year ended December 31,</td></tr><tr><td>(in millions)</td><td>2025</td></tr><tr><td>Income statement</td></tr><tr><td>Net interest income</td><td>47</td></tr><tr><td>Noninterest income</td><td>36</td></tr></table>"),
        page("58", "<table><tr><td>STATEMENT 1</td><td>Example Inc.</td></tr><tr><td>Consolidated Results of Operations for the Years Ended December 31,</td></tr><tr><td>2025</td><td>2024</td></tr><tr><td>Sales</td><td>10</td></tr><tr><td>Profit</td><td>2</td></tr></table>"),
        page("60", titled("Consolidated Statement of Financial Position at December 31,")),
        page("63", titled("Consolidated Statement of Cash Flow for the Years Ended December 31,")),
        page("64", "<div>NOTES TO CONSOLIDATED FINANCIAL STATEMENTS</div><div>1.Operations and summary of significant accounting policies</div>" + BODY),
        page("67", "<div>2. SALES AND REVENUE RECOGNITION</div>" + BODY + "<div>4. Not in sequence</div>"),
      ].join(""),
    );
    const at = (id: string) => doc.sections.find((s) => s.id === id)?.pageFrom;
    expect([at("stmt-income"), at("stmt-balance-sheet"), at("stmt-cash-flows")]).toEqual(["58", "60", "63"]);
    expect(doc.sections.filter((s) => s.kind === "note").map((s) => [s.number, s.title])).toEqual([
      ["1", "Operations and summary of significant accounting policies"],
      ["2", "SALES AND REVENUE RECOGNITION"],
    ]);
  });

  it("never lets bare numbers displace 'Note N' headings", () => {
    const doc = parseFiling(
      page("50", "<div>Notes to Consolidated Financial Statements</div><div>(1)</div><div>Short footnote</div><div>Note 1 - Summary of Policies</div>" + BODY),
    );
    expect(doc.sections.filter((s) => s.kind === "note").map((s) => s.title)).toEqual(["Summary of Policies"]);
  });

  it("replaces a pointer Item 7 with the MD&A chapter, and ignores an MD&A subsection named like a statement (Chevron)", () => {
    const link = (title: string) => oneCell(title, "Financial Table of Contents");
    const doc = parseFiling(
      [
        page("30", "<div><b>Item 7. Management’s Discussion and Analysis</b></div><div>The index to MD&amp;A is presented in the Financial Table of Contents.</div><div><b>Item 8. Financial Statements</b></div><div>See the Financial Table of Contents.</div>"),
        page("35", link("Management’s Discussion and Analysis of Financial Condition and Results of Operations") + BODY),
        page("44", "<div>Consolidated Statement of Income</div><div>Comparative amounts are shown below.</div>" + TABLE),
        // MD&A runs on for many pages before the statements.
        ...Array.from({ length: 130 }, (_, k) => page(String(45 + Math.floor(k / 7)), `<div>Discussion ${k}.</div>`)),
        page("65", "<table><tr><td>Consolidated Statement of Income</td><td>Financial Table of Contents</td></tr><tr><td>Millions of dollars, except per-share amounts</td></tr></table>" + TABLE),
        page("66", link("Consolidated Balance Sheet") + TABLE),
        page("67", link("Consolidated Statement of Cash Flows") + TABLE),
      ].join(""),
    );
    const byId = (id: string) => doc.sections.find((s) => s.id === id);
    expect(byId("item-7")).toMatchObject({ pageFrom: "35", via: "chapter-title" });
    expect(byId("stmt-income")).toMatchObject({ pageFrom: "65" });
  });

  it("reads footers that put the number first (Wells Fargo, GE, Honeywell) and page headers with the company name (P&G)", () => {
    const pages = (make: (n: number) => string) => Array.from({ length: 4 }, (_, k) => `<div>Body ${k}.</div>${make(k + 10)}${HR}`).join("");
    expect(parseFiling(pages((n) => oneCell(String(n), "Example Bank &amp; Company"))).pages.map((p) => p.label)).toEqual(["10", "11", "12", "13"]);
    expect(parseFiling(pages((n) => `<div>${n} 2025 FORM 10-K</div>`)).pages.map((p) => p.label)).toEqual(["10", "11", "12", "13"]);
    expect(parseFiling(pages((n) => `<div>${n} Example International Inc.</div>`)).pages.map((p) => p.label)).toEqual(["10", "11", "12", "13"]);
    const headed = Array.from({ length: 4 }, (_, k) => `<div>${k % 2 ? `${k + 10} The Example Company` : `The Example Company ${k + 10}`}</div><div>Body ${k}.</div>${HR}`).join("");
    const doc = parseFiling(headed);
    expect(doc.pages.map((p) => p.label)).toEqual(["10", "11", "12", "13"]);
    expect(doc.blocks.map((b) => (b.kind === "text" ? b.text : ""))).toEqual(["Body 0.", "Body 1.", "Body 2.", "Body 3."]);
  });

  it("reads statement titles with the company, dates and units (J&J)", () => {
    const doc = parseFiling(
      page("43", "<div>Example &amp; Example and subsidiaries consolidated balance sheets At December 28, 2025 and December 29, 2024 (Dollars in Millions Except Share and Per Share Amounts) (Note 1)</div>" + TABLE) +
        page("44", "<div>Example &amp; Example and subsidiaries consolidated statements of earnings (Dollars and Shares in Millions Except Per Share Amounts) (Note 1)</div>" + TABLE) +
        page("47", "<div>Consolidated Statement of Cash Flows(a)</div>" + TABLE),
    );
    expect(doc.sections.map((s) => [s.id, s.pageFrom])).toEqual([
      ["stmt-balance-sheet", "43"],
      ["stmt-income", "44"],
      ["stmt-cash-flows", "47"],
    ]);
  });
});
