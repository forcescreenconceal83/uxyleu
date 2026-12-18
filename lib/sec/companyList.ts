// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
import "server-only";
import { ALIASES } from "@/data/companies";
import { DAY_MS, cached } from "@/lib/serverCache";
import { secFetchJson } from "./client";
import {
  COMPANY_TICKERS_EXCHANGE_URL,
  buildIndex,
  type CompanyEntry,
  type TickerExchangeFile,
  type TickerExchangeRow,
} from "./search";

// SEC's list of every company with a ticker, cached on the server for 24 h.
const fetchRows = () =>
  cached("sec-tickers-exchange", COMPANY_TICKERS_EXCHANGE_URL, DAY_MS, async () => {
    const file = await secFetchJson<TickerExchangeFile>(COMPANY_TICKERS_EXCHANGE_URL);
    return file.data as TickerExchangeRow[];
  });

// Keep the built (merged, normalised) index for an hour.
let memo: { index: CompanyEntry[]; builtAt: number } | null = null;
const MEMO_MS = 60 * 60 * 1000;

export async function getCompanyIndex(): Promise<CompanyEntry[]> {
  if (memo && Date.now() - memo.builtAt < MEMO_MS) return memo.index;
  const index = buildIndex(await fetchRows(), ALIASES);
  memo = { index, builtAt: Date.now() };
  return index;
}
