// free signals: https://194-242-56-10.sslip.io/m/gh
/** A company the "Add a peer" search returns (the shape of GET /api/sec/search). */
export interface SearchHit {
  cik: number;
  ticker: string;
  tickers: string[];
}

export type BlockReason = "the company analysed" | "being replaced" | "already in the list";

/** Why a search hit cannot be picked as a peer, or null when it can. */
export function suggestionBlock(s: { cik: number }, listedCiks: ReadonlySet<number>, runCik: number, replacingCik?: number): BlockReason | null {
  if (s.cik === runCik) return "the company analysed";
  if (s.cik === replacingCik) return "being replaced";
  if (listedCiks.has(s.cik)) return "already in the list";
  return null;
}

/** ↑ / ↓ through n suggestions, wrapping at both ends; −1 is "nothing highlighted". */
export function wrapIndex(active: number, step: 1 | -1, n: number): number {
  if (n <= 0) return -1;
  if (active < 0) return step === 1 ? 0 : n - 1;
  return (active + step + n) % n;
}

export type EnterAction<S> = { kind: "pick"; s: S } | { kind: "blocked"; why: BlockReason; s: S } | { kind: "ticker"; ticker: string } | { kind: "none" };

/**
 * What Enter does: the highlighted suggestion; else the one whose ticker is exactly what was
 * typed; else the text as a ticker (as before the search existed). Greyed-out companies are never picked.
 */
export function enterAction<S extends SearchHit>(query: string, results: S[], active: number, block: (s: S) => BlockReason | null): EnterAction<S> {
  const q = query.trim();
  if (!q) return { kind: "none" };
  const s = results[active] ?? results.find((r) => r.tickers.concat(r.ticker).some((t) => t.toUpperCase() === q.toUpperCase()));
  if (!s) return { kind: "ticker", ticker: q.toUpperCase() };
  const why = block(s);
  return why ? { kind: "blocked", why, s } : { kind: "pick", s };
}
