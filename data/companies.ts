// Curated companies for the desk's "Browse companies" panel, and search
// aliases for names that are not in SEC's ticker file. Edit freely.
//
// Tickers only: CIKs and legal names are resolved at runtime from SEC's
// company_tickers_exchange.json, so nothing here can drift out of date.

export interface CuratedCompany {
  ticker: string;
  label: string;
}

export interface CuratedGroup {
  title: string;
  companies: CuratedCompany[];
}

export const CURATED_GROUPS: CuratedGroup[] = [
  {
    title: "Case companies",
    companies: [
      { ticker: "NVDA", label: "NVIDIA" },
      { ticker: "GEN", label: "Gen Digital, formerly Symantec" },
    ],
  },
  {
    title: "Semiconductors",
    companies: [
      { ticker: "AMD", label: "AMD" },
      { ticker: "INTC", label: "Intel" },
      { ticker: "QCOM", label: "Qualcomm" },
      { ticker: "AVGO", label: "Broadcom" },
      { ticker: "MU", label: "Micron" },
      { ticker: "TXN", label: "Texas Instruments" },
    ],
  },
  {
    title: "Big tech",
    companies: [
      { ticker: "MSFT", label: "Microsoft" },
      { ticker: "AAPL", label: "Apple" },
      { ticker: "GOOGL", label: "Alphabet" },
      { ticker: "AMZN", label: "Amazon" },
      { ticker: "META", label: "Meta" },
    ],
  },
];

/** Other names people search for, keyed by ticker (former names, brands). */
export const ALIASES: Record<string, string[]> = {
  GOOGL: ["Google"],
  GEN: ["Symantec", "NortonLifeLock", "Norton"],
  META: ["Facebook"],
  AMD: ["Advanced Micro Devices"],
};
