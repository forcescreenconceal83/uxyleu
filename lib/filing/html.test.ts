import { describe, expect, it } from "vitest";
import { cleanRow, htmlToBlocks } from "./html";

const texts = (html: string) =>
  htmlToBlocks(html)
    .filter((b) => b.kind === "text")
    .map((b) => (b.kind === "text" ? b.text : ""));

describe("htmlToBlocks", () => {
  it("emits one text block per block element, decoding entities and nbsp", () => {
    expect(texts("<div><font>Gross&#160;margin</font> was <b>55.5%</b></div><p>Next&nbsp;&amp; last</p>")).toEqual([
      "Gross margin was 55.5%",
      "Next & last",
    ]);
  });

  it("marks bold blocks (EDGAR headings are bold divs)", () => {
    const [heading, body] = htmlToBlocks(
      '<div><font style="font-weight:bold">Note 12 - Commitments</font></div><div>Plain text.</div>',
    );
    expect(heading).toMatchObject({ kind: "text", bold: true });
    expect(body).toMatchObject({ kind: "text", bold: false });
  });

  it("drops scripts, styles, hidden inline-XBRL headers and display:none", () => {
    const html =
      '<style>.x{}</style><ix:header><ix:hidden>dei:Junk</ix:hidden></ix:header>' +
      '<div style="display:none">hidden</div><div>Visible</div><script>var a=1</script>';
    expect(texts(html)).toEqual(["Visible"]);
  });

  it("keeps tables as rows and re-joins split currency and parenthesis cells", () => {
    const html =
      "<table><tr><td>Net gain on sale</td><td>$</td><td>(16,549</td><td>)</td><td></td><td>(8,140</td><td>)</td></tr>" +
      "<tr><td></td><td></td></tr><tr><td>Margin</td><td>55.5</td><td>%</td></tr></table>";
    const [table] = htmlToBlocks(html);
    expect(table).toEqual({
      kind: "table",
      rows: [
        ["Net gain on sale", "$(16,549)", "(8,140)"],
        ["Margin", "55.5%"],
      ],
    });
  });

  it("does not turn text inside table cells into headings", () => {
    const blocks = htmlToBlocks("<table><tr><td><div>Item 7.</div></td><td><p>Management’s Discussion</p></td></tr></table>");
    expect(blocks).toEqual([{ kind: "table", rows: [["Item 7.", "Management’s Discussion"]] }]);
  });

  it("emits a break for page-break-after hr and page-break-before elements, never two in a row", () => {
    const kinds = htmlToBlocks(
      '<div>A</div><hr style="page-break-after:always"><p style="page-break-before:always">B</p>' +
        '<div style="page-break-after: always">C</div><div>D</div>',
    ).map((b) => (b.kind === "text" ? b.text : b.kind));
    expect(kinds).toEqual(["A", "break", "B", "C", "break", "D"]);
  });
});

describe("cleanRow", () => {
  it("merges $ into the next cell and ) or % into the previous one", () => {
    expect(cleanRow(["Total", "$", "241,311", ""])).toEqual(["Total", "$241,311"]);
    expect(cleanRow(["(37,355", ")", "(31,652", ")"])).toEqual(["(37,355)", "(31,652)"]);
  });
});
