// What step 6 shows, written by code from the figures (CLAUDE.md §7b: no hardcoded company
// figures): the paired bars of the scene (reported vs economic earnings), the benchmark table
// (Company economic | Company basic | Peer median | each peer), the headline and the captions, and
// the chapters' explanations. A peer that is n/m is shown as such and left out of the median.
// Pure, unit-tested.

import { bigUnit, bigValue, type ExplainSection } from "../reformulate/story";
import type { Ratio } from "../roic/ratios";
import { BASIC_LABEL, type BenchFigures, type FigureKey } from "./basic";

const m1 = (n: number) => `${n < 0 ? "−" : ""}${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`;
const pct = (x: number, d = 1) => `${x < 0 ? "−" : ""}${Math.abs(x * 100).toFixed(d)}%`;
const money = (n: number) => `${bigValue(n)} ${bigUnit(n)}`;

/** The median of the values (null when none). */
export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export const ROWS: { key: FigureKey; label: string; kind: "pct" | "x" | "m"; what: string }[] = [
  { key: "nopatMargin", label: "NOPAT margin", kind: "pct", what: "NOPAT / sales: what the business keeps from each dollar of sales, after operating taxes." },
  { key: "turnover", label: "Operating asset turnover", kind: "x", what: "Sales / net operating assets: how hard the operating capital works." },
  { key: "roic", label: "ROIC (return on NOA)", kind: "pct", what: "NOPAT / net operating assets = NOPAT margin × turnover." },
  { key: "wacc", label: "WACC", kind: "pct", what: "The return investors require on the capital (step 5's method)." },
  { key: "spread", label: "Spread (ROIC − WACC)", kind: "pct", what: "Return on operating capital above (or below) its cost." },
  { key: "economicEarnings", label: "Economic earnings", kind: "m", what: "(ROIC − WACC) × NOA: the profit above the cost of all capital." },
];

export function figureText(r: Ratio, kind: "pct" | "x" | "m"): string {
  if (!r.ok) return "n/m";
  if (kind === "pct") return pct(r.value, 1);
  if (kind === "x") return `${r.value.toFixed(2)}×`;
  return m1(r.value);
}

export interface TableColumn {
  id: string;
  head: string;
  sub: string;
  kind: "economic" | "basic" | "median" | "peer";
  figures: BenchFigures | null;
  /** Loading or failed: the cell text instead of figures. */
  status?: string;
}

export interface TableCell {
  ratio: Ratio;
  text: string;
  /** For a median: how many peers it is the median of. */
  count?: number;
}

export interface PeerTable {
  columns: TableColumn[];
  rows: { key: FigureKey; label: string; what: string; cells: TableCell[] }[];
  /** Peers with figures (not n/m) the median is computed over. */
  medianOf: number;
}

const tick = (b: BenchFigures | null | undefined, name = "") => b?.ticker ?? (b?.name ?? name).split(/[ ,]/)[0];

/** The benchmark table: the company economic and basic, the peer median, then each peer (in list order). */
export function peerTable(company: { name: string; economic: BenchFigures | null; basic: BenchFigures | null }, peers: { cik: number; name: string; ticker: string | null; figures: BenchFigures | null; status?: string }[]): PeerTable {
  const usable = peers.filter((p) => p.figures && !p.figures.nm).map((p) => p.figures!);
  const columns: TableColumn[] = [
    { id: "economic", head: company.name, sub: "economic · with footnote adjustments", kind: "economic", figures: company.economic, status: company.economic ? undefined : "loading" },
    { id: "basic", head: company.name, sub: BASIC_LABEL, kind: "basic", figures: company.basic, status: company.basic ? undefined : "loading" },
    { id: "median", head: "Peer median", sub: `${usable.length} peer${usable.length === 1 ? "" : "s"} · ${BASIC_LABEL}`, kind: "median", figures: null },
    ...peers.map((p): TableColumn => ({ id: `peer:${p.cik}`, head: p.ticker ?? tick(p.figures, p.name), sub: BASIC_LABEL, kind: "peer", figures: p.figures, status: p.status })),
  ];
  const rows = ROWS.map((row) => ({
    ...row,
    cells: columns.map((c): TableCell => {
      if (c.kind === "median") {
        const xs = usable.map((f) => f[row.key]).filter((r): r is { ok: true; value: number } => r.ok).map((r) => r.value);
        const m = median(xs);
        const ratio: Ratio = m === null ? { ok: false, nm: "no peer with this figure" } : { ok: true, value: m };
        return { ratio, text: figureText(ratio, row.kind), count: xs.length };
      }
      const ratio: Ratio = c.figures ? c.figures[row.key] : { ok: false, nm: c.status ?? "loading" };
      return { ratio, text: c.figures ? figureText(ratio, row.kind) : c.status === "loading" ? "…" : "n/m" };
    }),
  }));
  return { columns, rows, medianOf: usable.length };
}

export interface ScenePair {
  id: string;
  label: string;
  /** Net income as filed. */
  reportedM: number;
  /** Economic earnings; null when n/m. */
  economicM: number | null;
  nm: string | null;
  isCompany: boolean;
}

export interface PeersScene {
  pairs: ScenePair[];
  /** The company's rank on economic earnings among the companies with a figure (1 = highest). */
  rank: number | null;
  ranked: number;
  caption: string;
  note: string;
}

/** Chapter ①: reported vs economic earnings, peers first (largest reported earnings first), the company last, highlighted. */
export function peersScene(companyName: string, economic: BenchFigures | null, peers: { name: string; ticker: string | null; figures: BenchFigures | null }[]): PeersScene {
  const pair = (id: string, label: string, f: BenchFigures, isCompany: boolean): ScenePair => ({ id, label, reportedM: f.netIncomeM, economicM: f.economicEarnings.ok ? f.economicEarnings.value : null, nm: f.nm ?? (f.economicEarnings.ok ? null : f.economicEarnings.nm), isCompany });
  const peerPairs = peers
    .filter((p) => p.figures)
    .map((p) => pair(`peer:${p.figures!.cik}`, p.ticker ?? tick(p.figures, p.name), p.figures!, false))
    .sort((a, b) => b.reportedM - a.reportedM);
  const pairs = economic ? [...peerPairs, pair("company", companyName, economic, true)] : peerPairs;
  const withEe = pairs.filter((p) => p.economicM !== null);
  const me = pairs.find((p) => p.isCompany);
  const rank = me && me.economicM !== null ? withEe.filter((p) => p.economicM! > me.economicM!).length + 1 : null;
  const nmCount = peerPairs.filter((p) => p.economicM === null).length;
  let caption = `Reported earnings (net income) and economic earnings for ${companyName} and ${peerPairs.length} peer${peerPairs.length === 1 ? "" : "s"}.`;
  if (me && me.economicM !== null && rank !== null) {
    const pos = me.economicM >= 0 ? "creates" : "destroys";
    caption = `${companyName} ${pos} ${money(Math.abs(me.economicM))} of economic value on ${money(me.reportedM)} of reported earnings: ${rank === 1 ? "the highest" : `number ${rank}`} of ${withEe.length} on economic earnings.`;
  }
  const note = [
    "Peers: basic, no footnote adjustments; the company: economic, with its validated adjustments.",
    nmCount ? `${nmCount} peer${nmCount === 1 ? " is" : "s are"} n/m (hatched): no economic earnings without a balance sheet that ties out and a WACC.` : "",
  ]
    .filter(Boolean)
    .join(" ");
  return { pairs, rank, ranked: withEe.length, caption, note };
}

/** The sentence under the headline numbers. */
export function peersHeadline(companyName: string, economic: BenchFigures | null, basic: BenchFigures | null, table: PeerTable): string {
  const roicRow = table.rows.find((r) => r.key === "roic")!;
  const med = roicRow.cells[2];
  if (!economic || !economic.roic.ok) return `${companyName}'s ROIC is not available yet.`;
  if (!med.ratio.ok) return `No peer has a meaningful ROIC yet: the median needs at least one peer whose balance sheet ties out.`;
  const gap = economic.roic.value - med.ratio.value;
  const like = basic && basic.roic.ok ? ` Like-for-like (basic, as the peers are computed) its ROIC is ${pct(basic.roic.value)}.` : "";
  return `${companyName} earns ${pct(economic.roic.value)} on its operating capital, ${Math.abs(gap) < 0.0005 ? "the same as" : `${(Math.abs(gap) * 100).toFixed(1)} points ${gap > 0 ? "above" : "below"}`} the peer median of ${pct(med.ratio.value)} (${med.count} peer${med.count === 1 ? "" : "s"}).${like}`;
}

/** Why the company appears twice in the table. */
export function twiceNote(companyName: string, economic: BenchFigures | null, basic: BenchFigures | null): string {
  const both = economic && basic && economic.roic.ok && basic.roic.ok ? [basic.roic.value, economic.roic.value] : null;
  const diff = !both ? "" : Math.abs(both[1] - both[0]) < 0.0005 ? ` Here both give ${pct(both[1])}: no footnote adjustment changes ${companyName}'s ROIC in this run.` : ` Here the footnote adjustments move its ROIC from ${pct(both[0])} (basic) to ${pct(both[1])} (economic).`;
  return `${companyName} is shown twice. "Economic" is the result of steps 2–5: footnote items found, classified and validated. The peers get no footnote reading, so "basic" computes ${companyName} the same way they are computed (face statements, code rules, sourced defaults): compare the peers with the basic column.${diff}`;
}

/** The chapters' explanations (Explain button), from the figures. */
export function explainPeersChapter(n: 1 | 2 | 3, companyName: string, table: PeerTable, scene: PeersScene, group: "sic4" | "sic3" | null): ExplainSection[] {
  if (n === 1)
    return [
      { heading: "What the bars show", lines: ["Grey: reported earnings, the net income in each 10-K.", "Blue (green when positive, red when negative): economic earnings = (ROIC − WACC) × NOA, the profit left after paying for all the capital, debt and equity.", scene.caption] },
      { heading: "Why they differ", lines: ["Net income only charges the cost of debt (interest). Economic earnings also charge the cost of equity, so a company can report a profit and still destroy value.", "A peer whose balance sheet does not tie out, or with no WACC, has no economic earnings: it is shown hatched and labelled n/m."] },
    ];
  if (n === 2)
    return [
      { heading: "How each column is computed", lines: [`Economic: steps 4 and 5 of this run, with the footnote adjustments the analyst validated.`, `Basic: the same code with no footnote item, for ${companyName} and every peer: face statements of the 10-K, the line rules, operating cash 2% of sales, the filing's tax rate, ASC 842 lease interest by rule, pre-ASC 842 leases not capitalised.`, "WACC: the run's risk-free rate and equity risk premium for everyone; each company's own industry beta (Damodaran, by SIC code), debt and cost of debt."] },
      { heading: "The median", lines: [`The middle value of the ${table.medianOf} peer${table.medianOf === 1 ? "" : "s"} with figures (an even count: the average of the two middle values). n/m peers are left out.`] },
    ];
  return [
    { heading: "How the peers were proposed", lines: [group === "sic3" ? "Too few companies with the same SIC code are comparable in size, so the industry group (first 3 digits) was added." : "Same SIC code (the SEC's industry classification).", "Closest in revenue (EDGAR XBRL frames), at least 5 and at most 8, within 0.2× to 5× of the company's revenue beyond the first 5.", "Each must file a 10-K for a fiscal year ending within 12 months of the company's; SPACs, banks, insurers and REITs are left out."] },
    { heading: "What the analyst decides", lines: ["The SIC code says nothing about the business model: exclude a peer that is not comparable, replace it, or add one by ticker. Each change needs a reason and is written to the journal."] },
  ];
}
