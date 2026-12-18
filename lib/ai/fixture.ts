// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
// Shared test fixture: a miniature 10-K shaped like NVIDIA FY2015, using the
// verified reference sentences and rows. Used only by tests.

import { parseFiling } from "../filing/document";

const HR = '<hr style="page-break-after:always">';
const page = (label: string, body: string) => `${body}<div>${label}</div>${HR}`;

export const FIXTURE_HTML = [
  page("2", "<table><tr><td>Item 7.</td><td>Management’s Discussion</td></tr></table>"),
  page(
    "29",
    "<div><b>Item 7. Management’s Discussion and Analysis of Financial Condition and Results of Operations</b></div>" +
      "<div>Charges to cost of sales for inventory provisions totaled $59.4 million, $50.1 million and $89.9 million for fiscal years 2015, 2014 and 2013, unfavorably impacting our gross margin by 1.3%, 1.2% and 2.1%, respectively. Sales of inventory that was previously written-off or written-down totaled $32.4 million, $43.4 million and $53.7 million for fiscal years 2015, 2014 and 2013, favorably impacting our gross margin by 0.7%, 1.1% and 1.3%, respectively.</div>",
  ),
  page(
    "34",
    "<div>Sales of inventory that was previously written-off or written-down totaled $32.4 million, $43.4 million and $53.7 million for fiscal years 2015, 2014 and 2013, favorably impacting our gross margin by 0.7%, 1.1% and 1.3%, respectively.</div>",
  ),
  page(
    "40",
    "<div>Contractual Obligations</div><div>(In thousands)</div>" +
      "<table><tr><td>Operating leases (2)</td><td>241,311</td><td>76,741</td><td>100,312</td></tr></table>",
  ),
  page("41", "<div><b>Item 7A. Quantitative and Qualitative Disclosures about Market Risk</b></div><div>Rates.</div>"),
  page(
    "51",
    "<div>CONSOLIDATED STATEMENTS OF CASH FLOWS</div><div>(In thousands)</div>" +
      "<table><tr><td>Net gain on sale and disposal of long-lived assets and investments</td><td>(16,549</td><td>)</td><td>(8,140</td><td>)</td><td>&#8212;</td></tr></table>",
  ),
  page(
    "76",
    "<div><b>Note 12 - Commitments and Contingencies</b></div>" +
      "<div>Future minimum lease payments under our non-cancelable operating leases as of January&#160;25, 2015, are as follows:</div>" +
      "<table><tr><td>Future Minimum Lease Obligations</td></tr><tr><td>(In thousands)</td></tr>" +
      "<tr><td>2016</td><td>$</td><td>76,741</td></tr><tr><td>Total</td><td>$</td><td>241,311</td></tr></table>",
  ),
  page(
    "84",
    "<div><b>Note 16 - Segment Information</b></div>" +
      "<table><tr><td>Acquisition-related costs, net</td><td>(37,355</td><td>)</td><td>(31,652</td><td>)</td></tr></table>",
  ),
].join("");

export const fixtureDoc = () => parseFiling(FIXTURE_HTML);

/** Index of the first block whose text (or any row) contains `needle`. */
export function blockWith(doc: ReturnType<typeof fixtureDoc>, needle: string): number {
  return doc.blocks.findIndex((b) => (b.kind === "text" ? b.text.includes(needle) : b.rows.some((r) => r.join(" | ").includes(needle))));
}
