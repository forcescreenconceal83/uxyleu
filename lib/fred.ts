import "server-only";
import { DAY_MS, cached } from "@/lib/serverCache";

// FRED (St. Louis Fed), server-side only (CLAUDE.md rule 1): the 10-year
// Treasury yield (DGS10), used as the lease discount rate when a company has no
// debt or no interest expense to imply its own cost of debt.

export class FredConfigError extends Error {}
export class FredUpstreamError extends Error {}

const BASE = "https://api.stlouisfed.org/fred/series/observations";

export interface Dgs10 {
  /** As a fraction (4.21% → 0.0421). */
  rate: number;
  /** The observation used: the last one on or before the requested date. */
  date: string;
  url: string;
}

/** The DGS10 yield on `date` or the last trading day before it (looks back 3 weeks). */
export function dgs10On(date: string): Promise<Dgs10> {
  const key = process.env.FRED_API_KEY?.trim();
  if (!key) throw new FredConfigError("FRED_API_KEY is not set: the market rate is not available.");
  const start = new Date(Date.parse(`${date}T00:00:00Z`) - 21 * DAY_MS).toISOString().slice(0, 10);
  const params = new URLSearchParams({ series_id: "DGS10", api_key: key, file_type: "json", observation_start: start, observation_end: date, sort_order: "desc", limit: "30" });
  const publicUrl = `https://fred.stlouisfed.org/series/DGS10`;
  return cached("fred-dgs10", date, DAY_MS, async () => {
    let res: Response;
    try {
      res = await fetch(`${BASE}?${params}`);
    } catch (e) {
      throw new FredUpstreamError(`FRED is not responding: ${(e as Error).message}`);
    }
    if (!res.ok) throw new FredUpstreamError(`FRED responded ${res.status}`);
    const body = (await res.json()) as { observations?: { date: string; value: string }[] };
    const hit = (body.observations ?? []).find((o) => o.value !== "." && Number.isFinite(Number(o.value)));
    if (!hit) throw new FredUpstreamError(`No DGS10 observation in the three weeks before ${date}`);
    return { rate: Number(hit.value) / 100, date: hit.date, url: publicUrl };
  });
}
