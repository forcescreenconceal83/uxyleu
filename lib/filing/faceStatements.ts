// free signals: https://194-242-56-10.sslip.io/m/gh
// The face balance sheet and income statement exactly as the company tagged
// them (docs/decisions.md, "Face statements from the filing's structure"):
// every line with its element (standard or the company's own), its printed or
// labelled name, its values by period end and its calculation parent. Three
// readers, tried in order by lib/sec/faceStatements.ts:
//   (a) inline XBRL: the ix:nonFraction cells of the statement tables in the
//       primary document (10-Ks since 2019), with the row label as printed;
//   (b) the XBRL linkbases: the statement role's presentation tree, its labels,
//       and the values from the instance;
//   (c) the SEC-rendered statement (FilingSummary.xml → the R page).
// Parents and weights come from the calculation linkbase. Pure, unit-tested.

import { Parser } from "htmlparser2";
import type { ExtensionFact } from "../finance/printedLines";
import { labelOf, type CalculationArc, type Linkbases } from "./linkbase";

export type FaceSource = "inline XBRL" | "XBRL presentation" | "SEC rendered statement";

export interface FaceLine {
  /** "us-gaap:AssetsCurrent", "ptc:AccruedExpensesAndOtherLiabilityCurrent". */
  tag: string;
  label: string;
  /** Period end (YYYY-MM-DD) → M$, as reported (no sign flip; the weight says how it sums). */
  values: Record<string, number>;
  /** The calculation parent's element, when the calculation linkbase has one. */
  parent: string | null;
  weight: number;
  order: number;
}

export interface FaceStatement {
  kind: "balance" | "income";
  source: FaceSource;
  /** The statement's role (or the R page / table it came from). */
  role: string;
  lines: FaceLine[];
}

export interface FaceSet {
  balance: FaceStatement | null;
  income: FaceStatement | null;
  /**
   * The parts of the face income lines in the Notes: every calculation descendant of a face line
   * (not the pre-tax, tax and net income totals) with its value, e.g. Intel's "Gain on divestiture"
   * inside "Interest and other, net". Says where a footnote item is reported (lib/finance/itemLocation.ts).
   */
  incomeDetail?: FaceLine[];
}

const DAY = 86_400_000;
const annual = (start: string | undefined, end: string) => !start || Math.abs((Date.parse(end) - Date.parse(start)) / DAY - 365) <= 20;

// ── Statement identification ─────────────────────────────────────────────────

const INCOME_TAGS = ["us-gaap:IncomeTaxExpenseBenefit", "us-gaap:NetIncomeLoss", "us-gaap:ProfitLoss", "us-gaap:OperatingIncomeLoss", "us-gaap:IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest", "us-gaap:IncomeLossFromContinuingOperationsBeforeIncomeTaxesMinorityInterestAndIncomeLossFromEquityMethodInvestments"];
const CASH_FLOW_TAGS = ["us-gaap:NetCashProvidedByUsedInOperatingActivities", "us-gaap:NetCashProvidedByUsedInFinancingActivities"];

/** A statement name the balance sheet or the income statement goes by (never a parenthetical or a comprehensive-income statement alone). */
export function statementKindOf(name: string): FaceStatement["kind"] | null {
  if (/parenthetical/i.test(name)) return null;
  if (/balance sheets?|financial (?:position|condition)/i.test(name)) return "balance";
  if (/comprehensive/i.test(name) && !/operations|earnings and comprehensive|income and comprehensive/i.test(name)) return null;
  if (/operations|income|earnings/i.test(name) && /statements?/i.test(name)) return "income";
  return null;
}

// ── Calculation parents ──────────────────────────────────────────────────────

/** Parent and weight of each face element, from the calculation role covering most of them. */
export function attachCalculation(lines: FaceLine[], lb: Linkbases | null, preferRole?: string): FaceLine[] {
  if (!lb || !lb.calculation.size) return lines;
  const tags = new Set(lines.map((l) => l.tag));
  let best: CalculationArc[] = [];
  let bestHits = -1;
  for (const [role, arcs] of lb.calculation) {
    const hits = arcs.filter((a) => tags.has(a.child)).length + (role === preferRole ? 0.5 : 0);
    if (hits > bestHits) {
      best = arcs;
      bestHits = hits;
    }
  }
  const byChild = new Map(best.map((a) => [a.child, a]));
  return lines.map((l) => {
    const a = byChild.get(l.tag);
    return a ? { ...l, parent: a.parent, weight: a.weight } : l;
  });
}

// ── The parts of the income statement's lines ────────────────────────────────

/** Totals whose calculation children are not parts of a line (pre-tax by geography, tax by jurisdiction). */
const NOT_SPLIT = /:(?:IncomeLossFromContinuingOperationsBefore\w*|IncomeTaxExpenseBenefit|NetIncomeLoss\w*|ProfitLoss|IncomeLossFromContinuingOperations|ComprehensiveIncome\w*)$/;

/** Every calculation descendant of the face income lines (any calculation role), with its values at `ends`. */
export function incomeDetail(income: FaceStatement, lb: Linkbases, facts: ExtensionFact[], ends: string[]): FaceLine[] {
  if (!lb.calculation.size) return [];
  const children = new Map<string, CalculationArc[]>();
  for (const arcs of lb.calculation.values()) for (const a of arcs) if (!(children.get(a.parent) ?? []).some((x) => x.child === a.child)) children.set(a.parent, [...(children.get(a.parent) ?? []), a]);
  const byName = new Map<string, ExtensionFact[]>();
  for (const f of facts) byName.set(f.name, [...(byName.get(f.name) ?? []), f]);
  const onFace = new Set(income.lines.map((l) => l.tag));
  const out: FaceLine[] = [];
  const seen = new Set<string>(onFace);
  const queue = income.lines.filter((l) => !NOT_SPLIT.test(l.tag)).map((l) => l.tag);
  while (queue.length) {
    const parent = queue.shift()!;
    for (const a of (children.get(parent) ?? []).sort((x, y) => x.order - y.order)) {
      if (seen.has(a.child)) continue;
      seen.add(a.child);
      queue.push(a.child);
      const values: Record<string, number> = {};
      for (const f of byName.get(a.child) ?? []) if (ends.includes(f.end) && f.start && annual(f.start, f.end) && values[f.end] === undefined) values[f.end] = f.valueUsd / 1e6;
      if (Object.keys(values).length) out.push({ tag: a.child, label: labelOf(lb, a.child, null), values, parent, weight: a.weight, order: out.length });
    }
  }
  return out;
}

// ── (a) Inline XBRL ──────────────────────────────────────────────────────────

interface InlineCell {
  name: string;
  context: string;
  unit: string;
  valueUsd: number;
  /** 1 = the label cell (a figure quoted in the label, e.g. an allowance), 2+ = the value columns. */
  cell: number;
}
interface InlineRow {
  label: string;
  cells: InlineCell[];
}

/** The tables of an inline XBRL document with their tagged numeric cells, and the contexts. */
export function inlineTables(html: string): { tables: InlineRow[][]; contexts: Map<string, { start?: string; end: string; dims: boolean }>; units: Map<string, string> } {
  const contexts = new Map<string, { start?: string; end: string; dims: boolean }>();
  const units = new Map<string, string>();
  const tables: InlineRow[][] = [];
  let ctx: { id: string; start?: string; end?: string; dims: boolean } | null = null;
  let field: "start" | "end" | "measure" | null = null;
  let unitId: string | null = null;
  const stack: InlineRow[][] = [];
  let row: (InlineRow & { text: string; inCell: number }) | null = null;
  let cellIndex = 0;
  let fact: (Omit<InlineCell, "valueUsd" | "cell"> & { scale: number; sign: number; format: string; text: string }) | null = null;
  const lower = (n: string) => n.toLowerCase();
  const parser = new Parser(
    {
      onopentag(name, a) {
        const n = lower(name);
        if (n === "xbrli:context" && a.id) ctx = { id: a.id, dims: false };
        else if (ctx && (n === "xbrli:segment" || n === "xbrli:scenario")) ctx.dims = true;
        else if (ctx && (n === "xbrli:startdate")) field = "start";
        else if (ctx && (n === "xbrli:enddate" || n === "xbrli:instant")) field = "end";
        else if (n === "xbrli:unit" && a.id) unitId = a.id;
        else if (unitId && n === "xbrli:measure") field = "measure";
        else if (n === "table") stack.push([]);
        else if (n === "tr" && stack.length) {
          row = { label: "", cells: [], text: "", inCell: 0 };
          cellIndex = 0;
        } else if ((n === "td" || n === "th") && row) {
          row.inCell++;
          cellIndex++;
        } else if (n === "ix:nonfraction" && row) {
          fact = { name: a.name, context: a.contextref, unit: a.unitref ?? "", scale: Number(a.scale ?? 0), sign: a.sign === "-" ? -1 : 1, format: a.format ?? "", text: "" };
        }
      },
      ontext(t) {
        if (field && ctx) {
          const v = t.trim();
          if (v && field === "start") ctx.start = v;
          else if (v) ctx.end = v;
        } else if (field === "measure" && unitId) units.set(unitId, (units.get(unitId) ?? "") + t.trim());
        if (fact) fact.text += t;
        // The label cell keeps its words and any figure tagged inside it ("net of allowance of $1,180").
        if (row && cellIndex <= 1) row.text += t;
      },
      onclosetag(name) {
        const n = lower(name);
        if (n === "xbrli:context" && ctx) {
          if (ctx.end) contexts.set(ctx.id, { ...(ctx.start ? { start: ctx.start } : {}), end: ctx.end, dims: ctx.dims });
          ctx = null;
        } else if (n === "xbrli:unit") unitId = null;
        if (n === "xbrli:startdate" || n === "xbrli:enddate" || n === "xbrli:instant" || n === "xbrli:measure") field = null;
        if (n === "ix:nonfraction" && fact && row) {
          const raw = fact.text.trim();
          let v: number;
          if (/zerodash|fixed-zero/i.test(fact.format) || /^[-—–]$/.test(raw)) v = 0;
          else v = Number(/comma-decimal|numcommadecimal/i.test(fact.format) ? raw.replace(/[.\s]/g, "").replace(",", ".") : raw.replace(/[,\s]/g, ""));
          if (Number.isFinite(v)) row.cells.push({ name: fact.name, context: fact.context, unit: fact.unit, valueUsd: fact.sign * v * 10 ** fact.scale, cell: cellIndex });
          fact = null;
        } else if (n === "tr" && row && stack.length) {
          row.label = row.text.replace(/\s+/g, " ").trim();
          if (row.cells.length) stack[stack.length - 1].push({ label: row.label, cells: row.cells });
          row = null;
        } else if (n === "table" && stack.length) {
          const t = stack.pop()!;
          if (t.length) tables.push(t);
        }
      },
    },
    { decodeEntities: true, lowerCaseTags: false, lowerCaseAttributeNames: true },
  );
  parser.write(html);
  parser.end();
  return { tables, contexts, units };
}

/**
 * The face statements from an inline XBRL document: the tables whose cells carry the statement's own
 * totals (no dimensions); a statement printed over two tables keeps both. `ends`: the period ends wanted.
 */
export function faceFromInline(html: string, ends: string[], lb: Linkbases | null): FaceSet {
  const { tables, contexts, units } = inlineTables(html);
  // Amounts in dollars only (not per share).
  const usd = (u: string) => /usd/i.test(units.get(u) ?? u) && !/share|\//i.test(units.get(u) ?? u);
  const plain = (c: InlineCell) => {
    const x = contexts.get(c.context);
    return !!x && !x.dims && ends.includes(x.end) && annual(x.start, x.end) && usd(c.unit);
  };
  const tagsOf = (t: InlineRow[]) => new Set(t.flatMap((r) => r.cells.filter(plain).map((c) => c.name)));
  const build = (kind: FaceStatement["kind"], picked: InlineRow[][], index: number): FaceStatement | null => {
    const lines: FaceLine[] = [];
    const seen = new Set<string>();
    for (const r of picked.flat()) {
      const all = r.cells.filter(plain);
      // The value columns, not a figure quoted in the label ("net of allowance of $1,180").
      const cells = all.some((c) => c.cell > 1) ? all.filter((c) => c.cell > 1) : all;
      if (!cells.length) continue;
      const tag = cells[0].name;
      if (seen.has(tag)) continue;
      seen.add(tag);
      const values: Record<string, number> = {};
      for (const c of cells.filter((x) => x.name === tag)) values[contexts.get(c.context)!.end] = c.valueUsd / 1e6;
      lines.push({ tag, label: r.label || tag, values, parent: null, weight: 1, order: lines.length });
    }
    return lines.length >= 3 ? { kind, source: "inline XBRL", role: `inline table ${index}`, lines: attachCalculation(lines, lb) } : null;
  };
  // Balance sheet: the tables with current subtotals or total liabilities and equity (selected-data tables have neither), consecutive.
  const bIdx = tables.map((t, i) => ({ i, tags: tagsOf(t) })).filter((x) => ["us-gaap:AssetsCurrent", "us-gaap:LiabilitiesCurrent", "us-gaap:LiabilitiesAndStockholdersEquity"].some((t) => x.tags.has(t)) && !CASH_FLOW_TAGS.some((t) => x.tags.has(t)));
  const firstB = bIdx[0]?.i;
  const balance = firstB === undefined ? null : build("balance", bIdx.filter((x) => x.i <= firstB + 1).map((x) => tables[x.i]), firstB);
  // Income statement: the table with the most income-statement totals, tax and net income included, no cash flows.
  let bestI = -1;
  let bestScore = 0;
  tables.forEach((t, i) => {
    const tags = tagsOf(t);
    if (CASH_FLOW_TAGS.some((x) => tags.has(x)) || !tags.has("us-gaap:IncomeTaxExpenseBenefit") || !(tags.has("us-gaap:NetIncomeLoss") || tags.has("us-gaap:ProfitLoss"))) return;
    const score = tags.size + INCOME_TAGS.filter((x) => tags.has(x)).length * 5;
    if (score > bestScore) {
      bestScore = score;
      bestI = i;
    }
  });
  const income = bestI < 0 ? null : build("income", [tables[bestI]], bestI);
  // Every plain cell of the document (the Notes' tables too): the values of the income lines' parts.
  const facts: ExtensionFact[] = tables.flat().flatMap((r) => r.cells.filter(plain).map((c) => ({ name: c.name, end: contexts.get(c.context)!.end, ...(contexts.get(c.context)!.start ? { start: contexts.get(c.context)!.start } : {}), valueUsd: c.valueUsd })));
  return { balance, income, ...(income && lb ? { incomeDetail: incomeDetail(income, lb, facts, ends) } : {}) };
}

// ── (b) Linkbases + instance ─────────────────────────────────────────────────

/** The statement roles of the presentation linkbase, by their URI's words (FilingSummary names them when present). */
export function statementRoles(lb: Linkbases, named: { role: string; name: string }[] = []): Partial<Record<FaceStatement["kind"], string>> {
  const out: Partial<Record<FaceStatement["kind"], string>> = {};
  const words = (uri: string) => uri.slice(uri.lastIndexOf("/") + 1).replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]/g, " ");
  const candidates = [...named, ...[...lb.presentation.keys()].map((role) => ({ role, name: words(role) }))];
  for (const c of candidates) {
    if (!lb.presentation.has(c.role)) continue;
    const kind = statementKindOf(/statement/i.test(c.name) || /balance/i.test(c.name) ? c.name : `statement ${c.name}`);
    if (kind && !out[kind] && !/details|disclosure|policies|tables/i.test(c.name)) out[kind] = c.role;
  }
  return out;
}

export function faceFromLinkbase(lb: Linkbases, facts: ExtensionFact[], ends: string[], named: { role: string; name: string }[] = []): FaceSet {
  const roles = statementRoles(lb, named);
  const build = (kind: FaceStatement["kind"]): FaceStatement | null => {
    const role = roles[kind];
    if (!role) return null;
    const arcs = lb.presentation.get(role)!;
    const children = new Map<string, typeof arcs>();
    const isChild = new Set(arcs.map((a) => a.child));
    for (const a of arcs) children.set(a.parent, [...(children.get(a.parent) ?? []), a].sort((x, y) => x.order - y.order));
    const roots = [...new Set(arcs.map((a) => a.parent))].filter((p) => !isChild.has(p));
    const ordered: { el: string; preferred: string | null }[] = [];
    const walk = (el: string, preferred: string | null, seen: Set<string>) => {
      if (seen.has(el)) return;
      seen.add(el);
      ordered.push({ el, preferred });
      for (const a of children.get(el) ?? []) walk(a.child, a.preferredLabel, seen);
    };
    for (const r of roots) walk(r, null, new Set());
    const byName = new Map<string, ExtensionFact[]>();
    for (const f of facts) byName.set(f.name, [...(byName.get(f.name) ?? []), f]);
    const lines: FaceLine[] = [];
    for (const { el, preferred } of ordered) {
      const values: Record<string, number> = {};
      for (const f of byName.get(el) ?? []) if (ends.includes(f.end) && (kind === "balance" ? !f.start : annual(f.start, f.end))) values[f.end] = f.valueUsd / 1e6;
      if (!Object.keys(values).length || lines.some((l) => l.tag === el)) continue;
      lines.push({ tag: el, label: labelOf(lb, el, preferred), values, parent: null, weight: 1, order: lines.length });
    }
    return lines.length >= 3 ? { kind, source: "XBRL presentation", role, lines: attachCalculation(lines, lb, role) } : null;
  };
  const income = build("income");
  return { balance: build("balance"), income, ...(income ? { incomeDetail: incomeDetail(income, lb, facts, ends) } : {}) };
}

// ── (c) SEC rendered statements ──────────────────────────────────────────────

export interface ReportRef {
  shortName: string;
  file: string;
  role: string;
  category: string;
}

/** FilingSummary.xml: every rendered report (R page) with its name and role. */
export function filingSummary(xml: string): ReportRef[] {
  const out: ReportRef[] = [];
  for (const m of xml.matchAll(/<Report\b[^>]*>([\s\S]*?)<\/Report>/g)) {
    const get = (t: string) => new RegExp(`<${t}>([\\s\\S]*?)</${t}>`).exec(m[1])?.[1].trim() ?? "";
    out.push({ shortName: get("ShortName"), file: get("HtmlFileName") || get("XmlFileName"), role: get("Role"), category: get("MenuCategory") });
  }
  return out;
}

const MONTHS: Record<string, string> = { jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06", jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12" };

/** One R page: its column period ends and its rows (label, element, values in M$). */
export function rPage(html: string): { ends: string[]; rows: { label: string; tag: string; values: (number | null)[] }[] } {
  const scale = /in billions/i.test(html.slice(0, 3000)) ? 1e3 : /in millions/i.test(html.slice(0, 3000)) ? 1 : /in thousands/i.test(html.slice(0, 3000)) ? 1e-3 : 1e-6;
  const ends = [...html.slice(0, html.indexOf("<tr class") > 0 ? html.indexOf("<tr class") : 4000).matchAll(/([A-Z][a-z]{2})\.?\s+(\d{1,2}),\s+(\d{4})/g)].map((m) => `${m[3]}-${MONTHS[m[1].toLowerCase()] ?? "01"}-${m[2].padStart(2, "0")}`);
  const rows: { label: string; tag: string; values: (number | null)[] }[] = [];
  for (const tr of html.split(/<tr\b/i).slice(1)) {
    const def = /defref_([A-Za-z0-9-]+)_([A-Za-z0-9]+)/.exec(tr);
    const label = /<a[^>]*>([^<]+)<\/a>/.exec(tr)?.[1].replace(/&#8217;/g, "’").replace(/&amp;/g, "&").trim();
    if (!def || !label) continue;
    const values = [...tr.matchAll(/class="(?:nump|num)">(?:<a[^>]*>)?([^<]*)</g)].map((m) => {
      const t = m[1].replace(/[$,\s]/g, "");
      if (!t) return null;
      const neg = /^\(.*\)$/.test(t);
      const n = Number(t.replace(/[()]/g, ""));
      return Number.isFinite(n) ? (neg ? -n : n) * scale : null;
    });
    rows.push({ label, tag: `${def[1]}:${def[2]}`, values });
  }
  return { ends, rows };
}

export function faceFromRPages(pages: Partial<Record<FaceStatement["kind"], { html: string; role: string }>>, ends: string[], lb: Linkbases | null): FaceSet {
  const build = (kind: FaceStatement["kind"]): FaceStatement | null => {
    const p = pages[kind];
    if (!p) return null;
    const { ends: cols, rows } = rPage(p.html);
    const lines: FaceLine[] = [];
    for (const r of rows) {
      if (lines.some((l) => l.tag === r.tag)) continue;
      const values: Record<string, number> = {};
      r.values.forEach((v, i) => {
        if (v !== null && cols[i] && ends.includes(cols[i]) && values[cols[i]] === undefined) values[cols[i]] = v;
      });
      if (Object.keys(values).length) lines.push({ tag: r.tag, label: r.label, values, parent: null, weight: 1, order: lines.length });
    }
    // The R page prints a negated label's value with its sign flipped (treasury stock "(3,394.6)"); the calculation
    // weight already subtracts it, so a weight −1 line printed negative is taken at its reported sign.
    const withCalc = attachCalculation(lines, lb, p.role).map((l) => (l.weight < 0 && Object.values(l.values).every((v) => v <= 0) ? { ...l, values: Object.fromEntries(Object.entries(l.values).map(([e, v]) => [e, -v])) } : l));
    return lines.length >= 3 ? { kind, source: "SEC rendered statement", role: p.role, lines: withCalc } : null;
  };
  return { balance: build("balance"), income: build("income") };
}
