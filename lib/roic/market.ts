// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
// Market inputs for the cost of capital, from dated snapshots in data/market/ (written by
// scripts/market-snapshot.py; never fetched from third-party sites at runtime):
// - equity risk premium: Damodaran's implied ERP (FCFE) at the last year end before the
//   fiscal-year end (published in early January, so it was public at that date);
// - industry betas: Damodaran's US file published in the January closest before the
//   fiscal-year end (within a year), else the January 2026 file, labelled as such;
// - 10-year Treasury (DGS10): an offline fallback at the demo runs' fiscal-year ends, used
//   when the FRED route does not answer.
// Pure, unit-tested.

import erpJson from "../../data/market/damodaran-erp.json";
import b2015 from "../../data/market/damodaran-betas-2015.json";
import b2016 from "../../data/market/damodaran-betas-2016.json";
import b2024 from "../../data/market/damodaran-betas-2024.json";
import b2025 from "../../data/market/damodaran-betas-2025.json";
import b2026 from "../../data/market/damodaran-betas-2026.json";
import dgs10Json from "../../data/market/dgs10.json";

export interface ErpPoint {
  year: number;
  asOf: string;
  erpFcfe: number;
  tbond: number | null;
}

export interface ErpPick extends ErpPoint {
  retrieved: string;
  url: string;
  calc: string;
}

export interface IndustryBeta {
  industry: string;
  firms: number;
  beta: number;
  deRatio: number;
  taxRate: number;
  unleveredBeta: number;
  cashFirmValue: number;
  unleveredBetaCash: number;
}

export interface BetaFile {
  file: string;
  dataDate: string;
  label: string;
  retrieved: string;
  industries: IndustryBeta[];
}

export interface BetaFilePick {
  file: BetaFile;
  /** Not the file closest before the fiscal year: the latest one, said so. */
  fallback: string | null;
}

export const ERP_SNAPSHOT = erpJson as { source: string; url: string; retrieved: string; note: string; values: ErpPoint[] };
export const BETA_FILES: BetaFile[] = [b2015, b2016, b2024, b2025, b2026];
export const LATEST_BETA_FILE = b2026 as BetaFile;
export const DGS10_SNAPSHOT = dgs10Json as { source: string; url: string; retrieved: string; values: { fiscalYearEnd: string; date: string; rate: number }[] };

const DAY = 86_400_000;
export const dateWords = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const pct = (x: number) => `${(x * 100).toFixed(2)}%`;

/** The implied ERP at the last year end strictly before the fiscal-year end; null before the series starts. */
export function erpFor(fyEnd: string, values: ErpPoint[] = ERP_SNAPSHOT.values): ErpPick | null {
  const hit = values.filter((v) => v.asOf < fyEnd).sort((a, b) => a.asOf.localeCompare(b.asOf)).at(-1);
  if (!hit) return null;
  return { ...hit, retrieved: ERP_SNAPSHOT.retrieved, url: ERP_SNAPSHOT.url, calc: `Damodaran implied ERP (FCFE) at ${dateWords(hit.asOf)}, the latest before the fiscal-year end (${dateWords(fyEnd)}): ${pct(hit.erpFcfe)}` };
}

/** The beta file published closest before the fiscal-year end (within a year), else the latest file, labelled. */
export function betaFileFor(fyEnd: string, files: BetaFile[] = BETA_FILES): BetaFilePick {
  const before = files.filter((f) => f.dataDate <= fyEnd).sort((a, b) => a.dataDate.localeCompare(b.dataDate)).at(-1);
  if (before && Date.parse(fyEnd) - Date.parse(before.dataDate) <= 366 * DAY) return { file: before, fallback: null };
  const latest = [...files].sort((a, b) => a.dataDate.localeCompare(b.dataDate)).at(-1)!;
  return { file: latest, fallback: `No archived Damodaran file near ${dateWords(fyEnd)}: the ${latest.label.replace(" data", "")} file is used` };
}

/** Industry names Damodaran spelled differently in earlier files. */
const ALIASES: Record<string, string[]> = { "Publishing & Newspapers": ["Publshing & Newspapers"] };

export function industryBeta(file: BetaFile, industry: string): IndustryBeta | null {
  const names = [industry, ...(ALIASES[industry] ?? [])];
  return file.industries.find((i) => names.includes(i.industry)) ?? null;
}

/** Every industry a file lists (the analyst's choice), without the market totals. */
export const industryNames = (file: BetaFile) => file.industries.map((i) => i.industry).filter((n) => !n.startsWith("Total Market"));

/** The snapshot DGS10 at a fiscal-year end, when the date is one of the demo runs'. */
export function dgs10Snapshot(fyEnd: string): { rate: number; date: string; retrieved: string } | null {
  const hit = DGS10_SNAPSHOT.values.find((v) => v.fiscalYearEnd === fyEnd);
  return hit ? { rate: hit.rate, date: hit.date, retrieved: DGS10_SNAPSHOT.retrieved } : null;
}
