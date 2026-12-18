// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
import "server-only";
import { list10KFilings } from "@/lib/sec/company";
import { getCompanyIndex } from "@/lib/sec/companyList";
import { secFetchJson, secFetchText, secTimeoutMs, SecUpstreamError } from "@/lib/sec/client";
import { SEC_DATA } from "@/lib/sec/parse";
import { DAY_MS, cached, getCached, getCachedStale, setCached } from "@/lib/serverCache";
import { enoughInSic, FILERS_TO_READ, frameYear, groupCodes, proposal, qualify, rankCandidates, REVENUE_TAGS, type Candidate, type Filer, type FrameRow, type PeerProposal, type RunInfo } from "./propose";
import { SIC_LISTS, sourceLabelOf, storedSicList, type SicListsFile } from "./sicSnapshot";

// The SEC data behind the peer proposal (lib/peers/propose.ts). Every request goes through the SEC
// client (User-Agent, ≤ 10 requests/second, a time limit per request) and is cached on the server.
// The company lists by SIC code come first from the stored file (data/peers/sic-lists.json, whatever
// its age, said in the notes), then the server cache, then EDGAR's company search within the request
// budget, then an expired cached list; EDGAR's company search can take 30–45 s per page. The whole
// proposal stops starting SEC reads near PEERS_BUDGET_MS and says what it could not read.

export const PEERS_VERSION = "peers.v1";
const MONTH_MS = 30 * DAY_MS;
const WEEK_MS = 7 * DAY_MS;
/** EDGAR company search pages read per SIC code (100 companies each). */
export const MAX_PAGES = 10;
/** The proposal starts no SEC read after this (the route's maxDuration is 300 s). */
export const PEERS_BUDGET_MS = 240_000;
/** No SEC read is started with less time than this left. */
export const MIN_READ_MS = 5_000;

const sicPage = (sic: string, start: number) => `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&SIC=${sic}&type=10-K&owner=include&count=100&output=atom&start=${start}`;

/** The company list of the run's own SIC code could not be read: the proposal cannot be made. */
export class PeerSearchError extends Error {
  constructor(
    message: string,
    readonly kind: "timeout" | "upstream",
    readonly status?: number,
  ) {
    super(message);
  }
}

export interface Budget {
  deadline: number;
  now?: () => number;
}

const left = (b: Budget) => b.deadline - (b.now ?? Date.now)();
const newBudget = (): Budget => ({ deadline: Date.now() + PEERS_BUDGET_MS });

/** One SIC code's company list straight from EDGAR's company search (no cache), within `timeLeft()`. */
export async function fetchSicCiks(sic: string, timeLeft: () => number = () => Infinity): Promise<{ ciks: number[]; pages: number; complete: boolean }> {
  const out = new Set<number>();
  for (let page = 0; page < MAX_PAGES; page++) {
    const remaining = timeLeft();
    if (remaining < MIN_READ_MS) throw new SecUpstreamError(`No time left to read EDGAR's company search for SIC ${sic}`, undefined, "timeout");
    const xml = await secFetchText(sicPage(sic, page * 100), { timeoutMs: Math.min(secTimeoutMs(), remaining) });
    // An error or rate-limit page can come with HTTP 200: never take it for an empty list.
    if (!/<feed[\s>]/.test(xml)) throw new SecUpstreamError(`EDGAR's company search answered SIC ${sic} (page ${page + 1}) with a page that is not its Atom feed`, undefined, "network");
    for (const m of xml.matchAll(/<cik>(\d+)<\/cik>/g)) out.add(Number(m[1]));
    if (!/rel="next"/.test(xml)) return { ciks: [...out], pages: page + 1, complete: true };
  }
  return { ciks: [...out], pages: MAX_PAGES, complete: false };
}

export type SicListSource = { kind: "stored"; storedOn: string; via: string; recheck?: boolean } | { kind: "cache" } | { kind: "edgar" } | { kind: "stale"; expiredOn: string | null };

/**
 * The CIKs EDGAR lists under one SIC code: the stored file first (whatever its age), then the server
 * cache, then EDGAR within the budget, then an expired cached list. Throws when none answers.
 */
export async function sicList(sic: string, budget: Budget, stored?: SicListsFile): Promise<{ ciks: number[]; source: SicListSource }> {
  const f = stored ?? SIC_LISTS;
  const s = storedSicList(sic, f);
  if (s) return { ciks: s.ciks, source: { kind: "stored", storedOn: s.storedOn, via: sourceLabelOf(f), ...(s.recheck ? { recheck: true } : {}) } };
  const key = `${PEERS_VERSION}|${sic}`;
  const hit = await getCached<number[]>("peers-sic", key);
  if (hit) return { ciks: hit, source: { kind: "cache" } };
  try {
    const { ciks } = await fetchSicCiks(sic, () => left(budget));
    await setCached("peers-sic", key, ciks, MONTH_MS);
    return { ciks, source: { kind: "edgar" } };
  } catch (e) {
    if (!(e instanceof SecUpstreamError)) throw e;
    const stale = await getCachedStale<number[]>("peers-sic", key);
    if (stale) return { ciks: stale.value, source: { kind: "stale", expiredOn: stale.expires ? new Date(stale.expires).toISOString().slice(0, 10) : null } };
    throw e;
  }
}

/** One revenue frame: every filer's figure for the calendar year (empty when EDGAR has none for the tag). */
export function revenueFrame(tag: string, year: number, budget?: Budget): Promise<FrameRow[]> {
  return cached("peers-frame", `${tag}|CY${year}`, WEEK_MS, async () => {
    try {
      const timeoutMs = budget ? Math.min(secTimeoutMs(), Math.max(1, left(budget))) : undefined;
      const body = await secFetchJson<{ data: Omit<FrameRow, "tag">[] }>(`${SEC_DATA}/api/xbrl/frames/us-gaap/${tag}/USD/CY${year}.json`, { timeoutMs });
      return body.data.map((d) => ({ accn: d.accn, cik: d.cik, entityName: d.entityName, start: d.start, end: d.end, val: d.val, tag }));
    } catch (e) {
      if (e instanceof SecUpstreamError && e.status === 404) return [];
      throw e;
    }
  });
}

async function filerOf(cik: number, tickers: Map<number, string>): Promise<Filer> {
  const s = await list10KFilings(cik);
  return { cik, name: s.name, ticker: tickers.get(cik) ?? null, sic: s.sic, sicDescription: s.sicDescription, tenKs: s.filings };
}

/** The inputs of a proposal, as recorded for the tests (test/fixtures/peers). */
export interface ProposalInputs {
  run: RunInfo;
  lists: { sic: string; ciks: number[] }[];
  frames: FrameRow[];
  filers: Record<number, Filer>;
}

/** What the notes say about where the company lists came from and what could not be read. */
export function sourceNotes(sources: { sic: string; source: SicListSource }[], unread: string[], group: string | null): string[] {
  const out: string[] = [];
  const stored = sources.flatMap((s) => (s.source.kind === "stored" ? [s.source] : []));
  for (const via of [...new Set(stored.map((s) => s.via))]) {
    const dates = [...new Set(stored.filter((s) => s.via === via).map((s) => s.storedOn))].sort();
    out.push(`Company lists by SIC code: stored on ${dates.join(", ")} from ${via}.`);
  }
  const recheck = sources.filter((s) => s.source.kind === "stored" && s.source.recheck).map((s) => s.sic);
  if (recheck.length) out.push(`The stored list for SIC ${recheck.join(", ")} is not confirmed yet (to re-check with npm run data:sic-lists).`);
  const stale = sources.filter((s) => s.source.kind === "stale");
  if (stale.length) out.push(`EDGAR's company search did not answer in time: the list for SIC ${stale.map((s) => s.sic).join(", ")} is an older copy kept by the server.`);
  if (unread.length) out.push(`EDGAR's company search did not answer in time for SIC ${unread.join(", ")}${group ? ` (industry group ${group}x)` : ""}: those companies were not considered. Add peers with the search below if one is missing.`);
  return out;
}

/**
 * Read what the proposal needs, in rounds: the run's SIC code, then the 3-digit group when too few
 * companies of a comparable size qualify. Submissions are read only for the closest candidates.
 * Within `budget`: a code of the group that cannot be read in time is left out (and said); the run's
 * own code is required.
 */
export async function proposalInputs(
  run: RunInfo,
  budget: Budget = newBudget(),
  stored?: SicListsFile,
): Promise<{ inputs: ProposalInputs; group: "sic4" | "sic3"; ranked: Candidate[]; notes: string[]; partial: boolean }> {
  const year = frameYear(run.periodEnd);
  const frames: FrameRow[] = [];
  for (const tag of REVENUE_TAGS) frames.push(...(await revenueFrame(tag, year, budget)));
  const index = await getCompanyIndex().catch(() => []);
  const tickers = new Map(index.map((c) => [c.cik, c.tickers[0]] as const).filter(([, t]) => !!t));
  const filers: Record<number, Filer> = {};
  let filersSkipped = false;
  const readFilers = async (ranked: Candidate[]) => {
    let read = 0;
    for (const c of ranked) {
      if (read >= FILERS_TO_READ) break;
      if (filers[c.cik]) continue;
      if (left(budget) < MIN_READ_MS) {
        filersSkipped = true;
        break;
      }
      try {
        filers[c.cik] = await filerOf(c.cik, tickers);
      } catch (e) {
        if (!(e instanceof SecUpstreamError)) throw e;
      }
      read++;
    }
  };

  const sources: { sic: string; source: SicListSource }[] = [];
  let own: Awaited<ReturnType<typeof sicList>>;
  try {
    own = await sicList(run.sic, budget, stored);
  } catch (e) {
    if (!(e instanceof SecUpstreamError)) throw e;
    throw e.kind === "http"
      ? new PeerSearchError(`EDGAR's company search refused the company list for SIC ${run.sic} (HTTP ${e.status}). Retry later, or add peers with the search below.`, "upstream", e.status)
      : new PeerSearchError(`EDGAR's company search did not answer in time for SIC ${run.sic} (it can take 30–45 s per page): the peers could not be proposed. Retry, or add peers with the search below.`, "timeout");
  }
  sources.push({ sic: run.sic, source: own.source });
  const lists = [{ sic: run.sic, ciks: own.ciks }];
  let ranked = rankCandidates(run, lists, frames);
  await readFilers(ranked);
  let group: "sic4" | "sic3" = "sic4";
  const unread: string[] = [];
  if (!enoughInSic(qualify(run, ranked, filers).ok)) {
    group = "sic3";
    for (const code of groupCodes(run.sic)) {
      if (code === run.sic) continue;
      try {
        const l = await sicList(code, budget, stored);
        sources.push({ sic: code, source: l.source });
        lists.push({ sic: code, ciks: l.ciks });
      } catch (e) {
        if (!(e instanceof SecUpstreamError)) throw e;
        unread.push(code);
      }
    }
    ranked = rankCandidates(run, lists, frames);
    await readFilers(ranked);
  }
  const notes = sourceNotes(sources, unread, group === "sic3" ? run.sic.slice(0, 3) : null);
  if (filersSkipped) notes.push("The time limit was reached while reading the candidates' filings: some closer companies may be missing. Retry to read the rest.");
  const partial = unread.length > 0 || filersSkipped || sources.some((s) => s.source.kind === "stale");
  // Keep only what the proposal reads, so the recorded inputs stay small.
  const keep = new Set(ranked.map((c) => c.cik));
  return { inputs: { run, lists, frames: frames.filter((f) => keep.has(f.cik)), filers }, group, ranked, notes, partial };
}

/** The peer proposal for a run (cached a day per run and version when complete; a partial one is not cached). */
export async function proposePeersFor(run: RunInfo, budget: Budget = newBudget()): Promise<PeerProposal> {
  const key = `${PEERS_VERSION}|${run.cik}|${run.periodEnd}|${run.sic}|${run.revenueM}`;
  const hit = await getCached<PeerProposal>("peers-proposal", key);
  if (hit) return hit;
  const { inputs, group, ranked, notes, partial } = await proposalInputs(run, budget);
  const p = proposal(run, group, ranked, inputs.filers);
  const out: PeerProposal = { ...p, notes: [...p.notes, ...notes] };
  if (!partial) await setCached("peers-proposal", key, out, DAY_MS);
  return out;
}
