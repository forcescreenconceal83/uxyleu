// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
// Step 8 — how a ROIC universe snapshot is built (scripts/roic-quintiles.script.ts, run once,
// locally): a reported-basis ROIC for every US company in the SEC XBRL frames of one calendar
// year, the exclusions counted, and the quintile cut-offs. Operating income is the annual
// frame (CY{y}); the balances are the year-end instant (CY{y}Q4I), a known approximation for
// fiscal years that do not end in December. Pure, unit-tested.

import { cutoffsOf, type QuintileFile } from "./quintiles";

/** One row of a frames response. */
export interface FrameRow {
  cik: number;
  entityName: string;
  loc?: string;
  val: number;
  accn: string;
  end: string;
  start?: string;
}

/** The frames used, by role; the first present tag of a role wins, except where they add up. */
export function universeTags(year: number) {
  return {
    operatingIncome: ["OperatingIncomeLoss"],
    equity: ["StockholdersEquity"],
    /** LongTermDebt (current + non-current) if present, else the two parts added. */
    longTermDebt: ["LongTermDebt"],
    longTermDebtParts: ["LongTermDebtNoncurrent", "LongTermDebtCurrent"],
    /** Added on top of long-term debt. */
    shortTermDebt: ["ShortTermBorrowings", "CommercialPaper"],
    cash: ["CashAndCashEquivalentsAtCarryingValue", "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents"],
    /** The first present one, so that a company tagging both is not counted twice. */
    securities: ["MarketableSecuritiesCurrent", "ShortTermInvestments"],
    /** From CY2019 (ASC 842): the total if present, else its two parts. */
    ...(year >= 2019 ? { leases: ["OperatingLeaseLiability"], leaseParts: ["OperatingLeaseLiabilityCurrent", "OperatingLeaseLiabilityNoncurrent"] } : {}),
  } as Record<string, string[]>;
}

/** US federal statutory rate: 35% through 2017, 21% from 2018. */
export const statutoryRateFor = (year: number) => (year >= 2018 ? 0.21 : 0.35);

/** Invested capital below this (M$) is a shell or a fund vehicle, not an operating business. */
export const IC_FLOOR_M = 10;

export type SicClass = "financial" | "spac" | "realEstate" | "operating" | "none";

/** Banks and insurers 6000–6499, blank checks 6770, real estate, REITs and holding companies 6500–6799. */
export function sicClass(sic: string | null | undefined): SicClass {
  const n = Number(sic);
  if (!sic || !Number.isInteger(n) || n <= 0) return "none";
  if (n === 6770) return "spac";
  if (n >= 6000 && n <= 6499) return "financial";
  if (n >= 6500 && n <= 6799) return "realEstate";
  return "operating";
}

export interface CompanyRoic {
  cik: number;
  name: string;
  roic: number;
  icM: number;
}

export interface BuildResult {
  candidates: number;
  numeric: CompanyRoic[];
  exclusions: Record<string, number>;
}

/** Each company's reported-basis ROIC from the frames (frames: tag → rows), before the SIC screen. */
export function companyRoics(year: number, frames: Record<string, FrameRow[]>): BuildResult {
  const tags = universeTags(year);
  const t = statutoryRateFor(year);
  const by = new Map<string, Map<number, FrameRow>>();
  for (const [tag, rows] of Object.entries(frames)) by.set(tag, new Map(rows.map((r) => [r.cik, r])));
  const get = (tag: string, cik: number) => by.get(tag)?.get(cik)?.val;
  const first = (list: string[] | undefined, cik: number) => {
    for (const tag of list ?? []) {
      const v = get(tag, cik);
      if (v !== undefined) return v;
    }
    return undefined;
  };
  const sum = (list: string[] | undefined, cik: number) => (list ?? []).reduce((s, tag) => s + (get(tag, cik) ?? 0), 0);
  const ex = { nonUS: 0, missingData: 0, icNonPositive: 0, icBelowFloor: 0, nonFinite: 0 };
  const oi = frames[tags.operatingIncome[0]] ?? [];
  const numeric: CompanyRoic[] = [];
  for (const row of oi) {
    if (!row.loc?.startsWith("US-")) {
      ex.nonUS++;
      continue;
    }
    const cik = row.cik;
    const equity = first(tags.equity, cik);
    const cash = first(tags.cash, cik);
    if (equity === undefined || cash === undefined) {
      ex.missingData++;
      continue;
    }
    const ltd = first(tags.longTermDebt, cik) ?? sum(tags.longTermDebtParts, cik);
    const leases = tags.leases ? (first(tags.leases, cik) ?? sum(tags.leaseParts, cik)) : 0;
    const debt = ltd + sum(tags.shortTermDebt, cik) + leases;
    const icM = (equity + debt - cash - (first(tags.securities, cik) ?? 0)) / 1e6;
    if (!(icM > 0)) {
      ex.icNonPositive++;
      continue;
    }
    if (icM < IC_FLOOR_M) {
      ex.icBelowFloor++;
      continue;
    }
    const roic = (row.val / 1e6) * (1 - t) / icM;
    if (!Number.isFinite(roic)) {
      ex.nonFinite++;
      continue;
    }
    numeric.push({ cik, name: row.entityName, roic, icM });
  }
  return { candidates: oi.length, numeric, exclusions: ex };
}

/** The snapshot: the SIC screen applied, the cut-offs of what is kept. */
export function universeFile(year: number, built: BuildResult, sicOf: (cik: number) => string | null, retrieved: string): QuintileFile {
  const ex: Record<string, number> = { ...built.exclusions, financial: 0, spac: 0, realEstate: 0, noSic: 0 };
  const kept = built.numeric.filter((c) => {
    const k = sicClass(sicOf(c.cik));
    if (k === "operating") return true;
    ex[k === "none" ? "noSic" : k]++;
    return false;
  });
  const t = statutoryRateFor(year);
  return {
    source: "SEC EDGAR XBRL frames API (us-gaap), companies' own 10-K data",
    url: "https://data.sec.gov/api/xbrl/frames/",
    frame: `CY${year}`,
    year,
    retrieved,
    method: `Reported-basis ROIC = OperatingIncomeLoss (CY${year}) × (1 − ${t * 100}%) ÷ invested capital at CY${year}Q4I, invested capital = StockholdersEquity + debt${year >= 2019 ? " + operating lease liabilities" : ""} − cash − current marketable securities, kept when > ${IC_FLOOR_M} M$. US companies (frames location US-…), SIC from EDGAR submissions; banks, insurers (6000–6499), real estate and REITs (6500–6799), blank checks (6770) and companies without a SIC excluded. Cut-offs: 20th/40th/60th/80th percentiles, linear interpolation; no winsorising (percentiles do not move with the tails). Balances are at the calendar year-end while operating income is each company's fiscal year: an approximation for fiscal years not ending in December.`,
    taxRate: t,
    tags: universeTags(year),
    universe: { candidates: built.candidates, kept: kept.length },
    exclusions: ex,
    extremeAbs100: kept.filter((c) => Math.abs(c.roic) > 1).length,
    cutoffs: cutoffsOf(kept.map((c) => c.roic)),
  };
}
