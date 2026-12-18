// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
// Where step 5's market inputs come from: every pill names a published source or the 10-K
// itself. Same shape as step 4's list (lib/reformulate/sources.ts); the Methodology page can
// list both.

import type { SourceRef } from "../reformulate/sources";

export const ROIC_SOURCES = {
  damodaranErp: {
    id: "damodaranErp",
    short: "Damodaran",
    full: "Aswath Damodaran, Historical Implied Equity Risk Premiums for the S&P 500 (implied ERP, FCFE-based), NYU Stern School of Business.",
    url: "https://pages.stern.nyu.edu/~adamodar/New_Home_Page/datafile/histimpl.html",
  },
  damodaranBetas: {
    id: "damodaranBetas",
    short: "Damodaran",
    full: "Aswath Damodaran, Betas by Sector (US): unlevered beta corrected for cash, NYU Stern School of Business.",
    url: "https://pages.stern.nyu.edu/~adamodar/New_Home_Page/datafile/Betas.html",
  },
  fredDgs10: {
    id: "fredDgs10",
    short: "FRED",
    full: "Board of Governors of the Federal Reserve System, Market Yield on U.S. Treasury Securities at 10-Year Constant Maturity (DGS10), retrieved from FRED, Federal Reserve Bank of St. Louis.",
    url: "https://fred.stlouisfed.org/series/DGS10",
  },
} as const satisfies Record<string, SourceRef>;

export type RoicSourceId = keyof typeof ROIC_SOURCES;

/** Which input each source supports (the Methodology page's list). */
export const ROIC_SOURCE_USES: { id: RoicSourceId; uses: string }[] = [
  { id: "fredDgs10", uses: "Risk-free rate: the 10-year Treasury yield at the fiscal-year end." },
  { id: "damodaranErp", uses: "Equity risk premium: the implied premium for the S&P 500 at the last year end before the fiscal-year end." },
  { id: "damodaranBetas", uses: "Industry beta: the US industry's unlevered beta corrected for cash, relevered with the company's debt-to-equity ratio." },
];
