// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
// Statement mapping from XBRL companyfacts (CLAUDE.md §5, docs/decisions.md):
// every line keeps its tag, period, unit and accession, and its conversion to
// M$ is shown. A line code cannot settle (a missing tag, two tags that could
// fit, a remainder no tag explains, a nested line with two possible homes) is
// "Needs mapping" with its candidates; the analyst's choice comes from the
// journal (lib/reformulate/decisions.ts). Nothing is guessed silently. Pure.

import { findFact, type FactSet, type FoundFact, type Period } from "./facts";
import { fitSection, pickFit, type FitOption, type FitResult } from "./fit";
import { balanceSections, columnFor, explainRemainder, refOf, rowsBetween, sameValue, type PrintedInput, type PrintedRef } from "./printedLines";
import type { PrintedRow, PrintedStatement } from "../filing/statementRows";
import type { FaceSource } from "../filing/faceStatements";
import { faceNonop, faceSections, type FaceSectionLine } from "./structureMapping";
import {
  AFTER_TAX_LINES,
  IS_LINES,
  LEASE_SCHEDULE_TAGS,
  LEASE_TOTAL_TAG,
  NONOP_LINES,
  SECTIONS,
  NCI_INCOME_TAG,
  STATUTORY_RATE_TAG,
  SUBTOTAL_TAGS,
  BUYBACK_TAGS,
  type IsLineKey,
  type SectionKey,
  type Side,
} from "./tags";

export interface LineSource {
  tag: string;
  start?: string;
  end: string;
  unit: string;
  accession: string;
  valueUsd: number;
  /** "4,681,507,000 USD → 4,681.507 M$". */
  conversion: string;
  /** Taken from the prior year's own 10-K (the run's filing does not repeat it). */
  fromPriorFiling: boolean;
}

export type LineStatus = "mapped" | "needs_mapping" | "derived" | "carved";

export interface Candidate {
  tag: string;
  valueM: number;
}

export interface MappedLine {
  key: string;
  label: string;
  side?: Side;
  valueM: number;
  /** null for derived lines (computed from other lines) and unmapped ones. */
  source: LineSource | null;
  status: LineStatus;
  candidates?: Candidate[];
  /** For a carved-out line: the line it was taken out of. */
  carvedFrom?: string;
  /** For a container: the nested lines taken out of it. */
  carvedOut?: { key: string; valueM: number }[];
  note?: string;
  /** The row of the printed statement this line is (a printed line with no standard tag has no XBRL source). */
  printed?: PrintedRef;
  /** The face line of the filing's own XBRL structure: its element, its calculation parent and where it was read. */
  face?: { tag: string; parentLabel: string | null; source: FaceSource };
}

/** The analyst's mapping choices (folded from the journal). */
export type MappingChoice =
  | { kind: "fit"; period: Period; section: SectionKey | "nonop"; tags: string[] }
  | { kind: "residual"; period: Period; section: SectionKey; side: Side }
  /** `by: "rule"`: placed where the filing's XBRL says (step 6 basic mode), not by the analyst; carved out of a financial line too. */
  | { kind: "container"; period: Period; section: SectionKey; line: string; container: string | null; by?: "rule" }
  | { kind: "tag"; period: Period; line: IsLineKey; tag: string }
  | { kind: "side"; period: Period; section: SectionKey; line: string; side: Side }
  /** Where a footnote item is reported, when the filing does not say (lib/finance/itemLocation.ts). */
  | { kind: "location"; period: Period; itemId: string; where: "inside" | "below" };

export const choiceKey = (c: MappingChoice) =>
  c.kind === "fit"
    ? `fit:${c.period}:${c.section}`
    : c.kind === "residual"
      ? `residual:${c.period}:${c.section}`
      : c.kind === "container"
        ? `container:${c.period}:${c.section}:${c.line}`
        : c.kind === "side"
          ? `side:${c.period}:${c.section}:${c.line}`
          : c.kind === "location"
            ? `location:${c.period}:${c.itemId}`
            : `tag:${c.period}:${c.line}`;

export interface Issue {
  /** The choice key that settles it. */
  key: string;
  period: Period;
  text: string;
  /** Settled by an analyst choice (still listed, as decided). */
  settled: boolean;
}

export interface SectionMap {
  key: SectionKey;
  label: string;
  totalM: number | null;
  totalNote: string;
  fit: FitResult | null;
  lines: MappedLine[];
  /** Subtotal less the mapped lines: unclassified unless the analyst classified it. */
  residual: MappedLine | null;
}

export interface Statements {
  period: Period;
  end: string;
  revenue: MappedLine;
  operatingIncome: MappedLine;
  nonop: MappedLine[];
  nonopFit: FitResult | null;
  pretax: MappedLine;
  tax: MappedLine;
  netIncome: MappedLine;
  afterTax: MappedLine[];
  /** NI − (pre-tax − tax ± after-tax items): should be 0. */
  netIncomeGapM: number;
  statutoryRate: { value: number; source: LineSource | null; note: string };
  sections: SectionMap[];
  /** Where the face lines came from: the filing's structure, or the company-facts fit (and the printed tables). */
  structure: { balance: FaceSource | "company facts"; income: FaceSource | "company facts" };
  equity: MappedLine;
  /** Redeemable shares classified outside equity (temporary equity): a financing claim. Null when not reported. */
  temporaryEquity: MappedLine | null;
  /** Why equity may be negative, from the facts (scene.ts words it). */
  equityReason: "buybacks" | "temporaryEquity" | "liabilities";
  leaseSchedule: { payments: MappedLine[]; total: MappedLine | null } | null;
  issues: Issue[];
}

const fmt = (n: number, d: number) => n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });

/** "4,681,507,000 USD → 4,681.5 M$": the filed figure in full, the desk's figure at one decimal. */
export function conversionText(valueUsd: number, unit = "USD"): string {
  if (unit !== "USD") return `${valueUsd} (${unit})`;
  return `${fmt(valueUsd, 0)} USD → ${fmt(valueUsd / 1e6, 1)} M$`;
}

const source = (f: FoundFact, set: FactSet): LineSource => ({
  tag: f.fact.tag,
  ...(f.fact.start ? { start: f.fact.start } : {}),
  end: f.fact.end,
  unit: f.fact.unit,
  accession: f.fact.accn,
  valueUsd: f.fact.val,
  conversion: conversionText(f.fact.val, f.fact.unit),
  fromPriorFiling: f.fact.accn !== set.accession,
});

/** The first present tag of a list. */
function first(set: FactSet, tags: readonly string[], period: Period, kind: "duration" | "instant"): FoundFact | null {
  for (const t of tags) {
    const f = findFact(set, t, period, kind);
    if (f) return f;
  }
  return null;
}

const line = (key: string, label: string, f: FoundFact | null, set: FactSet, extra: Partial<MappedLine> = {}): MappedLine => ({
  key,
  label,
  valueM: f?.valueM ?? 0,
  source: f ? source(f, set) : null,
  status: f ? "mapped" : "needs_mapping",
  ...extra,
});

/** A single-valued line: one distinct value among its tags, else the analyst's tag, else Needs mapping. */
function singleLine(set: FactSet, k: IsLineKey, period: Period, choices: Map<string, MappingChoice>, issues: Issue[]): MappedLine {
  const def = IS_LINES[k];
  const found = def.tags.map((t) => findFact(set, t, period, "duration")).filter((f): f is FoundFact => !!f);
  const distinct = found.filter((f, i) => found.findIndex((g) => Math.abs(g.valueM - f.valueM) < 1e-9) === i);
  const key = `tag:${period}:${k}`;
  const chosen = choices.get(key);
  const candidates = distinct.map((f) => ({ tag: f.fact.tag, valueM: f.valueM }));
  if (chosen?.kind === "tag") {
    const f = found.find((x) => x.fact.tag === chosen.tag);
    if (f) {
      issues.push({ key, period, text: `${def.label}: tag chosen by the analyst`, settled: true });
      return line(k, def.label, f, set, { candidates });
    }
  }
  if (distinct.length === 1) return line(k, def.label, distinct[0], set);
  if (distinct.length === 0) {
    issues.push({ key, period, text: k === "revenue" ? "No revenue reported" : `${def.label}: no tag found (${def.tags.join(", ")})`, settled: false });
    return line(k, def.label, null, set, { candidates: [] });
  }
  issues.push({ key, period, text: `${def.label}: ${distinct.length} tags with different values`, settled: false });
  return line(k, def.label, distinct[0], set, { status: "needs_mapping", candidates });
}

/** A section's subtotal: reported, or derived from totals (noted). */
function sectionTotal(set: FactSet, key: SectionKey, period: Period, equityM: number | null): { totalM: number | null; note: string } {
  const get = (tags: string[]) => first(set, tags, period, "instant");
  const t = SUBTOTAL_TAGS;
  if (key === "ca") {
    const f = get(t.assetsCurrent);
    return { totalM: f?.valueM ?? null, note: f ? f.fact.tag : "AssetsCurrent missing" };
  }
  if (key === "cl") {
    const f = get(t.liabilitiesCurrent);
    return { totalM: f?.valueM ?? null, note: f ? f.fact.tag : "LiabilitiesCurrent missing" };
  }
  if (key === "nca") {
    const nc = get(t.assetsNoncurrent);
    if (nc) return { totalM: nc.valueM, note: nc.fact.tag };
    const a = get(t.assets);
    const ca = get(t.assetsCurrent);
    return a && ca ? { totalM: a.valueM - ca.valueM, note: "Assets − AssetsCurrent" } : { totalM: null, note: "Assets missing" };
  }
  const ncl = get(t.liabilitiesNoncurrent);
  if (ncl) return { totalM: ncl.valueM, note: ncl.fact.tag };
  const l = get(t.liabilities);
  const cl = get(t.liabilitiesCurrent);
  if (l && cl) return { totalM: l.valueM - cl.valueM, note: "Liabilities − LiabilitiesCurrent" };
  const le = get(t.liabilitiesAndEquity);
  if (le && cl && equityM !== null) return { totalM: le.valueM - equityM - cl.valueM, note: "LiabilitiesAndStockholdersEquity − equity − LiabilitiesCurrent" };
  return { totalM: null, note: "Liabilities missing" };
}

/** Where equity-method income is reported decides the side of equity-method investments (docs/decisions.md). */
export interface EquityMethodRule {
  side: Side | null;
  note: string;
}

/** The printed rows of one section, in the year column of the period. */
interface PrintedSection {
  stmt: PrintedStatement;
  col: number;
  rows: PrintedRow[];
  extensions: PrintedInput["extensions"];
  end: string;
}

/** Amounts in messages: one decimal (the desk never shows more). */
const m1 = (n: number) => `${n < 0 ? "−" : ""}${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`;

/** A printed row with no standard tag, as a line of its own; its side comes from the analyst (or a proposal). */
function printedLine(ps: PrintedSection, row: PrintedRow, key: SectionKey, period: Period, choices: Map<string, MappingChoice>, issues: Issue[]): MappedLine {
  const lineKey = `printed${row.rowIndex}`;
  const sKey = `side:${period}:${key}:${lineKey}`;
  const pick = choices.get(sKey);
  const side = pick?.kind === "side" ? pick.side : undefined;
  const valueM = row.valuesM[ps.col]!;
  issues.push({ key: sKey, period, text: side ? `${row.label}: classified` : `${row.label} (${m1(valueM)} M$, printed in the balance sheet, no standard XBRL tag): operating or financing?`, settled: !!side });
  return {
    key: lineKey,
    label: row.label,
    valueM,
    source: null,
    status: side ? "derived" : "needs_mapping",
    ...(side ? { side } : {}),
    printed: refOf(ps.stmt, row, ps.col, ps.extensions, ps.end),
    note: `Printed in the balance sheet${row.page ? ` (p.${row.page})` : ""}; no standard XBRL tag`,
  };
}

/**
 * One section. The fit uses every candidate tag; when it leaves a remainder that the printed rows do
 * not explain (a Note-level tag the fit took for a face line), it is fitted again on the tags whose
 * value is printed on the face of the balance sheet, and that reading is kept if nothing is left
 * unexplained. `used`: tags an earlier section already placed (a fact sits on one line only).
 */
function mapSection(set: FactSet, key: SectionKey, period: Period, equityM: number | null, choices: Map<string, MappingChoice>, issues: Issue[], used: Set<string>, equityRule: EquityMethodRule, ps?: PrintedSection, face?: { lines: FaceSectionLine[]; source: FaceSource }): SectionMap {
  const attempt = (faceOnly: boolean, fromFace?: typeof face) => {
    const out = { issues: [] as Issue[], used: new Set(used) };
    return { ...out, map: mapSectionOnce(set, key, period, equityM, choices, out.issues, out.used, equityRule, ps, faceOnly, fromFace) };
  };
  // The filing's own structure first: its face lines are the section.
  let best = face?.lines.length ? attempt(false, face) : attempt(false);
  if (!face?.lines.length && ps && ps.rows.length >= 3 && best.map.residual && best.map.totalM !== null) {
    const face = attempt(true);
    if (!face.map.residual) best = face;
  }
  issues.push(...best.issues);
  for (const t of best.used) used.add(t);
  return best.map;
}

function mapSectionOnce(set: FactSet, key: SectionKey, period: Period, equityM: number | null, choices: Map<string, MappingChoice>, issues: Issue[], used: Set<string>, equityRule: EquityMethodRule, ps: PrintedSection | undefined, faceOnly: boolean, face?: { lines: FaceSectionLine[]; source: FaceSource }): SectionMap {
  const def = SECTIONS.find((s) => s.key === key)!;
  const { totalM, note } = sectionTotal(set, key, period, equityM);
  const defs = new Map(def.lines.map((l) => [l.key, l]));
  const options: FitOption[] = [];
  const found = new Map<string, FoundFact>();
  for (const l of def.lines) {
    for (const t of l.tags) {
      const f = used.has(t) ? null : findFact(set, t, period, "instant");
      if (!f) continue;
      found.set(t, f);
      // Face only: a tag whose value is not a printed row of the section is not a face line (it may still be carved out).
      if (faceOnly && ps && !ps.rows.some((r) => !r.total && r.valuesM[ps.col] !== null && r.valuesM[ps.col] !== undefined && sameValue(r.valuesM[ps.col]!, f.valueM, ps.stmt.scale))) continue;
      options.push({ line: l.key, tag: t, valueM: f.valueM, anchor: l.anchor, shared: SHARED_TAGS.has(t) });
    }
  }
  if (totalM === null) {
    issues.push({ key: `fit:${period}:${key}`, period, text: `${def.label}: subtotal not reported (${note})`, settled: false });
    return { key, label: def.label, totalM: null, totalNote: note, fit: null, lines: [], residual: null };
  }

  // From the face: each line is a face line; a standard tag known here takes its line definition, any
  // other element (the company's own, or a standard one not listed) is a line of its own to classify.
  const extra: MappedLine[] = [];
  const faceTag = new Map<string, FaceSectionLine>();
  const usedDefs = new Set<string>();
  if (face) {
    const end = period === "current" ? set.periodEnd : set.priorEnd!;
    for (const f of face.lines) {
      const [prefix, local] = f.line.tag.split(":");
      const d = prefix === "us-gaap" ? def.lines.find((l) => (l.tags.includes(local) || l.faceTags?.includes(local)) && !usedDefs.has(l.key)) : undefined;
      if (d) {
        usedDefs.add(d.key);
        const fact = findFact(set, local, period, "instant");
        const ff: FoundFact = fact && Math.abs(fact.valueM - f.valueM) < 0.002 ? fact : { fact: { tag: local, unit: "USD", val: f.valueM * 1e6, end, accn: set.accession, form: "10-K", filed: "" }, valueM: f.valueM };
        found.set(local, ff);
        faceTag.set(local, f);
        continue;
      }
      const lineKey = `face_${local.replace(/[^\w]/g, "").slice(0, 34)}`;
      const sKey = `side:${period}:${key}:${lineKey}`;
      const pick = choices.get(sKey);
      const side = pick?.kind === "side" ? pick.side : undefined;
      issues.push({ key: sKey, period, text: side ? `${f.line.label}: classified` : `${f.line.label} (${m1(f.valueM)} M$, ${prefix === "us-gaap" ? `us-gaap:${local}` : `the company's own element ${f.line.tag}`}): operating or financing?`, settled: !!side });
      extra.push({
        key: lineKey,
        label: f.line.label,
        valueM: f.valueM,
        source: null,
        status: side ? "derived" : "needs_mapping",
        ...(side ? { side } : {}),
        face: { tag: f.line.tag, parentLabel: f.parentLabel, source: face.source },
        note: `${face.source}: ${f.line.tag}${f.parentLabel ? `, part of “${f.parentLabel}”` : ""}`,
      });
    }
  }
  const defOf = new Map<string, string>();
  for (const k of usedDefs) for (const t of [...defs.get(k)!.tags, ...(defs.get(k)!.faceTags ?? [])]) if (faceTag.has(t) && !defOf.has(t)) defOf.set(t, k);
  const faceOptions = face ? [...faceTag.entries()].map(([tag, f]) => ({ line: defOf.get(tag)!, tag, valueM: f.valueM, anchor: false, shared: false })) : [];
  const fit = face ? { status: "exact" as const, chosen: faceOptions, fits: [faceOptions], residualM: 0 } as unknown as FitResult : fitSection(totalM, options);
  const fitKey = `fit:${period}:${key}`;
  let chosen = fit.chosen;
  const picked = choices.get(fitKey);
  if (!face && fit.status === "ambiguous") {
    const p = picked?.kind === "fit" ? pickFit(fit, picked.tags) : null;
    if (p) chosen = p;
    issues.push({ key: fitKey, period, text: `${def.label}: ${fit.fits.length} combinations of tags add up to the subtotal`, settled: !!p });
  }

  const lines: MappedLine[] = chosen.map((o) => {
    const d = defs.get(o.line)!;
    const alternatives = d.tags.filter((t) => t !== o.tag && found.has(t)).map((t) => ({ tag: t, valueM: found.get(t)!.valueM }));
    if (d.sideRule === "equityMethod") {
      const sKey = `side:${period}:${key}:${d.key}`;
      const pick = choices.get(sKey);
      const side = pick?.kind === "side" ? pick.side : equityRule.side;
      if (!side) {
        issues.push({ key: sKey, period, text: `${d.label}: is their income inside operating income? Choose operating or financing`, settled: false });
        return line(d.key, d.label, found.get(o.tag)!, set, { status: "needs_mapping", note: equityRule.note });
      }
      if (pick) issues.push({ key: sKey, period, text: `${d.label}: side chosen by the analyst`, settled: true });
      return line(d.key, d.label, found.get(o.tag)!, set, { side, note: pick ? `${side} (analyst's choice)` : equityRule.note });
    }
    return line(d.key, d.label, found.get(o.tag)!, set, { side: d.side, ...(alternatives.length ? { candidates: alternatives } : {}) });
  });
  // Face lines carry their element, parent and reader; the lines to classify follow the known ones.
  if (face) {
    for (const l of lines) {
      const f = l.source ? faceTag.get(l.source.tag) : undefined;
      if (f) l.face = { tag: f.line.tag, parentLabel: f.parentLabel, source: face.source };
    }
    lines.push(...extra);
  }

  // The printed row of each mapped line (by value, before any carve-out changes it).
  const usedRows = new Set<PrintedRow>();
  if (ps) {
    for (const l of lines) {
      const row = ps.rows.find((r) => !usedRows.has(r) && !r.total && r.valuesM[ps.col] !== null && r.valuesM[ps.col] !== undefined && sameValue(r.valuesM[ps.col]!, l.valueM, ps.stmt.scale));
      if (row) {
        usedRows.add(row);
        l.printed = refOf(ps.stmt, row, ps.col, ps.extensions, ps.end);
      }
    }
  }

  // Nested financial lines: present, not on their own in the fit → carved out of an "other" line.
  for (const d of def.lines.filter((l) => l.nestable)) {
    if (lines.some((l) => l.key === d.key)) continue;
    const f = d.tags.map((t) => found.get(t)).find((x): x is FoundFact => !!x);
    if (!f || Math.abs(f.valueM) < 1e-9) continue;
    const containers = lines.filter((l) => defs.get(l.key)?.container || (!!l.face && !l.source && /\b(?:accrued|other)\b/i.test(l.label)));
    const cKey = `container:${period}:${key}:${d.key}`;
    const pick = choices.get(cKey);
    const target = pick?.kind === "container" ? (pick.container === null ? null : (lines.find((l) => l.key === pick.container) ?? null)) : containers.length === 1 ? containers[0] : undefined;
    if (target === undefined) {
      issues.push({ key: cKey, period, text: `${d.label} (${m1(f.valueM)} M$) is not a line of its own: which line holds it?`, settled: false });
      lines.push(line(d.key, d.label, f, set, { side: d.side, status: "needs_mapping", candidates: containers.map((c) => ({ tag: c.source?.tag ?? c.key, valueM: c.valueM })), note: "Not on the face of the balance sheet" }));
      continue;
    }
    const byRule = pick?.kind === "container" && pick.by === "rule";
    if (pick) issues.push({ key: cKey, period, text: `${d.label}: placement ${byRule ? "from the filing's XBRL" : "chosen by the analyst"}`, settled: true });
    if (target === null) continue; // already inside a financial line: nothing to carve
    // A rule placement inside a financial line (MU's finance leases in its debt) is carved too: net debt is
    // unchanged and an operating lease liability stays counted for the ASC 842 interest.
    const isOperating = target.side === "operating";
    if (!isOperating && !(byRule && target.side === "financial")) continue;
    target.valueM -= f.valueM;
    target.carvedOut = [...(target.carvedOut ?? []), { key: d.key, valueM: f.valueM }];
    lines.push(
      line(d.key, d.label, f, set, {
        side: d.side,
        status: "carved",
        carvedFrom: target.key,
        note: `Carved out of ${target.label}${byRule ? " — the filing's XBRL locates it there" : pick ? " (analyst's choice)" : " — assumption: the Note's amount is included in that line; confirm"}`,
      }),
    );
  }

  for (const l of lines) if (l.source) used.add(l.source.tag);
  const residualM = totalM - lines.reduce((s, l) => s + l.valueM, 0);
  let residual: MappedLine | null = null;
  // Printed rows no tag explains, adding up to the remainder: lines of their own, with their printed label.
  const explained = ps && Math.abs(residualM) > toleranceOf(totalM) ? explainRemainder(ps.rows.filter((r) => !usedRows.has(r)), ps.col, residualM, Math.max(toleranceOf(totalM), ps.stmt.scale === "thousands" ? 0.0006 : 0.06)) : null;
  if (explained) {
    for (const row of explained) lines.push(printedLine(ps!, row, key, period, choices, issues));
  } else if (Math.abs(residualM) > toleranceOf(totalM)) {
    const rKey = `residual:${period}:${key}`;
    const r = choices.get(rKey);
    const side = r?.kind === "residual" ? r.side : undefined;
    issues.push({ key: rKey, period, text: `${def.label}: ${m1(residualM)} M$ not explained by any tag`, settled: !!side });
    residual = { key: `${key}Residual`, label: `Unclassified ${def.label.toLowerCase()}`, valueM: residualM, source: null, status: side ? "derived" : "needs_mapping", ...(side ? { side } : {}), candidates: options.filter((o) => !chosen.includes(o)).map((o) => ({ tag: o.tag, valueM: o.valueM })), note: `${note} less the mapped lines` };
  }
  return { key, label: def.label, totalM, totalNote: note, fit, lines, residual };
}

/** Tags listed in more than one section (e.g. deferred commissions, current or not). */
const SHARED_TAGS = new Set(SECTIONS.flatMap((s) => [...new Set(s.lines.flatMap((l) => l.tags))]).filter((t, i, all) => all.indexOf(t) !== i));

/**
 * ProfitLoss (consolidated) when it differs from NetIncomeLoss by exactly the noncontrolling interest's
 * share: it ties to pre-tax − tax and to equity including NCI. Null otherwise (the usual rule applies).
 */
function consolidatedNetIncome(set: FactSet, period: Period): MappedLine | null {
  const pl = findFact(set, "ProfitLoss", period, "duration");
  const ni = findFact(set, "NetIncomeLoss", period, "duration");
  const nci = findFact(set, NCI_INCOME_TAG, period, "duration");
  if (!pl || !ni || !nci || Math.abs(pl.valueM - ni.valueM) < 1e-9) return null;
  if (Math.abs(pl.valueM - ni.valueM - nci.valueM) > toleranceOf(pl.valueM)) return null;
  return line("netIncome", IS_LINES.netIncome.label, pl, set, { note: `Consolidated: includes ${m1(nci.valueM)} M$ attributable to noncontrolling interest (NetIncomeLoss ${m1(ni.valueM)})` });
}

const toleranceOf = (totalM: number) => (Number.isInteger(totalM) ? 0.5 : 0.0015);

/** Federal statutory rate: the tax Note's tag, else 35% / 21% by fiscal-year start (TCJA). */
function statutory(set: FactSet, period: Period, end: string): Statements["statutoryRate"] {
  const f = findFact(set, STATUTORY_RATE_TAG, period, "duration", "pure");
  if (f) return { value: f.valueM, source: source(f, set), note: "Federal statutory rate from the income-taxes Note" };
  const start = new Date(Date.parse(end) - 364 * 86_400_000).toISOString().slice(0, 10);
  const value = start >= "2018-01-01" ? 0.21 : 0.35;
  return { value, source: null, note: `Assumption — editable: US federal statutory rate ${value * 100}% for a year starting ${start}` };
}

export function mapStatements(set: FactSet, period: Period, choices: MappingChoice[] = [], printed?: PrintedInput): Statements | null {
  const end = period === "current" ? set.periodEnd : set.priorEnd;
  if (!end) return null;
  const byKey = new Map(choices.filter((c) => c.period === period).map((c) => [choiceKey(c), c]));
  const issues: Issue[] = [];

  let revenue = singleLine(set, "revenue", period, byKey, issues);
  let operatingIncome = singleLine(set, "operatingIncome", period, byKey, issues);
  const pretax = singleLine(set, "pretax", period, byKey, issues);
  const tax = singleLine(set, "tax", period, byKey, issues);
  const netIncome = consolidatedNetIncome(set, period) ?? singleLine(set, "netIncome", period, byKey, issues);

  // The printed income statement, in the period's year column.
  const inc = printed?.income ?? null;
  const incCol = inc ? columnFor(inc, [operatingIncome, pretax, tax, netIncome].filter((l) => l.source).map((l) => l.valueM)) : null;
  // Two revenue tags with different values: the one printed as the revenue line settles it.
  const revKey = `tag:${period}:revenue`;
  if (revenue.status === "needs_mapping" && (revenue.candidates?.length ?? 0) > 1 && !byKey.has(revKey) && inc && incCol !== null) {
    const rows = inc.rows.filter((r) => /\b(?:revenues?|sales)\b/i.test(r.label) && r.valuesM[incCol] !== null && r.valuesM[incCol] !== undefined);
    const printedAs = (c: { valueM: number }, totalOnly: boolean) => rows.find((r) => (!totalOnly || r.total) && sameValue(r.valuesM[incCol]!, c.valueM, inc.scale));
    // Both printed ("Net sales", "Total revenues"): the total row is the company's revenue.
    let hits = revenue.candidates!.filter((c) => printedAs(c, false));
    if (hits.length > 1) hits = hits.filter((c) => printedAs(c, true));
    if (hits.length === 1) {
      const row = printedAs(hits[0], false)!;
      revenue = line("revenue", IS_LINES.revenue.label, findFact(set, hits[0].tag, period, "duration"), set, { candidates: revenue.candidates, printed: refOf(inc, row, incCol, printed!.extensions, end), note: `The tag printed as “${row.label}” in the income statement` });
      const i = issues.findIndex((x) => x.key === revKey);
      if (i >= 0) issues[i] = { ...issues[i], text: `Revenue: the tag printed as “${row.label}” in the income statement`, settled: true };
    }
  }

  // Non-operating lines: the combination that takes operating income to pre-tax income.
  const options: FitOption[] = [];
  const found = new Map<string, FoundFact>();
  for (const l of NONOP_LINES) {
    for (const t of l.tags) {
      const f = findFact(set, t, period, "duration");
      if (!f) continue;
      found.set(t, f);
      options.push({ line: l.key, tag: t, valueM: f.valueM, sign: l.sign, anchor: l.anchor });
    }
  }
  let nonopFit: FitResult | null = null;
  let nonop: MappedLine[] = [];
  // The filing's structure: the direct parts of pre-tax income other than operating income, if they foot.
  const faceIncome = printed?.face?.income ?? null;
  const fnon = faceIncome && operatingIncome.source && pretax.source ? faceNonop(faceIncome, end) : null;
  const footed = !!fnon && Math.abs(operatingIncome.valueM + fnon.reduce((t, f) => t + f.valueM, 0) - pretax.valueM) <= Math.max(toleranceOf(pretax.valueM), 0.06);
  if (fnon && footed) {
    const placed = new Set<string>();
    for (const f of fnon) {
      const [prefix, local] = f.line.tag.split(":");
      const d = prefix === "us-gaap" ? NONOP_LINES.find((x) => x.tags.includes(local) && !placed.has(x.key)) : undefined;
      if (d) {
        placed.add(d.key);
        const fact = findFact(set, local, period, "duration");
        const ff: FoundFact = fact ?? { fact: { tag: local, unit: "USD", val: d.sign * f.valueM * 1e6, end, accn: set.accession, form: "10-K", filed: "" }, valueM: d.sign * f.valueM };
        nonop.push(line(d.key, d.label, ff, set, { side: "financial", valueM: d.sign * f.valueM, face: { tag: f.line.tag, parentLabel: f.parentLabel, source: faceIncome!.source } }));
      } else {
        nonop.push({ key: `face_${local.replace(/[^\w]/g, "").slice(0, 34)}`, label: f.line.label, valueM: f.valueM, source: null, status: "derived", side: "financial", face: { tag: f.line.tag, parentLabel: f.parentLabel, source: faceIncome!.source }, note: `${faceIncome!.source}: ${f.line.tag}, below operating income: non-operating` });
      }
    }
    for (const d of NONOP_LINES) if (!placed.has(d.key) && d.key !== "equityMethodIncome" && d.key !== "netInterest") nonop.push({ key: d.key, label: d.label, valueM: 0, source: null, status: "derived", side: "financial", note: "Not reported separately" });
  } else if (operatingIncome.source && pretax.source) {
    nonopFit = fitSection(pretax.valueM, options, undefined, operatingIncome.valueM);
    let chosen = nonopFit.chosen;
    const key = `fit:${period}:nonop`;
    if (nonopFit.status === "ambiguous") {
      const c = byKey.get(key);
      const p = c?.kind === "fit" ? pickFit(nonopFit, c.tags) : null;
      if (p) chosen = p;
      issues.push({ key, period, text: `Non-operating lines: ${nonopFit.fits.length} combinations of tags explain pre-tax income`, settled: !!p });
    }
    // Printed rows between operating and pre-tax income that explain the remainder: non-operating by their place.
    const between = inc && incCol !== null ? rowsBetween(inc, incCol, operatingIncome.valueM, pretax.valueM) : undefined;
    const chosenValues = chosen.map((o) => (o.sign ?? 1) * o.valueM);
    const printedNonop =
      nonopFit.status === "none" && between && inc && incCol !== null
        ? explainRemainder(
            between.filter((r) => !chosenValues.some((v) => sameValue(v, r.valuesM[incCol] ?? NaN, inc.scale))),
            incCol,
            nonopFit.residualM,
            inc.scale === "thousands" ? 0.0006 : 0.06,
          )
        : null;
    if (nonopFit.status === "none" && !printedNonop) {
      issues.push({ key, period, text: `Non-operating lines: ${m1(nonopFit.residualM)} M$ between operating and pre-tax income not explained by any tag`, settled: false });
    }
    nonop = NONOP_LINES.map((d) => {
      const o = chosen.find((x) => x.line === d.key);
      return o
        ? line(d.key, d.label, found.get(o.tag)!, set, { side: "financial" })
        : { key: d.key, label: d.label, valueM: 0, source: null, status: "derived" as const, side: "financial" as const, note: d.key === "interestExpense" && !chosen.length ? "" : "Not reported separately" };
    });
    // Equity-method income and a net interest figure are lines here only when needed to reach pre-tax income.
    nonop = nonop.filter((l) => (l.key !== "equityMethodIncome" && l.key !== "netInterest") || !!l.source);
    if (printedNonop && inc && incCol !== null) {
      for (const row of printedNonop)
        nonop.push({ key: `printed${row.rowIndex}`, label: row.label, valueM: row.valuesM[incCol]!, source: null, status: "derived", side: "financial", printed: refOf(inc, row, incCol, printed!.extensions, end), note: `Printed in the income statement${row.page ? ` (p.${row.page})` : ""}, below operating income: non-operating; no standard XBRL tag` });
    } else if (nonopFit.status === "none") {
      nonop.push({ key: "nonopResidual", label: "Unexplained non-operating amount", valueM: nonopFit.residualM, source: null, status: "needs_mapping", side: "financial", candidates: options.map((o) => ({ tag: o.tag, valueM: o.valueM })) });
    }
  } else if (!operatingIncome.source && pretax.source) {
    // Operating income not tagged: derived from pre-tax income and the interest lines (labelled).
    const tagsOf = (k: string) => NONOP_LINES.find((d) => d.key === k)!.tags;
    const ie = first(set, tagsOf("interestExpense"), period, "duration");
    const ii = first(set, tagsOf("interestIncome"), period, "duration");
    const on = first(set, tagsOf("otherNonop"), period, "duration");
    operatingIncome = { ...operatingIncome, valueM: pretax.valueM + (ie?.valueM ?? 0) - (ii?.valueM ?? 0) - (on?.valueM ?? 0), status: "derived", note: "Derived: pre-tax income + interest expense − interest income − other non-operating" };
    const derivedFrom: Record<string, FoundFact | null> = { interestExpense: ie, interestIncome: ii, otherNonop: on };
    nonop = NONOP_LINES.filter((d) => d.key in derivedFrom).map((d) => line(d.key, d.label, derivedFrom[d.key], set, { side: "financial", status: derivedFrom[d.key] ? "mapped" : "derived" }));
  }

  // An after-tax line only when it explains net income − (pre-tax − tax): a tag present elsewhere (Starbucks'
  // equity-investee income, inside operating income) is not an after-tax item.
  const afterTaxGap = netIncome.valueM - (pretax.valueM - tax.valueM);
  const tolNi = toleranceOf(pretax.valueM);
  const afterTax = AFTER_TAX_LINES.map((d) => ({ d, f: first(set, d.tags, period, "duration") }))
    .filter((x) => x.f && Math.abs(x.f.valueM) > 1e-9 && Math.abs(afterTaxGap - x.d.sign * x.f.valueM) <= tolNi)
    .map(({ d, f }) => line(d.key, d.label, f, set, { valueM: d.sign * f!.valueM, note: "After tax: kept out of NOPAT" }));
  const emIncome = first(set, ["IncomeLossFromEquityMethodInvestments"], period, "duration");
  const emBelow = nonop.some((l) => l.key === "equityMethodIncome" && !!l.source) || afterTax.some((l) => l.key === "equityMethod");
  const equityRule: EquityMethodRule = emBelow
    ? { side: "financial", note: "financial: its income is reported below operating income" }
    : emIncome && Math.abs(emIncome.valueM) > 1e-9
      ? { side: "operating", note: "operating: its income is reported inside operating income" }
      : { side: null, note: "where its income is reported cannot be told from the XBRL facts" };
  const netIncomeGapM = netIncome.valueM - (pretax.valueM - tax.valueM + afterTax.reduce((s, l) => s + l.valueM, 0));

  const eq = first(set, SUBTOTAL_TAGS.equity, period, "instant");
  const mi = eq?.fact.tag === "StockholdersEquity" ? first(set, SUBTOTAL_TAGS.minorityInterest, period, "instant") : null;
  const equity = line("equity", "Shareholders' equity", eq, set, mi ? { valueM: eq!.valueM + mi.valueM, note: `Includes noncontrolling interest ${m1(mi.valueM)} M$ (MinorityInterest)` } : {});
  if (!eq) issues.push({ key: `tag:${period}:equity`, period, text: "Equity: no tag found", settled: false });
  const te = first(set, SUBTOTAL_TAGS.temporaryEquity, period, "instant");
  // Untagged carrying amount: liabilities and equity − liabilities − equity, when the filing tags temporary equity otherwise (accretion).
  const hint = SUBTOTAL_TAGS.temporaryEquityHint.some((t) => findFact(set, t, period, "duration") || findFact(set, t, period, "instant"));
  const le = first(set, SUBTOTAL_TAGS.liabilitiesAndEquity, period, "instant");
  const li = first(set, SUBTOTAL_TAGS.liabilities, period, "instant");
  const gapM = le && li && eq ? le.valueM - li.valueM - equity.valueM : 0;
  const temporaryEquity =
    te && Math.abs(te.valueM) > 1e-9
      ? line("temporaryEquity", "Redeemable shares (temporary equity)", te, set, { side: "financial", note: "Shares investors can redeem, classified outside equity: a financing claim" })
      : hint && Math.abs(gapM) > toleranceOf(le!.valueM)
        ? { key: "temporaryEquity", label: "Redeemable shares (temporary equity)", valueM: gapM, source: null, status: "derived" as const, side: "financial" as const, note: "Derived: liabilities and equity − liabilities − equity (the carrying amount is not tagged); a financing claim" }
        : null;
  const buybacks = BUYBACK_TAGS.some((t) => {
    const f = findFact(set, t, period, t.startsWith("Payments") ? "duration" : "instant");
    return !!f && Math.abs(f.valueM) > 1e-9;
  });
  const equityReason: Statements["equityReason"] = temporaryEquity ? "temporaryEquity" : buybacks ? "buybacks" : "liabilities";

  // The printed balance sheet, split into its sections at the printed subtotals.
  const bal = printed?.balance ?? null;
  const inst = (tags: string[]) => first(set, tags, period, "instant")?.valueM ?? null;
  const totals = { ca: inst(SUBTOTAL_TAGS.assetsCurrent), assets: inst(SUBTOTAL_TAGS.assets), cl: inst(SUBTOTAL_TAGS.liabilitiesCurrent), liabilities: inst(SUBTOTAL_TAGS.liabilities) };
  const balCol = bal ? columnFor(bal, [...Object.values(totals), eq?.valueM ?? null].filter((v): v is number => v !== null)) : null;
  const printedRows = bal && balCol !== null ? balanceSections(bal, balCol, totals) : {};
  // The face balance sheet from the filing's own structure, cut into the sections.
  const faceBal = printed?.face?.balance ?? null;
  const fsec = faceBal ? faceSections(faceBal, end) : {};
  const faceFor = (k: SectionKey) => (faceBal && fsec[k]?.length ? { lines: fsec[k]!, source: faceBal.source } : undefined);
  const psFor = (k: SectionKey): PrintedSection | undefined => (bal && balCol !== null && printedRows[k] ? { stmt: bal, col: balCol, rows: printedRows[k]!, extensions: printed!.extensions, end } : undefined);

  const used = new Set<string>();
  const sections = SECTIONS.map((s) => mapSection(set, s.key, period, eq ? equity.valueM + (temporaryEquity?.valueM ?? 0) : null, byKey, issues, used, equityRule, psFor(s.key), faceFor(s.key)));

  const payments = LEASE_SCHEDULE_TAGS.map((t, i) => line(`lease${i + 1}`, i < 5 ? `Year ${i + 1}` : "Thereafter", findFact(set, t, period, "instant"), set));
  const totalFact = findFact(set, LEASE_TOTAL_TAG, period, "instant");
  const leaseSchedule = payments.some((p) => p.source) ? { payments, total: totalFact ? line("leaseTotal", "Total minimum payments", totalFact, set) : null } : null;

  return { period, end, revenue, operatingIncome, nonop, nonopFit, pretax, tax, netIncome, afterTax, netIncomeGapM, statutoryRate: statutory(set, period, end), sections, structure: { balance: faceBal && Object.keys(fsec).length ? faceBal.source : "company facts", income: fnon && footed ? faceIncome!.source : "company facts" }, equity, temporaryEquity, equityReason, leaseSchedule, issues };
}
