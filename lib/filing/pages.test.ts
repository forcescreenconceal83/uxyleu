// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it } from "vitest";
import { htmlToBlocks } from "./html";
import { assignPages } from "./pages";

const HR = '<hr style="page-break-after:always">';
const toc = '<div><a href="#toc">Table of Contents</a></div>';

// Workiva style (NVIDIA, Symantec FY2015): number centred before an <hr>.
const workiva =
  "<div>FORM 10-K</div><div>NVIDIA CORPORATION</div>" + HR + // cover, unnumbered
  toc + "<div>Business overview.</div><div style=\"text-align:center\"><font>2</font></div>" + HR +
  toc + "<div>Inventory provisions totaled $59.4 million.</div><div>29</div>" + HR +
  toc + "<div>Balance sheet.</div><div>F-3</div>" + HR +
  "<div>Preface.</div><div>iv</div>";

// Donnelley style (Symantec FY2014): the next page starts with page-break-before.
const donnelley =
  "<p>Risk factors start here and</p><p align=center>11</p>" +
  "<p style='page-break-before:always'><a>Table of Contents</a></p><p>continue on this page.</p><p>12</p>";

describe("assignPages", () => {
  it("takes the printed label from the trailing number and removes it from the text", () => {
    const { blocks, pages } = assignPages(htmlToBlocks(workiva));
    expect(pages.map((p) => p.label)).toEqual([null, "2", "29", "F-3", "iv"]);
    const sentence = blocks.find((b) => b.kind === "text" && b.text.startsWith("Inventory provisions"));
    expect(sentence).toMatchObject({ page: "29", pageIndex: 2 });
    expect(blocks.some((b) => b.kind === "text" && /^(29|2|F-3|iv)$/.test(b.text))).toBe(false);
  });

  it("strips the 'Table of Contents' back-link at the top of each page", () => {
    const { blocks } = assignPages(htmlToBlocks(workiva));
    expect(blocks.some((b) => b.kind === "text" && b.text === "Table of Contents")).toBe(false);
  });

  it("leaves the cover page unnumbered", () => {
    const { blocks } = assignPages(htmlToBlocks(workiva));
    expect(blocks[0]).toMatchObject({ text: "FORM 10-K", page: null, pageIndex: 0 });
  });

  it("handles page-break-before filings, keeping a split paragraph on both pages", () => {
    const { blocks, pages } = assignPages(htmlToBlocks(donnelley));
    expect(pages.map((p) => p.label)).toEqual(["11", "12"]);
    expect(blocks.map((b) => (b.kind === "text" ? `${b.page}:${b.text}` : ""))).toEqual([
      "11:Risk factors start here and",
      "12:continue on this page.",
    ]);
  });

  it("records each page's block range", () => {
    const { pages } = assignPages(htmlToBlocks(workiva));
    expect(pages[2]).toMatchObject({ label: "29", start: 3, end: 4 });
  });

  it("skips pages that are empty once the back-link and number are removed", () => {
    const { pages } = assignPages(htmlToBlocks(`<div>A</div><div>1</div>${HR}${toc}<div>2</div>${HR}<div>B</div><div>3</div>`));
    expect(pages.map((p) => p.label)).toEqual(["1", "3"]);
  });
});

describe("page footer and header variants", () => {
  it("reads a running footer (Apple: 'Apple Inc. | 2025 Form 10-K | 13')", () => {
    const html = `<div>Risk factors.</div><div>Apple Inc. | 2025 Form 10-K | 13</div>${HR}<div>More.</div><div>Apple Inc. | 2025 Form 10-K | 14</div>`;
    const { blocks, pages } = assignPages(htmlToBlocks(html));
    expect(pages.map((p) => p.label)).toEqual(["13", "14"]);
    expect(blocks.map((b) => (b.kind === "text" ? b.text : ""))).toEqual(["Risk factors.", "More."]);
  });

  it("reads a number with a trailing period and strips a header table (Alphabet)", () => {
    const header = "<table><tr><td>Table of Contents</td><td>Alphabet Inc.</td></tr></table>";
    const html = `${header}<div>We may access capital markets.</div><div>13.</div>${HR}${header}<div>Next page.</div><div>14.</div>`;
    const { blocks, pages } = assignPages(htmlToBlocks(html));
    expect(pages.map((p) => p.label)).toEqual(["13", "14"]);
    expect(blocks.every((b) => b.kind === "text")).toBe(true);
  });

  it("reads 'Page 7', '- 7 -' and a one-row footer table", () => {
    const html =
      `<div>A.</div><div>Page 7</div>${HR}<div>B.</div><div>- 8 -</div>${HR}` +
      `<div>C.</div><table><tr><td>Example Corp. 10-K</td><td>9</td></tr></table>`;
    expect(assignPages(htmlToBlocks(html)).pages.map((p) => p.label)).toEqual(["7", "8", "9"]);
  });

  it("does not take a sentence ending in a number for a page label", () => {
    const html = `<div>Revenue grew in fiscal 2025 by 12</div><div>A long closing sentence of the page that ends with the year 2015</div>`;
    expect(assignPages(htmlToBlocks(html)).pages.map((p) => p.label)).toEqual([null]);
  });
});
