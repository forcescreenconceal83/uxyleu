// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
// Where the default assumptions come from (docs/decisions.md): every default
// on the desk names a published source or the 10-K itself, never "our
// default". The assumption drawer shows the full reference with its link; the
// Methodology page lists them all.

export interface SourceRef {
  id: string;
  /** The pill: "Mauboussin & Callahan, 2022". */
  short: string;
  full: string;
  url: string;
}

export const SOURCES = {
  mauboussin2022: {
    id: "mauboussin2022",
    short: "Mauboussin & Callahan, 2022",
    full: "Michael J. Mauboussin and Dan Callahan, Return on Invested Capital: How to Calculate ROIC and Handle Common Issues, Morgan Stanley Investment Management, Counterpoint Global Insights, 2022.",
    url: "https://www.morganstanley.com/im/publication/insights/articles/article_returnoninvestedcapital.pdf",
  },
  damodaranLeases: {
    id: "damodaranLeases",
    short: "Damodaran, NYU Stern",
    full: "Aswath Damodaran, “Dealing with Operating Leases in Valuation”, NYU Stern School of Business.",
    url: "https://pages.stern.nyu.edu/~adamodar/New_Home_Page/AccPrimer/lease.htm",
  },
  damodaranSession7: {
    id: "damodaranSession7",
    short: "Damodaran, NYU Stern",
    full: "Aswath Damodaran, Valuation, Session 7: Cleaning up operating income (operating leases), NYU Stern School of Business.",
    url: "https://pages.stern.nyu.edu/~adamodar/pdfiles/valonlineslides/session7.pdf",
  },
} as const satisfies Record<string, SourceRef>;

export type SourceId = keyof typeof SOURCES;

/** Which default each source supports (the Methodology page's list). */
export const SOURCE_USES: { id: SourceId; uses: string }[] = [
  { id: "mauboussin2022", uses: "Operating cash of 2% of sales (up to 5% for less predictable or fast-growing companies); other non-operating income kept out of NOPAT; under ASC 842, the interest component embedded in operating lease expense added back to operating income for NOPAT." },
  { id: "damodaranLeases", uses: "Pre-ASC 842 operating leases discounted at the company's pre-tax cost of debt." },
  { id: "damodaranSession7", uses: "The lease payments after year 5 spread evenly over the following years." },
];
