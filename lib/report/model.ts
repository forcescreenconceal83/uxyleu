// Step 8 — the report as data: every section of the printed report, built from the confirmed
// figures of steps 4, 5 and 7, the rating, the analysis confidence and the journal. Every figure
// carries its source: a page of the 10-K on EDGAR (with the quote), an XBRL tag, a published
// source (FRED, Damodaran…) with its date, or the desk step that computed it. The sentences are
// the ones code generates on the desk (lib/reformulate/story.ts, lib/roic/scene.ts); nothing is
// computed here beyond formatting. Pure, unit-tested.

import type { ExtractedItem } from "../ai/verify";
import type { ChecksState } from "../checks/decisions";
import { AREA_LABEL, type CheckSource } from "../checks/types";
import type { LineSource } from "../finance/mapping";
import type { Reformulation } from "../finance/reformulation";
import type { JournalEntry } from "../journal";
import type { AssumptionBox } from "../reformulate/boxes";
import { earningsTable, type TableRow } from "../reformulate/scene";
import { SOURCES } from "../reformulate/sources";
import { num, shortName } from "../reformulate/story";
import type { EconomicEarnings } from "../roic/economic";
import { dateWords } from "../roic/market";
import type { RoicRatios } from "../roic/ratios";
import { dupontTable, ratioText, roicCaption, roicHeadline, type RoicBox, type WaccRow } from "../roic/scene";
import { ROIC_SOURCES } from "../roic/sources";
import type { InputMeta, RoicAssumptionKey, WaccResult } from "../roic/wacc";
import type { ToolId } from "../workflow";
import type { Confidence } from "./confidence";
import { formatBand, type ReportState, type SignOffStatus } from "./decisions";
import { universeLabel } from "./quintiles";
import { DISCLAIMER, PILL, type Criterion, type FigSource, type Rating } from "./rating";
import { QUINTILE_FILES } from "./universes";

export const REPORT_FOOTER = "Generated with Footnote — AI-assisted, analyst-validated. Figures computed by code from the 10-K; AI proposals marked as such.";

export type SourceLink =
  | { kind: "page"; label: string; url: string; page: string | null; quote?: string }
  | { kind: "xbrl"; label: string; url: string; tag: string; conversion?: string }
  | { kind: "step"; label: string; url: string; step: ToolId }
  | { kind: "external"; label: string; url: string; date: string | null };

/** A figure as printed, with where it comes from. */
export interface Fig {
  text: string;
  source: SourceLink;
}

export interface ReportFiling {
  company: string;
  ticker: string;
  cik: string;
  accession: string;
  doc: string;
  fiscalYear: string;
  periodEnd: string;
}

export interface ReportPeers {
  columns: string[];
  rows: { label: string; cells: Fig[] }[];
  note?: string;
}

export interface ReportInput {
  filing: ReportFiling;
  r: Reformulation;
  /** Step 4's headline sentence (lib/reformulate/story.ts). */
  headline: string;
  /** The AI proposals as stored (model and prompt version of each item). */
  items: ExtractedItem[];
  journal: JournalEntry[];
  ratios: RoicRatios;
  wacc: WaccResult;
  ee: EconomicEarnings;
  waccRows: WaccRow[];
  roicMeta: Record<RoicAssumptionKey, InputMeta>;
  boxes4: AssumptionBox[];
  boxes5: RoicBox[];
  checks: ChecksState;
  checkSummary: string;
  rating: Rating;
  confidence: Confidence;
  report: ReportState;
  signOff: SignOffStatus;
  /** Step 6's table when the run has one; the section is left out otherwise. */
  peers?: ReportPeers | null;
  now: Date;
}

export interface AdjustmentRow {
  id: string;
  kind: TableRow["kind"];
  label: string;
  note?: string;
  reported: Fig | null;
  adjustment: Fig | null;
  adjusted: Fig | null;
  quote?: string;
  page?: string | null;
  /** Who proposed it and who decided it (items only). */
  decidedBy?: string;
}

export interface ReportModel {
  filing: ReportFiling & { filingUrl: string; documentUrl: string };
  cover: {
    company: string;
    rating: Rating;
    confidence: Confidence;
    date: string;
    signOff: SignOffStatus;
    signOffText: string;
    disclaimer: string;
  };
  summary: { sentences: { text: string; source: SourceLink }[]; figures: { label: string; reported: Fig | null; economic: Fig }[] };
  adjustments: { rows: AdjustmentRow[]; roundingNote: boolean };
  returns: {
    earnings: { label: string; note?: string; cells: [Fig, Fig, Fig] }[];
    capital: { label: string; note?: string; cells: [Fig, Fig, Fig] }[];
    ratios: { label: string; op?: string; reported: Fig; economic: Fig }[];
    wacc: { label: string; value: Fig; calc: string; pill: string | null }[];
  };
  checks: { summary: string; rows: { area: string; title: string; status: "pass" | "warn" | "fail"; explanation: string; decision: string; source: SourceLink }[]; passed: number };
  /** The rating's criteria and diagnostics, every figure with its source. */
  ratingDetail: {
    criteria: (Omit<Criterion, "figures"> & { figures: { label: string; value: Fig; note?: string }[] })[];
    diagnostics: { label: string; formula: string; value: Fig; nm: string | null }[];
  };
  assumptions: { step: "4" | "5" | "8"; name: string; value: Fig; pill: string; edited: boolean; reason: string | null }[];
  peers: ReportPeers | null;
  journal: { at: string; tool: string; item: string; proposal: string; decision: string; reason: string; model: string; prompt: string }[];
  footer: string;
  disclaimer: string;
}

// ——— Links ———

const noDashes = (a: string) => a.replace(/-/g, "");
export const filingIndexUrl = (f: Pick<ReportFiling, "cik" | "accession">) => `https://www.sec.gov/Archives/edgar/data/${Number(f.cik)}/${noDashes(f.accession)}/${f.accession}-index.htm`;
export const documentUrl = (f: Pick<ReportFiling, "cik" | "accession" | "doc">) => `https://www.sec.gov/Archives/edgar/data/${Number(f.cik)}/${noDashes(f.accession)}/${f.doc}`;
export const stepUrl = (f: Pick<ReportFiling, "ticker" | "accession">, step: ToolId) => `/desk?ticker=${encodeURIComponent(f.ticker)}&accession=${f.accession}${step === "4" || step === "5" || step === "7" || step === "8" ? `&step=${step}` : ""}`;
/** The SEC's JSON of one XBRL concept for the company (every value it filed under that tag). */
export function conceptUrl(cik: string, tag: string): string {
  const [ns, name] = tag.includes(":") ? tag.split(":") : ["us-gaap", tag];
  return `https://data.sec.gov/api/xbrl/companyconcept/CIK${cik.padStart(10, "0")}/${ns}/${name}.json`;
}

const STEP_NAME: Partial<Record<ToolId, string>> = { "2": "Step 2 · extraction", "3": "Step 3 · classification", "4": "Step 4 · NOPAT & NOA", "5": "Step 5 · ROIC vs WACC", "7": "Step 7 · checks", "8": "Step 8 · rating" };

export function makeLinks(f: ReportFiling) {
  const step = (s: ToolId, label?: string): SourceLink => ({ kind: "step", step: s, label: label ?? STEP_NAME[s] ?? `Step ${s}`, url: stepUrl(f, s) });
  const page = (p: string | null, quote?: string, label?: string): SourceLink => ({ kind: "page", label: label ?? (p ? `10-K p. ${p}` : "10-K"), page: p, quote, url: documentUrl(f) });
  const xbrl = (s: LineSource): SourceLink => ({ kind: "xbrl", label: `XBRL ${s.tag}`, tag: s.tag, conversion: s.conversion, url: conceptUrl(f.cik, s.tag) });
  const external = (label: string, url: string, date: string | null): SourceLink => ({ kind: "external", label: date ? `${label}, ${dateWords(date)}` : label, url, date });
  /** A step-7 check's own source. */
  const check = (x: CheckSource | undefined): SourceLink =>
    !x ? step("7") : x.kind === "page" ? page(x.page ?? null, x.quote, x.label) : x.kind === "xbrl" && x.tag ? { kind: "xbrl", label: x.label, tag: x.tag, url: conceptUrl(f.cik, x.tag) } : step(x.step ?? "7", x.label);
  return { step, page, xbrl, external, check };
}

// ——— Formatting ———

const MINUS = "−";
const signed = (n: number) => (n > 0 ? `+${num(n)}` : n < 0 ? num(n) : "0.0");
const pct = (x: number, d = 1) => `${x < 0 ? MINUS : ""}${Math.abs(x * 100).toFixed(d)}%`;
const longDate = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const timeText = (iso: string) => `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;

const TOOL_NAME: Record<string, string> = { "2-extract": "2 Extract", "3-classify": "3 Classify", "4-reformulate": "4 NOPAT & NOA", "5-roic": "5 ROIC", "7-checks": "7 Checks", "8-report": "8 Report" };
const DECISION_WORD: Record<string, string> = {
  accept: "Accepted",
  modify: "Modified",
  reject: "Rejected",
  regenerate: "Regenerated",
  explain: "Explain requested",
  explain_regenerate: "Explanation regenerated",
  reopen: "Decision changed",
  undo: "Undone",
  reset: "Reset",
  carry_over: "Carried over",
  set_threshold: "Threshold set",
  set_assumption: "Changed",
  map_line: "Line mapped",
  map_line_bulk: "Lines confirmed (all)",
  revert: "Reverted",
  reset_step: "Step reset",
  confirm_step: "Step confirmed",
  confirm_check: "Check accepted",
  send_back: "Sent back",
  sign_off: "Signed off",
};

const asText = (v: unknown) => (v === null || v === undefined ? "—" : Array.isArray(v) ? v.join(" / ") : typeof v === "object" ? JSON.stringify(v) : String(v));

/** What the AI (or code) proposed, as the journal kept it. */
function proposalText(e: JournalEntry): string {
  if (e.classification) {
    const p = e.classification.proposed;
    return `${p.operating}, ${p.recurring}: ${p.treatment} (confidence ${p.confidence.toFixed(2)}${p.rule ? `, rule ${p.rule}` : ""})`;
  }
  if (e.aiProposal) return `${e.aiProposal.amountAsPrinted} ${e.aiProposal.unit}${e.aiProposal.amountM === null ? "" : ` → ${num(e.aiProposal.amountM)} M$`} (confidence ${e.aiProposal.confidence.toFixed(2)})`;
  if (e.assumption) return `${asText(e.assumption.from)} → ${asText(e.assumption.to)}`;
  if (e.check) return `check ${e.check.id}: ${e.check.status}`;
  if (e.signOff) return `rating ${e.signOff.rating}`;
  if (e.snapshot) return Object.entries(e.snapshot).map(([k, v]) => `${k} ${Math.abs(v) < 5 ? v.toFixed(4) : num(v)}`).join(", ");
  return "—";
}

const ITEM_DECISIONS = new Set(["accept", "modify", "reject", "carry_over", "reopen", "reset"]);

/** Who proposed an item and who decided it, from the journal (extraction and classification). */
export function decidedBy(item: ExtractedItem | undefined, itemId: string, journal: JournalEntry[]): string {
  const undone = new Set(journal.filter((e) => e.decision === "undo" && e.undoes).map((e) => e.undoes!));
  const live = journal.filter((e) => !undone.has(e.id) && (e.itemId === itemId || e.itemId === "*") && (e.tool === "2-extract" || e.tool === "3-classify" || !e.tool) && ITEM_DECISIONS.has(e.decision));
  const last = (tool: string) => live.filter((e) => (e.tool ?? "2-extract") === tool).at(-1);
  const proposed = item ? `AI proposal: ${item.model} (prompt ${item.promptVersion})` : "Code proposal";
  const words = (e: JournalEntry | undefined, what: string) => {
    if (!e || e.decision === "reopen" || e.decision === "reset") return `${what} not decided`;
    const how = e.decision === "carry_over" ? "carried over from an earlier reading" : e.decision === "modify" ? (e.classification?.decided ? `changed to “${e.classification.decided.treatment}”` : `amount changed to ${num(e.newAmountM ?? 0)} M$`) : e.decision === "reject" ? "rejected" : "accepted";
    return `${what} ${how}${e.bulk ? " in bulk (“Confirm all”)" : ""}${e.reason ? ` — “${e.reason}”` : ""}`;
  };
  return `${proposed}. Analyst: ${words(last("2-extract"), "extraction")}; ${words(last("3-classify"), "classification")}.`;
}

// ——— The model ———

export function buildReport(x: ReportInput): ReportModel {
  const f = x.filing;
  const L = makeLinks(f);
  const company = shortName(f.company, f.ticker);
  const cur = x.r.current;
  const st = cur.statements;
  const step4 = L.step("4");
  const step5 = L.step("5");
  const fig = (text: string, source: SourceLink): Fig => ({ text, source });
  const lineSource = (s: LineSource | null, printed?: { page: string | null }) => (s ? L.xbrl(s) : printed ? L.page(printed.page) : step4);

  // Cover
  const so = x.signOff;
  const signOffText = !so.signed ? "Not signed off" : so.stale ? `Sign-off by ${so.name} on ${longDate(new Date(so.at!))} is stale: ${so.changedSince.length ? `${so.changedSince.length} change${so.changedSince.length === 1 ? "" : "s"} since` : so.staleReason}` : `Signed off by ${so.name}, ${longDate(new Date(so.at!))}`;

  // Summary
  const eco = x.ratios.economic.current;
  const rep = x.ratios.reported.current;
  const w = x.wacc.wacc;
  const summary: ReportModel["summary"] = {
    sentences: [
      { text: x.headline, source: step4 },
      { text: roicHeadline(company, eco), source: step5 },
      { text: roicCaption(company, x.ee), source: step5 },
    ],
    figures: [
      { label: "Net income (as filed)", reported: fig(num(rep.netIncomeM), lineSource(st.netIncome.source, st.netIncome.printed)), economic: fig(num(eco.netIncomeM), lineSource(st.netIncome.source, st.netIncome.printed)) },
      { label: "NOPAT", reported: fig(num(rep.nopatM), step4), economic: fig(num(eco.nopatM), step4) },
      { label: "Net operating assets (NOA)", reported: fig(num(rep.balances.noaM), step4), economic: fig(num(eco.balances.noaM), step4) },
      { label: "ROIC", reported: fig(ratioText(rep.alternative.roic, "rate"), step5), economic: fig(ratioText(eco.alternative.roic, "rate"), step5) },
      { label: "WACC", reported: null, economic: fig(w.ok ? pct(w.value, 2) : "n/m", step5) },
      { label: "Economic earnings (ROIC − WACC) × NOA", reported: null, economic: fig(x.ee.value.ok ? num(x.ee.value.value) : "n/m", step5) },
    ],
  };

  // Adjustments: step 4's table, every item with its quote, page and who decided it.
  const table = earningsTable(cur, x.r.items, [], []);
  const byId = new Map(x.items.map((i) => [i.id, i]));
  const rowSource = (row: TableRow): SourceLink =>
    row.source ? L.page(row.source.page, row.source.quote) : row.id === "oi" ? lineSource(st.operatingIncome.source, st.operatingIncome.printed) : row.id === "tax" ? lineSource(st.tax.source, st.tax.printed) : step4;
  const adjustments: AdjustmentRow[] = table.rows.map((row) => {
    const src = rowSource(row);
    const item = row.itemId ? byId.get(row.itemId) : undefined;
    return {
      id: row.id,
      kind: row.kind,
      label: row.label,
      note: row.note,
      reported: row.show.r === null ? null : fig(num(row.show.r), src),
      adjustment: row.show.a === null ? null : fig(signed(row.show.a), row.kind === "item" || row.kind === "kept" ? src : step4),
      adjusted: row.show.d === null ? null : fig(num(row.show.d), row.kind === "item" || row.kind === "kept" ? step4 : src),
      quote: row.source?.quote,
      page: row.source?.page,
      decidedBy: row.itemId && (row.kind === "item" || row.kind === "kept" || row.kind === "open") ? decidedBy(item, row.itemId, x.journal) : undefined,
    };
  });

  // Return and cost of capital
  const dupont = dupontTable(rep, eco, x.r.basic.current, cur);
  const amountRow = (a: (typeof dupont.earnings)[number]) => ({ label: a.label, note: a.note, cells: [fig(num(a.show.r), step5), fig(signed(a.show.a), step5), fig(num(a.show.e), step5)] as [Fig, Fig, Fig] });
  const waccSource = (row: WaccRow): SourceLink => {
    if (!row.key) return step5;
    const m = x.roicMeta[row.key];
    if (row.edited) return L.step("5", `Changed by the analyst · step 5`);
    if (m.sourceId) return L.external(ROIC_SOURCES[m.sourceId].short === "FRED" ? (m.pill === "FRED · snapshot" ? "FRED DGS10 (snapshot)" : "FRED DGS10") : ROIC_SOURCES[m.sourceId].short, ROIC_SOURCES[m.sourceId].url, m.date);
    if (m.pill.startsWith("from the 10-K") || m.pill === "statutory rate" || m.pill === "approximation: public float" || m.pill === "book equity") return L.page(null, undefined, `10-K${m.date ? `, ${dateWords(m.date)}` : ""} · ${m.pill}`);
    return step5;
  };
  const returns: ReportModel["returns"] = {
    earnings: dupont.earnings.map(amountRow),
    capital: dupont.capital.map(amountRow),
    ratios: dupont.ratios.map((r) => ({ label: r.label, op: r.op, reported: fig(ratioText(r.reported, r.kind), step5), economic: fig(ratioText(r.economic, r.kind), step5) })),
    wacc: x.waccRows.map((r) => ({ label: r.label, value: fig(r.value, waccSource(r)), calc: r.calc, pill: r.pill })),
  };

  // Checks: every warning and failure with its decision.
  const ck = x.checks;
  const checks: ReportModel["checks"] = {
    summary: x.checkSummary,
    passed: ck.rows.filter((r) => r.check.status === "pass").length,
    rows: ck.rows
      .filter((r) => r.check.status !== "pass")
      .map((r) => ({
        area: AREA_LABEL[r.check.area],
        title: r.check.title,
        status: r.check.status,
        explanation: r.check.explanation,
        decision: r.decision === "confirmed" && !r.stale ? `Checked, acceptable: “${r.entry?.reason ?? ""}”` : r.decision === "sent_back" ? `Sent back to step ${r.sentTo}: “${r.entry?.reason ?? ""}”` : r.stale ? "Changed since it was decided: open" : "Not decided",
        source: L.check(r.check.sources[0]),
      })),
  };

  // The rating, every figure linked: a desk step, an XBRL concept, the frames snapshot or the rule.
  const bandEdited = x.report.edited;
  const figSource = (s: FigSource): SourceLink => {
    if (s.kind === "step") return L.step(s.step);
    if (s.kind === "xbrl") return L.xbrl({ tag: s.tag } as LineSource);
    if (s.kind === "rule") return L.step("8", bandEdited ? "Changed by the analyst · step 8" : `${PILL.practice} · step 8`);
    const file = QUINTILE_FILES.find((q) => q.frame === s.frame);
    return L.external(`${PILL.frames} ${s.frame}`, `https://data.sec.gov/api/xbrl/frames/us-gaap/OperatingIncomeLoss/USD/${s.frame}.json`, file?.retrieved ?? null);
  };
  const ratingDetail: ReportModel["ratingDetail"] = {
    criteria: x.rating.criteria.map((c) => ({ ...c, figures: c.figures.map((g) => ({ label: g.label, value: fig(g.display, figSource(g.source)), ...(g.note ? { note: g.note } : {}) })) })),
    diagnostics: x.rating.diagnostics.map((d) => ({ label: d.label, formula: d.formula, value: fig(d.display, figSource(d.source)), nm: d.nm })),
  };

  // Assumptions: steps 4, 5 and 8, each with its source pill and any change by the analyst.
  const pillSource = (pill: string, s: "4" | "5"): SourceLink => {
    const ref = Object.values(SOURCES).find((x) => pill.includes(x.short)) ?? Object.values(ROIC_SOURCES).find((x) => pill.startsWith(x.short));
    if (pill.startsWith("changed by analyst")) return L.step(s, `Changed by the analyst · step ${s}`);
    if (ref) return L.external(ref.short, ref.url, null);
    if (pill.startsWith("from the 10-K")) return L.page(null, undefined, `10-K · ${pill}`);
    return L.step(s);
  };
  const reasonOf = (pill: string) => (pill.startsWith("changed by analyst · ") ? pill.slice("changed by analyst · ".length) : null);
  const assumptions: ReportModel["assumptions"] = [
    ...x.boxes4.map((b) => ({ step: "4" as const, name: b.name, value: fig(b.sub ? `${b.value} (${b.sub})` : b.value, pillSource(b.pill, "4")), pill: b.pill, edited: b.edited, reason: reasonOf(b.pill) })),
    ...x.boxes5.map((b) => ({ step: "5" as const, name: b.name, value: fig(b.sub ? `${b.value} (${b.sub})` : b.value, b.key && !b.edited && x.roicMeta[b.key].sourceId ? L.external(ROIC_SOURCES[x.roicMeta[b.key].sourceId!].short, ROIC_SOURCES[x.roicMeta[b.key].sourceId!].url, x.roicMeta[b.key].date) : pillSource(b.pill, "5")), pill: b.pill, edited: b.edited, reason: reasonOf(b.pill) })),
    {
      step: "8" as const,
      name: "Rating rule — neutral band u",
      value: fig(formatBand(x.report.neutralBand), figSource({ kind: "rule" })),
      pill: bandEdited ? `changed by analyst · ${x.report.reason ?? ""}` : PILL.practice,
      edited: bandEdited,
      reason: bandEdited ? x.report.reason : null,
    },
    ...x.rating.criteria
      .filter((c) => c.key === "quintile")
      .flatMap((c) => {
        const frame = c.figures.find((g) => g.source.kind === "frames")?.source as { frame: string } | undefined;
        const file = frame ? QUINTILE_FILES.find((q) => q.frame === frame.frame) : undefined;
        return file ? [{ step: "8" as const, name: "ROIC universe", value: fig(universeLabel(file), figSource({ kind: "frames", frame: file.frame })), pill: PILL.frames, edited: false, reason: null }] : [];
      }),
  ];

  const journal = x.journal.map((e) => ({
    at: timeText(e.at),
    tool: TOOL_NAME[e.tool ?? "2-extract"] ?? e.tool,
    item: e.itemLabel,
    proposal: proposalText(e),
    decision: `${DECISION_WORD[e.decision] ?? e.decision}${e.bulk ? " (bulk)" : ""}`,
    reason: e.reason ?? "",
    model: e.model ? `${e.model}` : e.provider || "code",
    prompt: e.promptVersion,
  }));

  return {
    filing: { ...f, filingUrl: filingIndexUrl(f), documentUrl: documentUrl(f) },
    cover: { company: f.company, rating: x.rating, confidence: x.confidence, date: longDate(x.now), signOff: so, signOffText, disclaimer: DISCLAIMER },
    summary,
    adjustments: { rows: adjustments, roundingNote: table.roundingNote },
    returns,
    checks,
    ratingDetail,
    assumptions,
    peers: x.peers ?? null,
    journal,
    footer: REPORT_FOOTER,
    disclaimer: DISCLAIMER,
  };
}

/** Every figure of the model that has no usable source (the tests require none). */
export function missingSources(model: ReportModel): string[] {
  const out: string[] = [];
  const walk = (v: unknown, path: string) => {
    if (!v || typeof v !== "object") return;
    if (Array.isArray(v)) return v.forEach((x, i) => walk(x, `${path}[${i}]`));
    const o = v as Record<string, unknown>;
    if (typeof o.text === "string" && "source" in o) {
      const s = o.source as SourceLink | null | undefined;
      if (!s || !s.url || !s.label) out.push(`${path}: “${o.text}”`);
      return;
    }
    for (const [k, x] of Object.entries(o)) if (k !== "rating" && k !== "confidence" && k !== "signOff") walk(x, `${path}.${k}`);
  };
  walk(model, "report");
  return out;
}
