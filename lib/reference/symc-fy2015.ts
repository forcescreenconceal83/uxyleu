// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
// Symantec FY2015 reference items (CLAUDE.md §4), the group's ground truth.
// Figures from the group's working sheet, each checked verbatim against the
// 10-K on SEC EDGAR (symc4315-10k.htm, accession 0000849399-15-000007) with
// its printed page on 2026-10-21. Amounts are in $M; the filing's tables are
// "(In millions …)" / "(Dollars in millions)", so no conversion is needed.

import type { ReferenceItem } from "./nvda-fy2015";

export const SYMC_FY2015 = {
  ticker: "SYMC",
  company: "Symantec",
  companyLegal: "SYMANTEC CORP",
  form: "10-K",
  fiscalYear: 2015,
  filing: "10-K FY2015",
  periodEnd: "2015-04-03",
  accession: "0000849399-15-000007",
  cik: "0000849399",
  primaryDocument: "symc4315-10k.htm",
};

const FY_COLUMNS = ["FY2015", "FY2014", "FY2013"];

export const SYMC_REFERENCE_ITEMS: ReferenceItem[] = [
  {
    // Income statement line; Note 6 details it (Fiscal 2014 and 2015 plans, separation, transition).
    id: "symc-restructuring",
    marker: 1,
    label: "Restructuring, separation, and transition costs",
    short: "Restructuring",
    where: "Statement",
    page: 48,
    alternatePages: [62],
    amount: 252,
    status: "ai",
    source: {
      kind: "table-row",
      section: "Consolidated Statements of Income",
      page: 48,
      caption: "(In millions, except per share data)",
      columns: FY_COLUMNS,
      rows: [
        { label: "Amortization of intangible assets", values: ["108", "156", "286"] },
        { label: "Restructuring, separation, and transition", values: ["252", "264", "77"], highlight: true },
        { label: "Total operating expenses", values: ["4,206", "4,344", "4,625"] },
      ],
      unitIn: "M$",
      raw: "252",
    },
    detail: {
      kind: "table-row",
      section: "Note 6 · Restructuring, Separation, and Transition",
      page: 62,
      caption: "Restructuring, separation, and transition summary",
      // Rows as printed; the two last rows only fill the "Costs, Net of Adjustments" column.
      columns: ["March 28, 2014", "Costs, Net of Adjustments", "Cash Payments", "April 3, 2015"],
      rows: [
        { label: "Restructuring and separation Plans Total", values: ["$38", "$206", "$(158)", "$86"] },
        { label: "Transition and other related costs", values: ["46"] },
        { label: "Total restructuring, separation, and transition costs", values: ["$252"], highlight: true },
      ],
      unitIn: "M$",
      raw: "$252",
    },
  },
  {
    // Undiscounted total of future minimum payments, before 1 M$ of sublease income (net 441).
    id: "symc-leases",
    marker: 2,
    label: "Future minimum operating lease payments",
    short: "Lease commitments",
    where: "Note 7",
    page: 63,
    amount: 442,
    status: "ai",
    source: {
      kind: "table-row",
      section: "Note 7 · Commitments and Contingencies",
      page: 63,
      caption: "The minimum future rentals on noncancelable operating leases by fiscal year are as follows:",
      columns: ["April 3, 2015"],
      rows: [
        { label: "2016", values: ["$103"] },
        { label: "2017", values: ["81"] },
        { label: "2018", values: ["69"] },
        { label: "2019", values: ["62"] },
        { label: "2020", values: ["42"] },
        { label: "Thereafter", values: ["85"] },
        { label: "Total minimum future lease payments", values: ["$442"], highlight: true },
        { label: "Sublease income", values: ["(1)"] },
        { label: "Total minimum future lease payments, net", values: ["$441"] },
      ],
      unitIn: "M$",
      raw: "$442",
    },
  },
];
