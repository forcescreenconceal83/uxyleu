// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
// The sample of the evaluation on 50 filings (docs/evaluation-50.md), fixed before any run.
// Test set: 48 filings across sectors, with pre- and post-ASC 842 years; none of these companies
// was used in development (demo runs, fixtures, docs/prompt-log.md, or the step-4 mapping
// benchmark sets A–D, which step 4's code was tuned on). Development set: the two filings the
// prompts were tuned on (docs/prompt-log.md). A candidate that fails the step-1 screen is replaced
// by the next alternate of the same sector and expected regime (recorded in sample.csv).

export type Regime = "pre-842" | "asc842";

export interface Candidate {
  ticker: string;
  fy: number;
  sector: string;
  expected: Regime;
}

export const DEV_SET = [
  { ticker: "NVDA", cik: "1045810", accession: "0001045810-15-000036", sector: "Tech" },
  // Symantec (now Gen Digital, ticker GEN): the filing is the run's, read from its demo run.
  { ticker: "SYMC", cik: "849399", accession: null as string | null, sector: "Tech" },
];

const c = (sector: string, expected: Regime, list: [string, number][]): Candidate[] => list.map(([ticker, fy]) => ({ ticker, fy, sector, expected }));

export const TEST_CANDIDATES: Candidate[] = [
  ...c("Tech", "pre-842", [["IBM", 2016], ["HPQ", 2017], ["KLAC", 2017], ["CDNS", 2016]]),
  ...c("Tech", "asc842", [["AMAT", 2023], ["NOW", 2022], ["ANET", 2021], ["ACN", 2022], ["AKAM", 2024]]),
  ...c("Consumer", "pre-842", [["NKE", 2017], ["HD", 2016], ["COST", 2018], ["STZ", 2017]]),
  ...c("Consumer", "asc842", [["EL", 2023], ["KHC", 2021], ["DLTR", 2022], ["LULU", 2023], ["TJX", 2024], ["MNST", 2019]]),
  ...c("Industrials", "pre-842", [["HON", 2017], ["GD", 2018], ["CSX", 2016], ["GWW", 2015]]),
  ...c("Industrials", "asc842", [["LMT", 2022], ["NOC", 2021], ["DOV", 2022], ["OTIS", 2023], ["XYL", 2024]]),
  ...c("Health", "pre-842", [["JNJ", 2017], ["MRK", 2016], ["AMGN", 2018], ["BDX", 2017]]),
  ...c("Health", "asc842", [["TMO", 2022], ["ISRG", 2021], ["VRTX", 2023], ["HCA", 2020]]),
  ...c("Energy", "pre-842", [["XOM", 2016], ["COP", 2017]]),
  ...c("Energy", "asc842", [["SLB", 2021], ["EOG", 2023], ["PSX", 2019]]),
  ...c("Materials", "pre-842", [["APD", 2018], ["FCX", 2016]]),
  ...c("Materials", "asc842", [["LIN", 2021], ["MLM", 2022]]),
  ...c("Communication", "pre-842", [["CMCSA", 2018], ["EA", 2016]]),
  ...c("Communication", "asc842", [["CHTR", 2022]]),
];

/** Alternates, used in order when a candidate of the same sector and expected regime fails. */
export const ALTERNATES: Candidate[] = [
  ...c("Tech", "pre-842", [["CTSH", 2017], ["ADP", 2018]]),
  ...c("Tech", "asc842", [["ADP", 2023], ["CTSH", 2022]]),
  ...c("Consumer", "pre-842", [["EBAY", 2016], ["PM", 2017]]),
  ...c("Consumer", "asc842", [["PM", 2022], ["EBAY", 2023]]),
  ...c("Industrials", "pre-842", [["NSC", 2017], ["ETN", 2016]]),
  ...c("Industrials", "asc842", [["ETN", 2022], ["NSC", 2023]]),
  ...c("Health", "pre-842", [["GILD", 2017], ["ZBH", 2016]]),
  ...c("Health", "asc842", [["ZBH", 2022], ["GILD", 2023]]),
  ...c("Energy", "pre-842", [["HAL", 2017], ["VLO", 2016]]),
  ...c("Energy", "asc842", [["VLO", 2022], ["HAL", 2023]]),
  ...c("Materials", "pre-842", [["VMC", 2017], ["PPG", 2016]]),
  ...c("Materials", "asc842", [["PPG", 2022], ["VMC", 2023]]),
  ...c("Communication", "pre-842", [["OMC", 2017]]),
  ...c("Communication", "asc842", [["OMC", 2022]]),
];

/** Companies seen in development (any year): never in the test set. */
export const EXCLUDED = new Set([
  // demo runs, fixtures, prompt log
  "NVDA", "SYMC", "GEN", "AAPL", "ABNB", "PTC", "MSFT", "SBUX", "INTC", "AMD", "GOOGL", "GOOG", "FSLR", "MCD", "MRVL", "MU", "QCOM", "CMG", "YUM",
  // step-4 mapping benchmark, sets A–D (scripts/mapping-benchmark.script.ts)
  "SHW", "KO", "PG", "ITW", "MDLZ", "KMB", "PFE", "NUE", "WMT", "ROST", "HRL", "DRI", "WM", "CSCO", "ADBE", "NFLX", "UNP", "VZ", "DE", "MMM", "TSLA", "DG", "CRM", "TXN", "DAL",
  "ORCL", "PEP", "ECL", "CVX", "TGT", "LOW", "ADSK", "CMI", "UPS", "FDX", "ABT", "CL", "WHR", "MO", "GIS", "LLY", "NTGR", "HSY", "EMR", "KR", "BKNG", "MDT", "DHR", "MAR",
  "SYY", "PCAR", "FAST", "CLX", "HAS", "PH", "LUV", "BBY", "CPB", "INTU", "AZO", "ORLY", "TSCO", "JWN", "HLT", "K", "ADM", "GLW", "GRMN", "XLNX", "ADI", "SYK", "BAX", "ZTS",
  "AME", "ROK", "HUBB", "GGG", "LII", "CHD", "MKC", "SJM", "ULTA", "WSM", "DPZ", "CTAS", "CPRT", "RMD", "EW", "IDXX", "TER", "EXPD", "ODFL",
]);

/** Seeds of the two draws from the test set (mulberry32, lib/eval50/metrics.ts). */
export const STABILITY_SEED = 50;
export const STABILITY_N = 10;
export const AUDIT_SEED = 2026;
export const AUDIT_N = 8;
