// free signals: https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it } from "vitest";
import { parseFiling, sectionAt } from "./document";

const HR = '<hr style="page-break-after:always">';
const page = (label: string, body: string) => `${body}<div>${label}</div>${HR}`;

// A miniature 10-K with the structures seen in real filings.
const FILING = [
  page(
    "2",
    "<table><tr><td>Item 7.</td><td>Management’s Discussion and Analysis</td><td>26</td></tr>" +
      "<tr><td>Consolidated Statements of Cash Flows</td><td>51</td></tr></table>",
  ),
  page(
    "26",
    "<div><b>Item 7. Management’s Discussion and Analysis of Financial Condition and Results of Operations</b></div>" +
      "<div>Inventory provisions totaled $59.4 million. Please see Note 13 of the Notes to the Consolidated Financial Statements.</div>",
  ),
  page("29", "<div>Note 12 of these Notes describes leases.</div><div>More MD&amp;A text.</div>"),
  page(
    "41",
    "<div><b>Item 7A. Quantitative and Qualitative Disclosures about Market Risk</b></div><div>Rates.</div>",
  ),
  page(
    "51",
    "<div>CONSOLIDATED STATEMENTS OF CASH FLOWS</div><div>(In thousands)</div>" +
      "<table><tr><td>Net gain on sale and disposal of long-lived assets and investments</td><td>(16,549</td><td>)</td></tr></table>",
  ),
  page("52", "<div>CONSOLIDATED STATEMENTS OF CASH FLOWS (Continued)</div><div>Financing.</div>"),
  page("53", "<div><b>Note 1 - Organization and Summary of Significant Accounting Policies</b></div><div>Policies.</div>"),
  page("61", "<div><b>Note 5 . Debt</b></div><div>Debt text.</div>"),
  page("76", "<div><b>Note 12.</b></div><div><b>Commitments and Contingencies</b></div><div>Leases.</div>"),
  page("84", "<div><b>Note 16 - Segment Information</b></div><div>Segments.</div><div>SIGNATURES</div><div>Signed.</div>"),
].join("");

const doc = parseFiling(FILING);
const byId = (id: string) => doc.sections.find((s) => s.id === id);

describe("findSections", () => {
  it("finds Item 7 in the body and ignores the table-of-contents row", () => {
    expect(byId("item-7")).toMatchObject({ kind: "item", number: "7", pageFrom: "26", pageTo: "29" });
    expect(doc.sections.filter((s) => s.id === "item-7")).toHaveLength(1);
  });

  it("titles an item from its heading text", () => {
    expect(byId("item-7")?.title).toBe("Management’s Discussion and Analysis of Financial Condition and Results of Operations");
  });

  it("ends Item 7 where Item 7A starts", () => {
    expect(byId("item-7a")?.pageFrom).toBe("41");
    expect(byId("item-7")!.end).toBe(byId("item-7a")!.start);
  });

  it("finds the cash flow statement by its uppercase heading, once, across its continuation page", () => {
    const cf = byId("stmt-cash-flows");
    expect(cf).toMatchObject({ kind: "statement", title: "Consolidated Statements of Cash Flows", pageFrom: "51", pageTo: "52" });
    expect(doc.blocks[cf!.start + 2]).toMatchObject({ kind: "table", rows: [["Net gain on sale and disposal of long-lived assets and investments", "(16,549)"]] });
  });

  it("reads Note headings in the '-', ' . ' and split 'Note 12.' + title styles", () => {
    expect(byId("note-1")).toMatchObject({ title: "Organization and Summary of Significant Accounting Policies", pageFrom: "53" });
    expect(byId("note-5")).toMatchObject({ title: "Debt", pageFrom: "61", pageTo: "61" });
    expect(byId("note-12")).toMatchObject({ title: "Commitments and Contingencies", pageFrom: "76", pageTo: "76" });
  });

  it("does not take cross-references for headings", () => {
    expect(doc.sections.filter((s) => s.kind === "note").map((s) => s.number)).toEqual(["1", "5", "12", "16"]);
  });

  it("stops the last note at SIGNATURES", () => {
    const n16 = byId("note-16")!;
    const inside = doc.blocks.slice(n16.start, n16.end).map((b) => (b.kind === "text" ? b.text : ""));
    expect(inside).toContain("Segments.");
    expect(inside).not.toContain("Signed.");
  });

  it("maps a block to its narrowest section", () => {
    const i = doc.blocks.findIndex((b) => b.kind === "text" && b.text === "Leases.");
    expect(sectionAt(doc.sections, i)?.id).toBe("note-12");
  });

  it("falls back to one 'Full filing' section when no heading is found", () => {
    const plain = parseFiling(page("1", "<div>Just text.</div>"));
    expect(plain.sections).toEqual([
      { id: "full", kind: "full", number: null, title: "Full filing", start: 0, end: 1, pageFrom: "1", pageTo: "1" },
    ]);
  });
});

describe("statement heading variants", () => {
  const table = "<table><tr><td>Revenue</td><td>1,000</td></tr></table>";
  const stmtPage = (label: string, heading: string, extra = "") => page(label, `<div><b>${heading}</b></div>${extra}<div>(In millions)</div>${table}`);
  const ids = (html: string) =>
    parseFiling(html)
      .sections.filter((s) => s.kind === "statement")
      .map((s) => s.id);

  it("reads Microsoft's headings (no 'Consolidated', 'X STATEMENTS')", () => {
    const html = [
      page("50", "<div><b>ITEM 8. FINANCIAL STATEMENTS AND SUPPLEMENTARY DATA</b></div>"),
      stmtPage("50", "INCOME STATEMENTS"),
      stmtPage("51", "COMPREHENSIVE INCOME STATEMENTS"),
      stmtPage("52", "BALANCE SHEETS"),
      stmtPage("53", "CASH FLOWS STATEMENTS"),
      stmtPage("54", "STOCKHOLDERS’ EQUITY STATEMENTS"),
      page("55", "<div><b>NOTES TO FINANCIAL STATEMENTS</b></div><div><b>NOTE 1 — ACCOUNTING POLICIES</b></div><div>Policies.</div>"),
    ].join("");
    expect(ids(html)).toEqual(["stmt-income", "stmt-comprehensive", "stmt-balance-sheet", "stmt-cash-flows", "stmt-equity"]);
    const doc = parseFiling(html);
    // The last statement stops at "Notes to Financial Statements"; Item 8 runs on.
    expect(doc.sections.find((s) => s.id === "stmt-equity")?.pageTo).toBe("54");
    expect(doc.sections.find((s) => s.id === "item-8")?.pageTo).toBe("55");
    expect(doc.sections.find((s) => s.id === "note-1")?.title).toBe("ACCOUNTING POLICIES");
  });

  it("reads Title Case headings (AMD) and other common wordings", () => {
    const html = [
      stmtPage("58", "Consolidated Statements of Operations"),
      stmtPage("59", "Consolidated Statements of Comprehensive Income (Loss)"),
      stmtPage("60", "Consolidated Statements of Financial Position"),
      stmtPage("61", "Consolidated Statements of Changes in Shareholders' Equity"),
      stmtPage("62", "Statements of Cash Flows"),
    ].join("");
    expect(ids(html)).toEqual(["stmt-income", "stmt-comprehensive", "stmt-balance-sheet", "stmt-equity", "stmt-cash-flows"]);
  });

  it("ends the statements at the first 'Notes to…' heading only, not at its per-page repeats", () => {
    const html = [
      stmtPage("51", "CONSOLIDATED STATEMENTS OF CASH FLOWS"),
      page("53", "<div>NOTES TO THE CONSOLIDATED FINANCIAL STATEMENTS</div><div><b>Note 1 - Organization</b></div><div>Policies.</div>"),
      page("84", "<div>NOTES TO THE CONSOLIDATED FINANCIAL STATEMENTS (Continued)</div><div><b>Note 16 - Segment Information</b></div><div>Segments.</div>"),
      page("85", "<div>NOTES TO THE CONSOLIDATED FINANCIAL STATEMENTS (Continued)</div><div>Acquisition-related costs, net.</div>"),
    ].join("");
    const doc = parseFiling(html);
    expect(doc.sections.find((s) => s.id === "stmt-cash-flows")?.pageTo).toBe("51");
    const i = doc.blocks.findIndex((b) => b.kind === "text" && b.text.startsWith("Acquisition-related"));
    expect(sectionAt(doc.sections, i)?.id).toBe("note-16");
  });

  it("accepts a '(Continued)' tail but keeps the first page as the start", () => {
    const html = [stmtPage("62", "CONSOLIDATED STATEMENTS OF CASH FLOWS"), stmtPage("63", "CONSOLIDATED STATEMENTS OF CASH FLOWS (Continued)")].join("");
    const cf = parseFiling(html).sections.find((s) => s.id === "stmt-cash-flows");
    expect(cf).toMatchObject({ pageFrom: "62", pageTo: "63" });
  });

  it("ignores look-alikes: MD&A headings, sentences and accounting-standard titles", () => {
    const html = page(
      "43",
      "<div><b>Cash Flows</b></div><div>Cash from operations increased.</div>" +
        "<div><b>Off-Balance Sheet Arrangements</b></div><div>None.</div>" +
        "<div>The following is a summary of certain Consolidated Statement of Operations data for 2025 and 2024:</div>" +
        "<div>Income Statement – Disaggregation of Income Statement Expenses</div>" +
        table,
    );
    expect(ids(html)).toEqual([]);
  });

  it("ignores table-of-contents rows, in a table or as a plain list", () => {
    const tocTable = page("2", "<table><tr><td>Income Statements</td><td>50</td></tr><tr><td>Cash Flows Statements</td><td>53</td></tr></table>");
    const tocList = page("47", "<div>Index to Financial Statements</div><div>Income Statements</div><div>Balance Sheets</div><div>Cash Flows Statements</div>");
    const html = [tocTable, tocList, stmtPage("50", "INCOME STATEMENTS"), stmtPage("52", "BALANCE SHEETS"), stmtPage("53", "CASH FLOWS STATEMENTS")].join("");
    const doc = parseFiling(html);
    expect(doc.sections.filter((s) => s.kind === "statement").map((s) => [s.id, s.pageFrom])).toEqual([
      ["stmt-income", "50"],
      ["stmt-balance-sheet", "52"],
      ["stmt-cash-flows", "53"],
    ]);
  });
});
