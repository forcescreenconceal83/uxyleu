// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
// Step 6 peer proposal (docs/decisions.md, "Step 6: peer proposal"). Code, not AI: from the SEC
// data, the companies with the run's SIC code (then its 3-digit industry group when too few are
// comparable in size), ranked by how close their revenue is to the run's, keeping only those that
// file a 10-K for a fiscal year ending within 12 months of the run's and that Footnote's method
// fits (no SPAC, bank, insurer or REIT). Revenue comes from EDGAR's XBRL frames (one figure per
// filer and calendar year). Every proposal says why it was proposed. Pure, unit-tested; the SEC
// calls are in lib/peers/sec.ts.

import { applicability } from "../finance/applicability";
import type { TenKFiling } from "../sec/parse";

/** Revenue tags read from the frames, in order of preference (the step-4 revenue line's tags). */
export const REVENUE_TAGS = ["Revenues", "RevenueFromContractWithCustomerExcludingAssessedTax", "RevenueFromContractWithCustomerIncludingAssessedTax", "SalesRevenueNet", "SalesRevenueGoodsNet"] as const;

/** At least this many peers; at most MAX. */
export const MIN_PEERS = 5;
export const MAX_PEERS = 8;
/** Beyond the first MIN_PEERS, a peer must be within this revenue ratio of the run's (0.2× to 5×). */
export const SIZE_BAND = 5;
/** A peer's 10-K must end within this many days of the run's fiscal-year end. */
export const FY_WINDOW_DAYS = 366;
/** Candidates whose submissions are read (closest in revenue first), per round. */
export const FILERS_TO_READ = 16;

export type Match = "sic4" | "sic3";

/** One row of an EDGAR frame (data.sec.gov/api/xbrl/frames/us-gaap/<tag>/USD/CY<yyyy>.json). */
export interface FrameRow {
  accn: string;
  cik: number;
  entityName: string;
  start?: string;
  end: string;
  val: number;
  /** Which frame (revenue tag) it came from. */
  tag: string;
}

/** The SEC's submissions for a candidate (lib/sec/company.ts list10KFilings), with its ticker. */
export interface Filer {
  cik: number;
  name: string;
  ticker: string | null;
  sic: string | null;
  sicDescription: string | null;
  tenKs: TenKFiling[];
}

export interface RunInfo {
  cik: number;
  name: string;
  sic: string;
  sicDescription: string | null;
  /** The run's fiscal-year end. */
  periodEnd: string;
  revenueM: number;
}

export interface Candidate {
  cik: number;
  entityName: string;
  sic: string;
  match: Match;
  revenueM: number;
  revenueEnd: string;
  revenueTag: string;
  revenueAccession: string;
  /** Revenue / the run's revenue. */
  ratio: number;
}

export interface Proposal extends Candidate {
  name: string;
  ticker: string | null;
  sicDescription: string | null;
  filing: { accession: string; reportDate: string; filingDate: string; primaryDocument: string; form: string; url: string };
  /** Why it was proposed (generated from the figures). */
  why: string[];
}

export interface Rejected {
  cik: number;
  name: string;
  reason: string;
}

export interface PeerProposal {
  run: RunInfo;
  /** "sic4": the SIC code was enough; "sic3": widened to the 3-digit industry group. */
  group: Match;
  peers: Proposal[];
  /** Qualified candidates not proposed, closest first: what "Replace" and "Add" offer. */
  bench: Proposal[];
  /** Candidates read and left out, with the reason (shown in the drawer, for transparency). */
  rejected: Rejected[];
  notes: string[];
}

const DAY_MS = 86_400_000;
const days = (a: string, b: string) => Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / DAY_MS;
const m1 = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const ratioWords = (r: number, name: string) => (r >= 1 ? `${r.toFixed(r >= 10 ? 0 : 1)}× ${name}'s` : `${(r * 100).toFixed(0)}% of ${name}'s`);

/** The calendar-year frame that holds a fiscal year: the year of (fiscal-year end − 6 months). NVIDIA 2015-01-25 → CY2014. */
export function frameYear(periodEnd: string): number {
  return new Date(Date.parse(`${periodEnd}T00:00:00Z`) - 182 * DAY_MS).getUTCFullYear();
}

/** The 3-digit industry group's SIC codes (3674 → 3670…3679). */
export const groupCodes = (sic: string) => Array.from({ length: 10 }, (_, i) => `${sic.slice(0, 3)}${i}`);

const PARTNERSHIP = /\b(L\.?P\.?|Limited Partnership|Cayman)\b/i;

/** Closeness in size: |ln(revenue / run revenue)| (twice as big and half as big are as close). */
export const sizeDistance = (ratio: number) => Math.abs(Math.log(ratio));

/**
 * Candidates from the SIC lists and the revenue frames: each CIK of the lists (not the run's)
 * with a positive revenue whose period ends within the window, the preferred tag first; ranked
 * closest in revenue first. `lists`: SIC code → CIKs (EDGAR company search), the run's own code
 * tagged "sic4", the other codes of its group "sic3".
 */
export function rankCandidates(run: RunInfo, lists: { sic: string; ciks: number[] }[], frames: FrameRow[]): Candidate[] {
  const bySic = new Map<number, string>();
  for (const l of lists) for (const c of l.ciks) if (!bySic.has(c) || l.sic === run.sic) bySic.set(c, l.sic);
  const best = new Map<number, FrameRow>();
  const rank = (t: string) => {
    const i = (REVENUE_TAGS as readonly string[]).indexOf(t);
    return i < 0 ? REVENUE_TAGS.length : i;
  };
  for (const f of frames) {
    if (f.cik === run.cik || !bySic.has(f.cik) || !(f.val > 0) || days(f.end, run.periodEnd) > FY_WINDOW_DAYS) continue;
    const had = best.get(f.cik);
    if (!had || rank(f.tag) < rank(had.tag)) best.set(f.cik, f);
  }
  const out: Candidate[] = [];
  for (const [cik, f] of best) {
    const sic = bySic.get(cik)!;
    const revenueM = f.val / 1e6;
    out.push({ cik, entityName: f.entityName, sic, match: sic === run.sic ? "sic4" : "sic3", revenueM, revenueEnd: f.end, revenueTag: f.tag, revenueAccession: f.accn, ratio: revenueM / run.revenueM });
  }
  // Twin registrants (same figures): the listed company before a partnership or holding vehicle.
  const vehicle = (c: Candidate) => Number(PARTNERSHIP.test(c.entityName));
  return out.sort((a, b) => sizeDistance(a.ratio) - sizeDistance(b.ratio) || vehicle(a) - vehicle(b) || a.cik - b.cik);
}

/** The candidate's 10-K for the run's year: the closest report date within 12 months, the original over an amendment. */
export function tenKFor(filer: Filer, periodEnd: string): TenKFiling | null {
  const near = filer.tenKs.filter((f) => /^\d{4}-\d{2}-\d{2}$/.test(f.reportDate) && days(f.reportDate, periodEnd) <= FY_WINDOW_DAYS);
  near.sort((a, b) => days(a.reportDate, periodEnd) - days(b.reportDate, periodEnd) || Number(a.isAmendment) - Number(b.isAmendment));
  if (!near.length) return null;
  const closest = near[0].reportDate;
  return near.find((f) => f.reportDate === closest && !f.isAmendment) ?? near[0];
}

/** Why a candidate is proposed, in plain words (SIC, revenue, fiscal year). */
export function whyLines(run: RunInfo, c: Candidate, filer: Filer, filing: TenKFiling): string[] {
  const desc = filer.sicDescription ? ` (${filer.sicDescription})` : "";
  const sicLine =
    c.match === "sic4"
      ? `Same SIC code as ${run.name}: ${c.sic}${desc}. Matched on the SIC code only: check that the business is comparable.`
      : `Same industry group ${run.sic.slice(0, 3)}x as ${run.name} (SIC ${run.sic}): its code is ${c.sic}${desc}. Too few companies of a similar size have ${run.sic}.`;
  return [
    sicLine,
    `Revenue ${m1(c.revenueM)} M$ for the year ended ${c.revenueEnd}: ${ratioWords(c.ratio, run.name)} ${m1(run.revenueM)} M$ (XBRL ${c.revenueTag}, ${c.revenueAccession}).`,
    `Files a 10-K for the fiscal year ended ${filing.reportDate} (${filing.accessionNumber}), ${Math.round(days(filing.reportDate, run.periodEnd) / 30.44)} months from ${run.name}'s (${run.periodEnd}).`,
  ];
}

/**
 * Keep the candidates that qualify, closest in size first: a 10-K within 12 months (not a 20-F or
 * 40-F filer), an operating company by its SIC code (no SPAC, bank, insurer or REIT), not a second
 * registrant with the same figures as one already kept (Avago / Broadcom Ltd / Broadcom Cayman).
 * Candidates without submissions read are skipped (not yet read, not rejected).
 */
export function qualify(run: RunInfo, ranked: Candidate[], filers: Record<number, Filer>): { ok: Proposal[]; rejected: Rejected[] } {
  const ok: Proposal[] = [];
  const rejected: Rejected[] = [];
  const seen = new Map<string, string>();
  for (const c of ranked) {
    const filer = filers[c.cik];
    if (!filer) continue;
    const fit = applicability(filer.sic ?? c.sic);
    if (fit.kind !== "operating") {
      rejected.push({ cik: c.cik, name: filer.name, reason: `${fit.badge}: Footnote's method does not fit` });
      continue;
    }
    const filing = tenKFor(filer, run.periodEnd);
    if (!filing) {
      rejected.push({ cik: c.cik, name: filer.name, reason: `No 10-K for a fiscal year ending within 12 months of ${run.periodEnd} (a foreign filer, or not yet listed)` });
      continue;
    }
    const twin = `${c.revenueM}|${c.revenueEnd}`;
    if (seen.has(twin)) {
      rejected.push({ cik: c.cik, name: filer.name, reason: `Same revenue and year-end as ${seen.get(twin)}: a related registrant` });
      continue;
    }
    seen.set(twin, filer.name);
    ok.push({
      ...c,
      sic: filer.sic ?? c.sic,
      name: filer.name,
      ticker: filer.ticker,
      sicDescription: filer.sicDescription,
      filing: { accession: filing.accessionNumber, reportDate: filing.reportDate, filingDate: filing.filingDate, primaryDocument: filing.primaryDocument, form: filing.form, url: filing.url },
      why: whyLines(run, c, filer, filing),
    });
  }
  return { ok, rejected };
}

const inBand = (p: { ratio: number }) => p.ratio >= 1 / SIZE_BAND && p.ratio <= SIZE_BAND;

/** The proposal from the qualified candidates (closest first): the closest MIN_PEERS, then up to MAX_PEERS within the size band. */
export function pickPeers(ok: Proposal[]): { peers: Proposal[]; bench: Proposal[] } {
  const peers: Proposal[] = [];
  const bench: Proposal[] = [];
  for (const p of ok) {
    if (peers.length < MIN_PEERS || (peers.length < MAX_PEERS && inBand(p))) peers.push(p);
    else bench.push(p);
  }
  return { peers, bench };
}

/** Whether the run's own SIC code gives enough peers of a comparable size, else the 3-digit group is added. */
export const enoughInSic = (ok: Proposal[]) => ok.filter(inBand).length >= MIN_PEERS;

/** Put the proposal together (after one or two rounds of lib/peers/sec.ts). */
export function proposal(run: RunInfo, group: Match, ranked: Candidate[], filers: Record<number, Filer>): PeerProposal {
  const { ok, rejected } = qualify(run, ranked, filers);
  const { peers, bench } = pickPeers(ok);
  const notes = [
    group === "sic3" ? `Fewer than ${MIN_PEERS} companies with SIC ${run.sic} are within ${SIZE_BAND}× of ${run.name}'s revenue: the industry group ${run.sic.slice(0, 3)}x was added.` : `Peers share ${run.name}'s SIC code ${run.sic}${run.sicDescription ? ` (${run.sicDescription})` : ""}.`,
    `Ranked by revenue closest to ${run.name}'s ${m1(run.revenueM)} M$ (EDGAR XBRL frames, calendar year ${frameYear(run.periodEnd)}).`,
    "The SIC code is the SEC's industry classification: it does not prove the businesses are alike. Exclude or replace a peer that is not comparable.",
  ];
  if (peers.length < MIN_PEERS) notes.push(`Only ${peers.length} compan${peers.length === 1 ? "y qualifies" : "ies qualify"}: add peers by ticker.`);
  return { run, group, peers, bench, rejected, notes };
}
