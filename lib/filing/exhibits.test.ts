import { describe, expect, it } from "vitest";
import { planChunks } from "../ai/chunks";
import { sourceLabel } from "../ai/evaluate";
import { parseFiling } from "./document";
import { exhibit13FromIndex, incorporatesExhibit13, mergeExhibit, pageRef, pageSpan } from "./exhibits";

const HR = '<hr style="page-break-after:always">';
const page = (label: string, body: string) => `${body}<div>${label}</div>${HR}`;
const BODY = "<div>" + "Net revenue rose on higher volumes and pricing across every segment of the business. ".repeat(4) + "</div>";
const TABLE = "<table><tr><td>Net income</td><td>1,000</td></tr><tr><td>Depreciation</td><td>200</td></tr></table>";

// Items 7 and 8 point to the Annual Report (invented wording, Wells Fargo's shape).
const PRIMARY = [
  page("1", "<div><b>Item 1. Business</b></div>" + BODY),
  page(
    "10",
    "<div><b>Item 7. Management’s Discussion and Analysis</b></div>" +
      "<div>Information in response to this Item 7 can be found in the 2025 Annual Report to Shareholders under “Financial Review.” That information is incorporated into this item by reference.</div>" +
      "<div><b>Item 8. Financial Statements and Supplementary Data</b></div>" +
      "<div>The financial statements are incorporated by reference from our Annual Report.</div>",
  ),
  page("11", "<div><b>Item 9. Changes in Accountants</b></div><div>None.</div>"),
].join("");

const EXHIBIT = [
  page("2", "<div>Financial Review</div>" + BODY),
  page("3", BODY),
  page("40", "<div>Consolidated Statement of Cash Flows</div>" + TABLE),
  page("41", "<div>Notes to Financial Statements</div><div>Note 1: Summary of Significant Accounting Policies</div>" + BODY),
].join("");

const INDEX = `<table>
  <tr><th>Seq</th><th>Description</th><th>Document</th><th>Type</th><th>Size</th></tr>
  <tr><td>1</td><td>10-K</td><td><a href="/Archives/x/wfc-20251231.htm">wfc-20251231.htm</a> &nbsp;&nbsp;<span>iXBRL</span></td><td>10-K</td><td>1077083</td></tr>
  <tr><td>5</td><td>EX-13</td><td><a href="/ix?doc=/Archives/x/wfc-1231x2025xex13.htm">wfc-1231x2025xex13.htm</a> &nbsp;&nbsp;<span>iXBRL</span></td><td>EX-13</td><td>4525399</td></tr>
  <tr><td>6</td><td>EX-21</td><td><a href="/Archives/x/ex21.htm">ex21.htm</a></td><td>EX-21</td><td>9149</td></tr>
</table>`;

describe("incorporation by reference (Exhibit 13)", () => {
  const primary = parseFiling(PRIMARY);

  it("is detected in Items 7 and 8", () => {
    expect(incorporatesExhibit13(primary)).toBe(true);
    expect(incorporatesExhibit13(parseFiling(page("26", "<div><b>Item 7. MD&amp;A</b></div>" + BODY)))).toBe(false);
    // Symantec FY2015: the statements are in Item 15 of the same document.
    const sameDoc =
      "<div><b>Item 8. Financial Statements and Supplementary Data</b></div>" +
      "<div>The Consolidated Financial Statements and related disclosures included in Part IV, Item 15 of this annual report are incorporated by reference into this Item 8.</div>";
    expect(incorporatesExhibit13(parseFiling(page("42", sameDoc)))).toBe(false);
  });

  it("finds the EX-13 document in the filing index, iXBRL tag and all", () => {
    expect(exhibit13FromIndex(INDEX)).toBe("wfc-1231x2025xex13.htm");
    expect(exhibit13FromIndex(INDEX.replace(/EX-13/g, "EX-99"))).toBeNull();
  });

  describe("merged", () => {
    const doc = mergeExhibit(primary, parseFiling(EXHIBIT));
    const byId = (id: string) => doc.sections.find((s) => s.id === id);

    it("replaces the Item 7 pointer with the exhibit's MD&A", () => {
      expect(doc.sections.filter((s) => s.id === "item-7")).toHaveLength(1);
      expect(byId("item-7")).toMatchObject({ source: "Exhibit 13", pageFrom: "EX13-2", via: "chapter-title" });
      expect(byId("item-8")).toMatchObject({ pageFrom: "10" });
    });

    it("labels exhibit pages and blocks with the exhibit", () => {
      const cf = byId("stmt-cash-flows")!;
      expect(cf).toMatchObject({ source: "Exhibit 13", pageFrom: "EX13-40" });
      expect(doc.blocks[cf.start]).toMatchObject({ source: "Exhibit 13", page: "EX13-40" });
      expect(doc.blocks[0].source).toBeUndefined();
      expect(doc.stats.pages).toBe(primary.stats.pages + 4);
    });

    it("sends the exhibit's MD&A, cash flow statement and notes to the extractor", () => {
      expect(planChunks(doc).flatMap((c) => c.sectionIds)).toEqual(["item-7", "stmt-cash-flows", "note-1"]);
    });

    it("cites exhibit pages as 'Exhibit 13 p.N'", () => {
      expect(pageRef("EX13-40")).toBe("Exhibit 13 p.40");
      expect(pageRef("40")).toBe("p.40");
      expect(pageRef(null)).toBe("p.—");
      expect(pageSpan("EX13-2", "EX13-3")).toBe("Exhibit 13 p.2–3");
      expect(pageSpan("13", "30")).toBe("p.13–30");
      expect(sourceLabel("note-1", "EX13-41")).toBe("Note 1 Exhibit 13 p.41");
    });
  });
});
