// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
// NVIDIA FY2015 reference items (CLAUDE.md §4), the group's ground truth.
// Every text below is copied verbatim from the 10-K on SEC EDGAR
// (nvda-2015x10k.htm, accession 0001045810-15-000036) and was checked against
// the filing's printed page numbers. Amounts are in $M.

import type { Status } from "@/lib/status";

export const NVDA_FY2015 = {
  ticker: "NVDA",
  company: "NVIDIA",
  companyLegal: "NVIDIA CORP",
  form: "10-K",
  fiscalYear: 2015,
  filing: "10-K FY2015",
  periodEnd: "2015-01-25",
  accession: "0001045810-15-000036",
  cik: "0001045810",
};

export interface SentenceSource {
  kind: "sentence";
  section: string;
  page: number;
  text: string;
  /** Exact substrings of `text` to highlight. */
  highlights: string[];
}

export interface TableRow {
  label: string;
  values: string[];
  highlight?: boolean;
}

export interface TableRowSource {
  kind: "table-row";
  section: string;
  page: number;
  /** Verbatim text printed above the rows (sentence or table caption). */
  caption?: string;
  columns: string[];
  rows: TableRow[];
  unitIn: "thousand $" | "M$";
  /** The highlighted figure as printed, e.g. "(16,549)". */
  raw: string;
}

export type ItemSource = SentenceSource | TableRowSource;

export interface ReferenceItem {
  id: string;
  marker: number;
  label: string;
  short: string;
  where: string;
  page: number;
  /** Other printed pages that count as the same source (e.g. the Note detailing a statement line). */
  alternatePages?: number[];
  amount: number;
  status: Status;
  source: ItemSource;
  supporting?: SentenceSource;
  /** A Note table that details a statement line (same figure). */
  detail?: TableRowSource;
}

const FY_COLUMNS = ["FY2015", "FY2014", "FY2013"];

// Ordered as on the landing ledger; `marker` follows the order of pages in the filing.
export const REFERENCE_ITEMS: ReferenceItem[] = [
  {
    id: "inv-sold",
    marker: 2,
    label: "Inventory previously written off, then sold",
    short: "Written-off inventory sold",
    where: "MD&A",
    page: 29,
    amount: 32.4,
    status: "ai",
    source: {
      kind: "sentence",
      section: "MD&A",
      page: 29,
      text: "Sales of inventory that was previously written-off or written-down totaled $32.4 million, $43.4 million and $53.7 million for fiscal years 2015, 2014 and 2013, favorably impacting our gross margin by 0.7%, 1.1% and 1.3%, respectively.",
      highlights: ["previously written-off or written-down", "$32.4 million", "favorably impacting our gross margin"],
    },
  },
  {
    id: "inv-provisions",
    marker: 1,
    label: "Inventory provisions charged to cost of sales",
    short: "Inventory provisions",
    where: "MD&A",
    page: 29,
    amount: 59.4,
    status: "ai",
    source: {
      kind: "sentence",
      section: "MD&A",
      page: 29,
      text: "Charges to cost of sales for inventory provisions totaled $59.4 million, $50.1 million and $89.9 million for fiscal years 2015, 2014 and 2013, unfavorably impacting our gross margin by 1.3%, 1.2% and 2.1%, respectively.",
      highlights: ["inventory provisions", "$59.4 million", "unfavorably impacting our gross margin"],
    },
  },
  {
    id: "gain-sale",
    marker: 3,
    label: "Net gain on sale of long-lived assets and investments",
    short: "Gain on asset sales",
    where: "Cash flow",
    page: 51,
    amount: 16.5,
    status: "ai",
    source: {
      kind: "table-row",
      section: "Consolidated Statements of Cash Flows",
      page: 51,
      caption: "Adjustments to reconcile net income to net cash provided by operating activities:",
      columns: FY_COLUMNS,
      rows: [
        {
          label: "Net gain on sale and disposal of long-lived assets and investments",
          values: ["(16,549)", "(8,140)", "—"],
          highlight: true,
        },
      ],
      unitIn: "thousand $",
      raw: "(16,549)",
    },
    supporting: {
      kind: "sentence",
      section: "MD&A",
      page: 36,
      text: "The increase for fiscal year 2015 compared to fiscal year 2014 was primarily due to a gain from the sale of a non-affiliated investment, partially offset by the recognition of an impairment loss of a non-affiliated investment during the second quarter of fiscal year 2015 and losses from foreign currency remeasurement.",
      highlights: ["a gain from the sale of a non-affiliated investment"],
    },
  },
  {
    id: "acq-costs",
    marker: 5,
    label: "Acquisition-related costs",
    short: "Acquisition costs",
    where: "Note 16",
    page: 84,
    amount: 37.4,
    status: "ai",
    source: {
      kind: "table-row",
      section: "Note 16 · Segment Information",
      page: 84,
      caption: 'Reconciling items included in "All Other" category:',
      columns: FY_COLUMNS,
      rows: [{ label: "Acquisition-related costs, net", values: ["(37,355)", "(31,652)", "(36,138)"], highlight: true }],
      unitIn: "thousand $",
      raw: "(37,355)",
    },
  },
  {
    // Undiscounted total of future minimum payments.
    id: "leases",
    marker: 4,
    label: "Future minimum operating lease payments",
    short: "Lease commitments",
    where: "Note 12",
    page: 76,
    amount: 241.3,
    status: "ai",
    source: {
      kind: "table-row",
      section: "Note 12 · Commitments and Contingencies",
      page: 76,
      caption:
        "Future minimum lease payments under our non-cancelable operating leases as of January 25, 2015, are as follows:",
      columns: ["Future Minimum Lease Obligations"],
      rows: [
        { label: "2016", values: ["76,741"] },
        { label: "2017", values: ["66,242"] },
        { label: "2018", values: ["34,070"] },
        { label: "2019", values: ["26,793"] },
        { label: "2020", values: ["9,988"] },
        { label: "2021 and thereafter", values: ["27,477"] },
        { label: "Total", values: ["241,311"], highlight: true },
      ],
      unitIn: "thousand $",
      raw: "241,311",
    },
  },
];

/** Items in the order they appear in the filing (by page). */
export const ITEMS_BY_PAGE = [...REFERENCE_ITEMS].sort((a, b) => a.marker - b.marker);
