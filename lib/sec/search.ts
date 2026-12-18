// free signals: https://194-242-56-10.sslip.io/m/gh
// Company search over SEC's company_tickers_exchange.json. Pure: no network,
// no Next.js imports (unit-tested in search.test.ts).

export const COMPANY_TICKERS_EXCHANGE_URL = "https://www.sec.gov/files/company_tickers_exchange.json";

/** One row of company_tickers_exchange.json: [cik, name, ticker, exchange]. */
export type TickerExchangeRow = [number, string, string, string | null];

export interface TickerExchangeFile {
  fields: string[];
  data: TickerExchangeRow[];
}

export interface CompanyEntry {
  cik: number;
  name: string;
  /** All share classes under this CIK, in SEC file order (e.g. GOOGL, GOOG). */
  tickers: string[];
  exchange: string | null;
  norm: string;
  words: string[];
  aliases: string[];
}

export interface SearchResult {
  cik: number;
  name: string;
  ticker: string;
  tickers: string[];
  exchange: string | null;
}

// Legal-form words dropped from the end of a name ("NVIDIA CORP" → "nvidia").
const SUFFIXES = new Set([
  "inc", "incorporated", "corp", "corporation", "co", "company", "ltd", "limited", "plc",
  "holdings", "holding", "group", "sa", "nv", "ag", "se", "lp", "llc", "the",
]);

export function normalizeName(name: string): string {
  const words = name
    .toLowerCase()
    .replace(/\/[a-z]{2,3}\/?$/, "") // state suffix: "QUALCOMM INC/DE"
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
  if (words[0] === "the" && words.length > 1) words.shift();
  while (words.length > 1 && SUFFIXES.has(words[words.length - 1])) words.pop();
  return words.join(" ");
}

/** Merge share classes that share a CIK; keep file order and the first known exchange. */
export function buildIndex(rows: TickerExchangeRow[], aliases: Record<string, string[]> = {}): CompanyEntry[] {
  const byCik = new Map<number, CompanyEntry>();
  for (const [cik, name, ticker, exchange] of rows) {
    const t = ticker.toUpperCase();
    const entry = byCik.get(cik);
    if (entry) {
      if (!entry.tickers.includes(t)) entry.tickers.push(t);
      entry.exchange ??= exchange;
      continue;
    }
    const norm = normalizeName(name);
    byCik.set(cik, { cik, name, tickers: [t], exchange, norm, words: norm.split(" "), aliases: [] });
  }
  const index = [...byCik.values()];
  for (const [ticker, names] of Object.entries(aliases)) {
    const entry = index.find((e) => e.tickers.includes(ticker.toUpperCase()));
    if (entry) entry.aliases.push(...names.map(normalizeName));
  }
  return index;
}

/** Optimal-string-alignment distance (Damerau-Levenshtein with adjacent swaps). */
export function editDistance(a: string, b: string, max = Infinity): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    let rowMin = Infinity;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
      rowMin = Math.min(rowMin, d[i][j]);
    }
    if (rowMin > max) return max + 1;
  }
  return d[a.length][b.length];
}

const MAJOR = new Set(["Nasdaq", "NYSE"]);

function tierOf(e: CompanyEntry, qt: string, qn: string): number | null {
  if (e.tickers.includes(qt)) return 0;
  if (qt && e.tickers.some((t) => t.startsWith(qt))) return 1;
  if (e.norm.startsWith(qn) || e.aliases.some((a) => a.startsWith(qn))) return 2;
  if (e.words.some((w) => w.startsWith(qn)) || e.norm.includes(qn) || e.aliases.some((a) => a.includes(qn))) return 3;
  return null;
}

function isFuzzy(e: CompanyEntry, qn: string): boolean {
  const max = qn.length >= 7 ? 2 : 1;
  const targets = [...e.words, ...e.aliases, e.norm.slice(0, qn.length), ...e.tickers.map((t) => t.toLowerCase())];
  return targets.some((t) => t.length >= 3 && editDistance(qn, t, max) <= max);
}

/**
 * Ranking: exact ticker > ticker prefix > name prefix > name contains > fuzzy.
 * Ties: Nasdaq/NYSE first, then shorter ticker (ticker tiers), shorter name, A–Z.
 */
export function search(index: CompanyEntry[], query: string, limit = 8): SearchResult[] {
  const raw = query.trim();
  if (!raw) return [];
  const qt = raw.toUpperCase().replace(/\s+/g, "");
  const qn = normalizeName(raw) || raw.toLowerCase();

  const hits: { e: CompanyEntry; tier: number }[] = [];
  for (const e of index) {
    const tier = tierOf(e, qt, qn);
    if (tier !== null) hits.push({ e, tier });
  }
  if (hits.length < limit && qn.length >= 4) {
    const seen = new Set(hits.map((h) => h.e.cik));
    for (const e of index) if (!seen.has(e.cik) && isFuzzy(e, qn)) hits.push({ e, tier: 4 });
  }

  const tickerLen = (e: CompanyEntry) => Math.min(...e.tickers.filter((t) => t.startsWith(qt)).map((t) => t.length));
  hits.sort(
    (a, b) =>
      a.tier - b.tier ||
      Number(!MAJOR.has(a.e.exchange ?? "")) - Number(!MAJOR.has(b.e.exchange ?? "")) ||
      (a.tier <= 1 ? tickerLen(a.e) - tickerLen(b.e) : 0) ||
      a.e.norm.length - b.e.norm.length ||
      a.e.name.localeCompare(b.e.name),
  );

  return hits.slice(0, limit).map(({ e }) => ({
    cik: e.cik,
    name: e.name,
    ticker: e.tickers.includes(qt) ? qt : e.tickers[0],
    tickers: e.tickers,
    exchange: e.exchange,
  }));
}

/** Spans of `text` matching `query`, preferring a word start; [] if none (e.g. fuzzy hits). */
export function matchRanges(text: string, query: string): [number, number][] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const lower = text.toLowerCase();
  const wordStart = new RegExp(`(^|[^a-z0-9])${q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).exec(lower);
  const at = wordStart ? wordStart.index + wordStart[1].length : lower.indexOf(q);
  return at < 0 ? [] : [[at, at + q.length]];
}

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/** SEC submissions `fiscalYearEnd` ("0131") → "January"; null if absent or malformed. */
export function fiscalYearEndMonth(mmdd: string | null | undefined): string | null {
  const m = /^(\d{2})\d{2}$/.exec(mmdd ?? "");
  const month = m ? Number(m[1]) : 0;
  return month >= 1 && month <= 12 ? MONTHS[month - 1] : null;
}
