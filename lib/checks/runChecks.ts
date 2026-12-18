// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
// Step 7 — consistency checks (CLAUDE.md §3, tool 7; docs/decisions.md, "Step 7").
// One pure function over the run as the desk holds it after step 4: the checks
// step 4 already applies (the NOA tie-out, NOPAT top-down = bottom-up, the tax
// sanity rule, the SIC screen) and the new ones (assets = liabilities + equity
// as filed, sections against their subtotals, the income chain, units, signs,
// sources, year over year, data signals). Each check returns its status, an
// explanation generated from the figures, its sources and how to fix it.
// Code checks, the analyst confirms (lib/checks/decisions.ts). Pure, unit-tested.

import type { SettledRow } from "../finance/adjustments";
import { findFact, type FactSet, type Period } from "../finance/facts";
import type { MappedLine, SectionMap } from "../finance/mapping";
import { TIE_OUT_TOLERANCE_M } from "../finance/reformulate";
import type { PeriodResult, Reformulation } from "../finance/reformulation";
import type { JournalEntry } from "../journal";
import { historyFor, reformulateState } from "../reformulate/decisions";
import type { LineProposal } from "../reformulate/lineProposals";
import type { RoicRatios } from "../roic/ratios";
import type { WaccResult } from "../roic/wacc";
import { SIGNAL_SHARE, fitFrom } from "./applicability";
import type { Check, CheckFigure, CheckSource, CheckStatus } from "./types";

export interface ChecksInput {
  sic: string | null | undefined;
  facts: FactSet;
  r: Reformulation;
  /** The step-3 items as settled. */
  rows: SettledRow[];
  journal: JournalEntry[];
  /** Line proposals (AI or rule) still to confirm in step 4. */
  pending: LineProposal[];
  /** Step 5's figures (ratios, WACC, inputs still open, the high-ROIC words); the Return checks run when present. */
  roic?: RoicCheckInput;
}

export interface RoicCheckInput {
  ratios: RoicRatios;
  wacc: WaccResult;
  /** lib/roic/decisions.ts roicOpen: "Needs a value: …", "Needs choice: industry". */
  open: string[];
  /** lib/roic/scene.ts highRoicSentence. */
  highRoic: string | null;
}

/** ROE from the alternative DuPont terms must equal net income / equity to this (0.05 point). */
export const ROE_IDENTITY_TOLERANCE = 0.0005;
/** ROIC outside this range is flagged for a second look. */
export const ROIC_PLAUSIBLE = { max: 1, min: -0.5 };

/** Rounding allowed between a total and its parts, as filed (the step-4 tie-out tolerance). */
export const ROUNDING_M = TIE_OUT_TOLERANCE_M;
/** NOPAT top-down and bottom-up must agree to this (step 4's own threshold). */
export const NOPAT_TOLERANCE_M = 0.05;
/** A line that moves more than this between the two years is flagged… */
export const JUMP_SHARE = 0.5;
/** …when it is at least this share of total assets (smaller lines are noise). */
export const JUMP_MATERIALITY = 0.01;

/** Amounts in captions: one decimal, thousands separators, a true minus. */
export const m1 = (n: number) => {
  const s = Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  // No "−0.0": a difference that rounds to zero is zero.
  return `${n < 0 && s !== "0.0" ? "−" : ""}${s}`;
};
/** A threshold, as few decimals as it needs ("50%", "0.5%"). */
const pctT = (x: number) => `${+(x * 100).toFixed(1)}%`;
const pct = (x: number) => `${x < 0 ? "−" : ""}${Math.abs(x * 100).toFixed(1)}%`;
const plural = (n: number, word: string, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;
const yearOf = (p: PeriodResult) => p.end.slice(0, 4);
const list = (xs: string[], max = 3) => (xs.length <= max ? xs.join("; ") : `${xs.slice(0, max).join("; ")} and ${xs.length - max} more`);

const SECTION_SIDE: Record<string, "assets" | "liabilities"> = { ca: "assets", nca: "assets", cl: "liabilities", ncl: "liabilities" };

/** A figure from a mapped line, with its conversion. */
const lineFigure = (label: string, l: MappedLine): CheckFigure => ({ label, valueM: l.valueM, ...(l.source ? { conversion: l.source.conversion } : l.printed?.raw ? { conversion: l.printed.raw } : {}) });

/** Where a mapped line is in the filing: its printed row (page) and its XBRL fact. */
function lineSources(l: MappedLine): CheckSource[] {
  const out: CheckSource[] = [];
  if (l.printed) out.push({ kind: "page", label: `10-K ${l.printed.page ? `p. ${l.printed.page}` : "statement"} · “${l.printed.label}”`, page: l.printed.page, blockIndex: l.printed.blockIndex, sectionId: l.printed.sectionId, quote: l.printed.label });
  const tag = l.source?.tag ?? l.face?.tag ?? l.printed?.extensionTag;
  if (tag) out.push({ kind: "xbrl", label: `XBRL ${tag}`, tag, accession: l.source?.accession });
  return out;
}

const step4: CheckSource = { kind: "step", label: "Step 4 · NOPAT & net operating assets", step: "4" };

function check(c: Omit<Check, "sources"> & { sources?: CheckSource[] }): Check {
  return { ...c, sources: c.sources?.length ? c.sources : [step4] };
}

/** Every line of a section that has a value (lines, then the remainder no tag explains). */
const sectionLines = (s: SectionMap) => [...s.lines, ...(s.residual ? [s.residual] : [])];

// ——— Balance sheet ———

function assetsEqual(facts: FactSet, periods: PeriodResult[]): Check {
  const figures: CheckFigure[] = [];
  const sources: CheckSource[] = [];
  const gaps: string[] = [];
  let missing = false;
  for (const p of periods) {
    const a = findFact(facts, "Assets", p.period, "instant");
    const le = findFact(facts, "LiabilitiesAndStockholdersEquity", p.period, "instant");
    if (!a || !le) {
      missing = true;
      continue;
    }
    const diff = a.valueM - le.valueM;
    figures.push({ label: `Total assets ${yearOf(p)}`, valueM: a.valueM, conversion: `${a.fact.val.toLocaleString("en-US")} USD → ${m1(a.valueM)} M$` });
    figures.push({ label: `Liabilities and equity ${yearOf(p)}`, valueM: le.valueM, conversion: `${le.fact.val.toLocaleString("en-US")} USD → ${m1(le.valueM)} M$` });
    if (Math.abs(diff) > ROUNDING_M) gaps.push(`${yearOf(p)}: ${m1(a.valueM)} vs ${m1(le.valueM)} (${m1(diff)} M$)`);
    if (p.period === "current") sources.push({ kind: "xbrl", label: "XBRL Assets", tag: "Assets", accession: a.fact.accn }, { kind: "xbrl", label: "XBRL LiabilitiesAndStockholdersEquity", tag: "LiabilitiesAndStockholdersEquity", accession: le.fact.accn });
  }
  const status: CheckStatus = gaps.length ? "fail" : missing ? "warn" : "pass";
  return check({
    id: "bs.balance",
    area: "balance",
    title: "Assets = liabilities + equity, as filed",
    status,
    explanation: gaps.length
      ? `Total assets and total liabilities and equity differ in the filing: ${gaps.join("; ")}. The company's own balance sheet does not balance as read.`
      : missing
        ? "Total assets or total liabilities and equity is not reported in the XBRL facts for a year, so the filed balance sheet could not be checked for that year."
        : `Total assets equal total liabilities and equity in ${periods.map(yearOf).join(" and ")} (within ${m1(ROUNDING_M)} M$).`,
    figures,
    sources,
    fix: { text: gaps.length ? "Check the facts were read for the right period and filing; re-open the run's filing in step 1 if needed." : "Nothing to fix.", step: gaps.length ? "1" : undefined },
  });
}

function sectionsAddUp(periods: PeriodResult[]): Check {
  const problems: string[] = [];
  const open: string[] = [];
  const figures: CheckFigure[] = [];
  const sources: CheckSource[] = [];
  // No current / non-current subtotals at all: an unclassified balance sheet (banks, REITs…).
  if (periods[0].statements.sections.every((s) => s.totalM === null))
    return check({
      id: "bs.sections",
      area: "balance",
      title: "Each section adds up to its subtotal",
      status: "fail",
      explanation: `The balance sheet reports no current or non-current subtotals (an unclassified balance sheet, as banks and real-estate companies file it), so operating working capital cannot be built from it.`,
      figures: [],
      sources: [step4],
      fix: { text: "The method needs a classified balance sheet: read the results as an illustration, or confirm here.", step: "4" },
    });
  for (const p of periods) {
    for (const s of p.statements.sections) {
      if (s.totalM === null) {
        problems.push(`${yearOf(p)} ${s.label.toLowerCase()}: subtotal not reported`);
        continue;
      }
      const lines = sectionLines(s);
      const sum = lines.reduce((t, l) => t + l.valueM, 0);
      const diff = s.totalM - sum;
      if (Math.abs(diff) > ROUNDING_M) {
        problems.push(`${yearOf(p)} ${s.label.toLowerCase()}: lines add to ${m1(sum)}, subtotal ${m1(s.totalM)} (${m1(diff)} M$)`);
        figures.push({ label: `${s.label} ${yearOf(p)}, subtotal − lines`, valueM: diff });
      }
      if (s.residual && !s.residual.side) {
        open.push(`${yearOf(p)} ${s.label.toLowerCase()}: ${m1(s.residual.valueM)} M$ that no line explains`);
        figures.push({ label: `${s.label} ${yearOf(p)}, unnamed remainder`, valueM: s.residual.valueM });
      }
      if (p.period === "current" && !problems.length && !open.length) figures.push({ label: `${s.label} ${yearOf(p)}`, valueM: s.totalM });
    }
  }
  const cur = periods[0].statements.sections.find((s) => s.residual && !s.residual.side) ?? periods[0].statements.sections[0];
  if (cur) sources.push(...lineSources(cur.residual ?? cur.lines[0] ?? ({} as MappedLine)), step4);
  const status: CheckStatus = problems.length || open.length ? "fail" : "pass";
  return check({
    id: "bs.sections",
    area: "balance",
    title: "Each section adds up to its subtotal",
    status,
    explanation:
      status === "pass"
        ? `Current assets, current liabilities, non-current assets and non-current liabilities each add up to their subtotal in ${periods.map(yearOf).join(" and ")}.`
        : `${list([...problems, ...open])}. ${open.length ? "A remainder must be classified operating or financial; it is never guessed." : "The lines read do not explain the subtotal."}`,
    figures,
    sources,
    fix: { text: status === "pass" ? "Nothing to fix." : "Open the section in step 4 and map or classify the missing lines.", step: status === "pass" ? undefined : "4" },
  });
}

function tieOut(p: PeriodResult, prior: PeriodResult | null): Check {
  const t = p.bs.tieOut;
  const priorOff = prior && !prior.bs.tieOut.ok ? prior.bs.tieOut.differenceM : null;
  const status: CheckStatus = !t.ok ? "fail" : priorOff !== null ? "warn" : "pass";
  const unclassified = t.unclassified.map((l) => `${l.label} (${m1(l.valueM)} M$)`);
  return check({
    id: "bs.tieout",
    area: "balance",
    title: "NOA = net debt + equity",
    status,
    explanation: !t.ok
      ? `Net operating assets (${m1(p.bs.noaM)} M$) and total capital (${m1(p.bs.totalCapitalM)} M$) differ by ${m1(t.differenceM)} M$, more than ${m1(TIE_OUT_TOLERANCE_M)} M$. ${unclassified.length ? `Lines not yet classified: ${list(unclassified)}.` : "The difference is shown, never plugged."}`
      : priorOff !== null
        ? `${yearOf(p)} ties out (difference ${m1(t.differenceM)} M$); the prior year, shown for comparison, differs by ${m1(priorOff)} M$${prior!.bs.tieOut.unclassified.length ? ` because ${list(prior!.bs.tieOut.unclassified.map((l) => `${l.label} (${m1(l.valueM)} M$)`))} is not classified` : ""}.`
        : `Net operating assets (${m1(p.bs.noaM)} M$) equal net debt + equity (${m1(p.bs.totalCapitalM)} M$); the difference is ${m1(t.differenceM)} M$, within ${m1(TIE_OUT_TOLERANCE_M)} M$.`,
    figures: [
      { label: `NOA ${yearOf(p)}`, valueM: p.bs.noaM },
      { label: `Net debt ${yearOf(p)}`, valueM: p.bs.netDebtM },
      { label: `Equity ${yearOf(p)}`, valueM: p.bs.equityM },
      ...(p.bs.temporaryEquityM ? [{ label: `Redeemable shares outside equity ${yearOf(p)}`, valueM: p.bs.temporaryEquityM }] : []),
      { label: "Difference (never plugged)", valueM: t.differenceM },
      ...(priorOff !== null ? [{ label: `Difference ${yearOf(prior!)}`, valueM: priorOff }] : []),
    ],
    fix: { text: status === "pass" ? "Nothing to fix." : "Classify the open lines in step 4 (operating or financial).", step: status === "pass" ? undefined : "4" },
  });
}

// ——— Income statement ———

function incomeChain(p: PeriodResult): Check {
  const st = p.statements;
  // As step 4 reads them: interest expense is positive and deducted; every other line is signed income.
  const nonop = st.nonop.reduce((t, l) => t + (l.key === "interestExpense" ? -l.valueM : l.valueM), 0);
  const pretaxGap = st.pretax.valueM - (st.operatingIncome.valueM + nonop);
  const afterTax = st.afterTax.reduce((t, l) => t + l.valueM, 0);
  const niGap = st.netIncomeGapM;
  const bad: string[] = [];
  if (Math.abs(pretaxGap) > ROUNDING_M) bad.push(`operating income ${m1(st.operatingIncome.valueM)} + non-operating ${m1(nonop)} = ${m1(st.operatingIncome.valueM + nonop)}, but pre-tax income is ${m1(st.pretax.valueM)} (${m1(pretaxGap)} M$ unexplained)`);
  if (Math.abs(niGap) > ROUNDING_M) bad.push(`pre-tax ${m1(st.pretax.valueM)} − tax ${m1(st.tax.valueM)}${afterTax ? ` ${afterTax < 0 ? "−" : "+"} after-tax items ${m1(Math.abs(afterTax))}` : ""} does not give net income ${m1(st.netIncome.valueM)} (${m1(niGap)} M$)`);
  return check({
    id: "is.chain",
    area: "income",
    title: "Operating income → pre-tax → net income",
    status: bad.length ? "fail" : "pass",
    explanation: bad.length
      ? `${bad.join("; ")}.`
      : `Operating income ${m1(st.operatingIncome.valueM)} + non-operating ${m1(nonop)} = pre-tax ${m1(st.pretax.valueM)}; − tax ${m1(st.tax.valueM)}${afterTax ? ` ${afterTax < 0 ? "−" : "+"} after-tax items ${m1(Math.abs(afterTax))}` : ""} = net income ${m1(st.netIncome.valueM)}.`,
    figures: [lineFigure("Operating income", st.operatingIncome), { label: "Non-operating items", valueM: nonop }, lineFigure("Pre-tax income", st.pretax), lineFigure("Income tax", st.tax), ...(afterTax ? [{ label: "After-tax items", valueM: afterTax }] : []), lineFigure("Net income", st.netIncome), { label: "Unexplained", valueM: pretaxGap + niGap }],
    sources: [...lineSources(st.pretax), ...lineSources(st.netIncome)],
    fix: { text: bad.length ? "Map the missing non-operating line in step 4." : "Nothing to fix.", step: bad.length ? "4" : undefined },
  });
}

function nopatMatch(p: PeriodResult): Check {
  const n = p.nopat;
  const ok = Math.abs(n.checkM) <= NOPAT_TOLERANCE_M;
  return check({
    id: "is.nopat",
    area: "income",
    title: "NOPAT top-down = bottom-up",
    status: ok ? "pass" : "fail",
    explanation: ok
      ? `From operating income, NOPAT is ${m1(n.topDownM)} M$; from net income, ${m1(n.bottomUpM)} M$. The two methods agree.`
      : `From operating income, NOPAT is ${m1(n.topDownM)} M$; from net income, ${m1(n.bottomUpM)} M$: they differ by ${m1(n.checkM)} M$. A line is counted on one side only.`,
    figures: [
      { label: "NOPAT top-down", valueM: n.topDownM },
      { label: "NOPAT bottom-up", valueM: n.bottomUpM },
      { label: "Difference", valueM: n.checkM },
    ],
    fix: { text: ok ? "Nothing to fix." : "Check the non-operating lines and the after-tax items in step 4.", step: ok ? undefined : "4" },
  });
}

// ——— Units and scale ———

/** Every figure the run reads from the filing: mapped lines of both years and the step-3 items. */
function readLines(periods: PeriodResult[]): { where: string; line: MappedLine }[] {
  const out: { where: string; line: MappedLine }[] = [];
  for (const p of periods) {
    const st = p.statements;
    const y = yearOf(p);
    for (const l of [st.revenue, st.operatingIncome, ...st.nonop, st.pretax, st.tax, st.netIncome, ...st.afterTax, st.equity, ...st.sections.flatMap((s) => s.lines)]) out.push({ where: `${l.label} ${y}`, line: l });
  }
  return out;
}

/** The M$ part of a conversion: at most one decimal ("→ 16.5 M$", "252 M$" as printed in millions). */
const M_PART_RE = /(?:^|→ )[−-]?[\d,]+(?:\.\d)? M\$$/;

function unitsConversion(periods: PeriodResult[], rows: SettledRow[]): Check {
  const missing: string[] = [];
  let n = 0;
  for (const { where, line } of readLines(periods)) {
    if (line.source) {
      n++;
      if (!line.source.conversion || !line.source.conversion.includes("→")) missing.push(where);
    } else if (line.printed) {
      n++;
      if (!line.printed.raw) missing.push(where);
    }
  }
  for (const r of rows.filter((x) => x.state.status === "accepted")) {
    n++;
    const it = r.item;
    if (it.amountM !== null && it.unit !== "millions" && !it.conversion?.includes("→")) missing.push(it.label);
  }
  return check({
    id: "units.conversion",
    area: "units",
    title: "Every converted value shows its conversion",
    status: missing.length ? "fail" : "pass",
    explanation: missing.length ? `${plural(missing.length, "figure")} read from the filing ${missing.length === 1 ? "has" : "have"} no conversion shown: ${list(missing)}.` : `All ${n} figures read from the filing show the amount as filed and its conversion to M$ (e.g. “16,549 thousand $ → 16.5 M$”).`,
    figures: [{ label: "Figures read", valueM: null, text: String(n) }, { label: "Without a conversion", valueM: null, text: String(missing.length) }],
    sources: [{ kind: "step", label: "Steps 2 and 4", step: "4" }],
    fix: { text: missing.length ? "Re-read the line from the filing in step 4 (or the item in step 2)." : "Nothing to fix.", step: missing.length ? "4" : undefined },
  });
}

function unitsDecimals(periods: PeriodResult[], rows: SettledRow[]): Check {
  const bad: string[] = [];
  let n = 0;
  for (const { where, line } of readLines(periods)) {
    const c = line.source?.conversion;
    if (!c || line.source?.unit !== "USD") continue;
    n++;
    if (!M_PART_RE.test(c)) bad.push(`${where} (“${c}”)`);
  }
  for (const r of rows.filter((x) => x.state.status === "accepted" && x.item.conversion)) {
    n++;
    const c = r.item.conversion!;
    if (!M_PART_RE.test(c)) bad.push(`${r.item.label} (“${c}”)`);
  }
  return check({
    id: "units.decimals",
    area: "units",
    title: "No amount with more than one decimal",
    status: bad.length ? "fail" : "pass",
    explanation: bad.length ? `${plural(bad.length, "amount")} ${bad.length === 1 ? "is" : "are"} shown with more than one decimal in M$: ${list(bad)}.` : `All ${n} converted amounts are shown in M$ with at most one decimal.`,
    figures: [{ label: "Amounts checked", valueM: null, text: String(n) }, { label: "Not at one decimal", valueM: null, text: String(bad.length) }],
    sources: [{ kind: "step", label: "Steps 2 and 4", step: "4" }],
    fix: { text: bad.length ? "Report it: the conversion is code's, not the analyst's." : "Nothing to fix.", step: bad.length ? "4" : undefined },
  });
}

// ——— Signs ———

function signsStatements(p: PeriodResult): Check {
  const st = p.statements;
  const odd: { text: string; line: MappedLine }[] = [];
  let failing = false;
  for (const s of st.sections) {
    for (const l of s.lines) if (l.valueM < -ROUNDING_M) odd.push({ text: `${l.label} is ${m1(l.valueM)} M$ among the ${SECTION_SIDE[s.key] ?? "lines"} (expected positive)`, line: l });
  }
  if (st.revenue.valueM <= 0) {
    failing = true;
    odd.push({ text: `revenue is ${m1(st.revenue.valueM)} M$ (expected positive)`, line: st.revenue });
  }
  if (st.operatingIncome.valueM > st.revenue.valueM + ROUNDING_M && st.revenue.valueM > 0) {
    failing = true;
    odd.push({ text: `operating income (${m1(st.operatingIncome.valueM)}) exceeds revenue (${m1(st.revenue.valueM)}): an expense may be read with the wrong sign`, line: st.operatingIncome });
  }
  const ie = st.nonop.find((l) => l.key === "interestExpense" && l.source);
  if (ie && ie.valueM < -ROUNDING_M) odd.push({ text: `interest expense is ${m1(ie.valueM)} M$ (an expense is read as positive and deducted)`, line: ie });
  const status: CheckStatus = failing ? "fail" : odd.length ? "warn" : "pass";
  return check({
    id: "signs.statements",
    area: "signs",
    title: "Assets and liabilities positive, expenses deducted",
    status,
    explanation: odd.length ? `${odd.map((o) => o.text).join("; ")}.` : `Every asset and liability line is positive, revenue is positive and operating income (${m1(st.operatingIncome.valueM)} M$) is below revenue (${m1(st.revenue.valueM)} M$).`,
    figures: odd.length ? odd.map((o) => lineFigure(o.line.label, o.line)) : [lineFigure("Revenue", st.revenue), lineFigure("Operating income", st.operatingIncome)],
    sources: odd.length ? lineSources(odd[0].line) : lineSources(st.revenue),
    fix: { text: status === "pass" ? "Nothing to fix." : "Check the line on the printed statement; a contra line can be negative (confirm it here), a sign read wrongly is fixed in step 4.", step: status === "pass" ? undefined : "4" },
  });
}

function signsItems(r: Reformulation): Check {
  const odd: string[] = [];
  for (const a of r.items.applied) {
    const it = a.row.item;
    if (it.flags.includes("effect_conflict")) odd.push(`${a.label}: the AI's direction on NOPAT differed from its adjustment (code's direction used)`);
    const expected = a.treatment === "add back to operating income" ? 1 : a.treatment === "remove from operating income" ? -1 : 0;
    if (a.kind === "operating" && expected && Math.sign(a.signedM) !== expected && !/^inventory_/.test(a.category)) odd.push(`${a.label}: ${m1(a.signedM)} M$ applied, but “${a.treatment}” should ${expected > 0 ? "raise" : "lower"} operating income`);
  }
  const applied = r.items.applied.filter((a) => a.kind !== "none");
  return check({
    id: "signs.items",
    area: "signs",
    title: "Adjustments go the right way",
    status: odd.length ? "warn" : "pass",
    explanation: odd.length
      ? `${odd.join("; ")}.`
      : applied.length
        ? `Each of the ${plural(applied.length, "adjustment")} raises or lowers operating income as its treatment says (charges added back are positive, gains removed are negative).`
        : "No footnote adjustment is applied.",
    figures: applied.map((a) => ({ label: a.label, valueM: a.signedM })),
    sources: [{ kind: "step", label: "Step 3 · Classifier", step: "3" }],
    fix: { text: odd.length ? "Review the item's classification in step 3." : "Nothing to fix.", step: odd.length ? "3" : undefined },
  });
}

/**
 * Step 3's below-operating-income rule found the item outside operating income, yet its treatment adds it
 * back or removes it (the analyst changed the rule's "no adjustment"): a possible double count.
 */
function itemsBelowOperatingIncome(r: Reformulation): Check {
  const flagged = r.items.applied.filter((a) => a.row.c?.rule?.id === "below-operating-income" && (a.treatment === "add back to operating income" || a.treatment === "remove from operating income"));
  const forced = flagged.filter((a) => a.kind === "operating");
  return check({
    id: "items.belowOperatingIncome",
    area: "income",
    title: "No adjustment on an item outside operating income",
    status: flagged.length ? "warn" : "pass",
    explanation: flagged.length
      ? `Adjustment on an item outside operating income: possible double count. ${flagged
          .map((a) => `${a.label} (${a.treatment}): ${a.kind === "operating" ? `applied, ${m1(a.signedM)} M$, because step 4 was told it is inside operating income` : "step 4 keeps it out (already excluded)"}`)
          .join("; ")}. Step 3's rule found it recognized below operating income, where it is already outside NOPAT.`
      : "No item that the filing places below operating income is added back or removed.",
    figures: flagged.map((a) => ({ label: a.label, valueM: a.kind === "operating" ? a.signedM : (a.effectIfInsideM ?? 0) })),
    sources: [{ kind: "step", label: "Step 3 · Classifier", step: "3" }],
    fix: { text: flagged.length ? (forced.length ? "Check the item's place in step 4, or set its classification back to “no adjustment” in step 3." : "Set the classification back to “no adjustment” in step 3, or keep it: step 4 does not apply it.") : "Nothing to fix.", step: flagged.length ? (forced.length ? "4" : "3") : undefined },
  });
}

// ——— Sources ———

/** The analyst's note on the entry that accepted the item (the latest one not undone). */
function acceptNote(row: SettledRow): string | null {
  const h = [...row.state.extract.history].reverse().find((x) => !x.undone && x.to === "validated");
  return h?.entry.reason ?? null;
}

function sourcesQuotes(rows: SettledRow[]): Check {
  const accepted = rows.filter((r) => r.state.status === "accepted");
  const unverified = accepted.filter((r) => r.proposal.status === "unverified" || r.item.status === "unverified" || r.proposal.sourceType === "xbrl");
  const noted = unverified.filter((r) => !!acceptNote(r));
  const bare = unverified.filter((r) => !acceptNote(r));
  const first = bare[0] ?? accepted[0];
  return check({
    id: "src.quotes",
    area: "sources",
    title: "Every accepted item has a quote or a note",
    status: bare.length ? "fail" : "pass",
    explanation: bare.length
      ? `${plural(bare.length, "accepted item")} ${bare.length === 1 ? "has" : "have"} no quote found in the filing and no analyst note: ${list(bare.map((r) => r.item.label))}.`
      : accepted.length
        ? `${plural(accepted.length - unverified.length, "accepted item")} quote${accepted.length - unverified.length === 1 ? "s" : ""} the filing word for word${noted.length ? `; ${plural(noted.length, "other")} (quote not found or from XBRL) ${noted.length === 1 ? "carries" : "carry"} the analyst's note` : ""}.`
        : "No item is accepted yet.",
    figures: [
      { label: "Accepted items", valueM: null, text: String(accepted.length) },
      { label: "Quote verified", valueM: null, text: String(accepted.length - unverified.length) },
      { label: "Analyst note instead", valueM: null, text: String(noted.length) },
      { label: "Neither", valueM: null, text: String(bare.length) },
    ],
    sources: first ? [{ kind: "page", label: `10-K ${first.item.page ? `p. ${first.item.page}` : first.item.sectionTitle ?? "filing"} · ${first.item.label}`, page: first.item.page, blockIndex: first.item.blockIndex, sectionId: first.item.sectionId, quote: first.item.quote }] : [{ kind: "step", label: "Step 2 · Footnote extractor", step: "2" }],
    fix: { text: bare.length ? "Add a note to the item, or reject it, in steps 2–3." : "Nothing to fix.", step: bare.length ? "2" : undefined },
  });
}

function sourcesProposals(pending: LineProposal[]): Check {
  const ai = pending.filter((p) => p.by === "ai").length;
  return check({
    id: "src.proposals",
    area: "sources",
    title: "Every AI line proposal confirmed",
    status: pending.length ? "fail" : "pass",
    explanation: pending.length
      ? `${plural(pending.length, "line proposal")} (${ai} by the AI) ${pending.length === 1 ? "is" : "are"} still to confirm: ${list(pending.map((p) => `${p.key.split(":").pop()} → ${p.side}`))}.`
      : "Every line the AI or a rule classified for step 4 has been confirmed or changed by the analyst.",
    figures: [{ label: "Proposals to confirm", valueM: null, text: String(pending.length) }],
    sources: pending[0]?.page ? [{ kind: "page", label: `10-K p. ${pending[0].page}`, page: pending[0].page, blockIndex: pending[0].blockIndex, quote: pending[0].quote }, step4] : [step4],
    fix: { text: pending.length ? "Confirm or change them in step 4 (Confirm all AI proposals)." : "Nothing to fix.", step: pending.length ? "4" : undefined },
  });
}

// ——— Year over year ———

interface SideLine {
  section: SectionMap;
  line: MappedLine;
  period: Period;
}

function sidesByKey(p: PeriodResult): Map<string, SideLine> {
  const out = new Map<string, SideLine>();
  for (const s of p.statements.sections) for (const l of sectionLines(s)) if (l.side) out.set(`${s.key}:${l.label.toLowerCase()}`, { section: s, line: l, period: p.period });
  return out;
}

const choiceTarget = (x: SideLine) => (x.line.key === `${x.section.key}Residual` ? `mapping:residual:${x.period}:${x.section.key}` : `mapping:side:${x.period}:${x.section.key}:${x.line.key}`);

function yoySides(p: PeriodResult, prior: PeriodResult | null, journal: JournalEntry[]): Check {
  if (!prior) return check({ id: "yoy.sides", area: "yoy", title: "The same line keeps the same side", status: "pass", explanation: "There is no prior year in this run to compare with.", figures: [], fix: { text: "Nothing to fix." } });
  const st = reformulateState(journal);
  const cur = sidesByKey(p);
  const pri = sidesByKey(prior);
  const changed: { label: string; a: SideLine; b: SideLine; notes: string[]; seen: boolean }[] = [];
  for (const [k, a] of cur) {
    const b = pri.get(k);
    if (!b || a.line.side === b.line.side) continue;
    const notes: string[] = [];
    let seen = false;
    for (const x of [a, b]) {
      const h = historyFor(st, choiceTarget(x)).filter((r) => !r.undone && r.entry.decision !== "reset_step");
      const last = h[h.length - 1];
      if (last && last.entry.decision !== "revert") {
        seen = true;
        notes.push(`${x.period === "current" ? yearOf(p) : yearOf(prior)}: ${x.line.side}, decided by the analyst (“${last.entry.reason ?? ""}”)`);
      } else notes.push(`${x.period === "current" ? yearOf(p) : yearOf(prior)}: ${x.line.side}, as code proposed${x.line.note ? ` (${x.line.note})` : ""}`);
    }
    changed.push({ label: a.line.label, a, b, notes, seen });
  }
  const unseen = changed.filter((c) => !c.seen);
  const status: CheckStatus = unseen.length ? "fail" : changed.length ? "warn" : "pass";
  return check({
    id: "yoy.sides",
    area: "yoy",
    title: "The same line keeps the same side",
    status,
    explanation: changed.length
      ? `${changed.map((c) => `${c.label} changes side — ${c.notes.join("; ")}`).join(". ")}.${unseen.length ? " No analyst has looked at this line in either year." : " The analyst decided it in at least one year: confirm the change is intended."}`
      : `Every line found in both ${yearOf(p)} and ${yearOf(prior)} is on the same side (operating or financial) in both years.`,
    figures: changed.flatMap((c) => [lineFigure(`${c.label} ${yearOf(p)} (${c.a.line.side})`, c.a.line), lineFigure(`${c.label} ${yearOf(prior)} (${c.b.line.side})`, c.b.line)]),
    sources: changed.length ? lineSources(changed[0].a.line) : [step4],
    fix: { text: changed.length ? "Put the line on the same side in both years in step 4, or confirm here why it changed." : "Nothing to fix.", step: changed.length ? "4" : undefined },
  });
}

function yoyJumps(p: PeriodResult, prior: PeriodResult | null, facts: FactSet): Check {
  if (!prior) return check({ id: "yoy.jumps", area: "yoy", title: `Large moves (over ${pctT(JUMP_SHARE)})`, status: "pass", explanation: "There is no prior year in this run to compare with.", figures: [], fix: { text: "Nothing to fix." } });
  const assets = findFact(facts, "Assets", "current", "instant")?.valueM ?? 0;
  const floor = JUMP_MATERIALITY * Math.abs(assets);
  const pairs: [MappedLine, MappedLine][] = [
    [p.statements.revenue, prior.statements.revenue],
    [p.statements.operatingIncome, prior.statements.operatingIncome],
    [p.statements.netIncome, prior.statements.netIncome],
  ];
  const priorLines = new Map(prior.statements.sections.flatMap((s) => s.lines.map((l) => [`${s.key}:${l.label.toLowerCase()}`, l] as const)));
  for (const s of p.statements.sections) for (const l of s.lines) {
    const b = priorLines.get(`${s.key}:${l.label.toLowerCase()}`);
    if (b) pairs.push([l, b]);
  }
  const jumps = pairs
    .filter(([a, b]) => Math.max(Math.abs(a.valueM), Math.abs(b.valueM)) >= floor && b.valueM !== 0 && Math.abs(a.valueM - b.valueM) / Math.abs(b.valueM) > JUMP_SHARE)
    .map(([a, b]) => ({ a, b, change: (a.valueM - b.valueM) / Math.abs(b.valueM) }));
  return check({
    id: "yoy.jumps",
    area: "yoy",
    title: `Large moves (over ${pctT(JUMP_SHARE)})`,
    status: jumps.length ? "warn" : "pass",
    explanation: jumps.length
      ? `${plural(jumps.length, "line")} moved more than ${pctT(JUMP_SHARE)} from ${yearOf(prior)} to ${yearOf(p)}: ${list(jumps.map((j) => `${j.a.label} ${m1(j.b.valueM)} → ${m1(j.a.valueM)} M$ (${j.change > 0 ? "+" : ""}${pct(j.change)})`), 4)}. Not an error by itself: check it is a real change, not a different tag or scale.`
      : `No line of at least ${pctT(JUMP_MATERIALITY)} of total assets (${m1(floor)} M$) moved more than ${pctT(JUMP_SHARE)} from ${yearOf(prior)} to ${yearOf(p)}.`,
    figures: jumps.map((j) => ({ label: `${j.a.label} ${yearOf(prior)} → ${yearOf(p)}`, valueM: j.a.valueM - j.b.valueM, text: `${m1(j.b.valueM)} → ${m1(j.a.valueM)} M$` })),
    sources: jumps.length ? lineSources(jumps[0].a) : [step4],
    fix: { text: jumps.length ? "If a line was read from the wrong tag, map it in step 4; otherwise confirm the move here." : "Nothing to fix.", step: jumps.length ? "4" : undefined },
  });
}

// ——— Tax ———

function taxSanityCheck(p: PeriodResult): Check {
  const s = p.taxSanity;
  const prov = p.provisionalTax;
  return check({
    id: "tax.sanity",
    area: "tax",
    title: "Effective tax rate is plausible (0–50%)",
    status: s.unusual ? "warn" : "pass",
    explanation: s.unusual
      ? `${s.reason}${prov ? ` Operating income is taxed at the statutory rate (${pct(prov.rate)}) until the one-off item is taken out of tax.` : " The effective rate is in use: NOPAT may be distorted."}`
      : `The effective rate after one-off tax items is ${s.rate === null ? "not defined (no pre-tax income)" : pct(s.rate)}, within 0–50%.`,
    figures: [lineFigure("Income tax", p.statements.tax), lineFigure("Pre-tax income", p.statements.pretax), ...(p.reclassifiedTaxM ? [{ label: "One-off tax items taken out (R)", valueM: p.reclassifiedTaxM }] : []), { label: "Effective rate", valueM: null, text: s.rate === null ? "—" : pct(s.rate) }],
    sources: lineSources(p.statements.tax),
    fix: { text: s.unusual ? "Take the one-off tax item out of tax in step 3, or accept the provisional line in step 4." : "Nothing to fix.", step: s.unusual ? "4" : undefined },
  });
}

function taxProvisional(p: PeriodResult): Check {
  const prov = p.provisionalTax;
  return check({
    id: "tax.provisional",
    area: "tax",
    title: "Provisional tax line",
    status: !prov ? "pass" : prov.accepted ? "warn" : "fail",
    explanation: !prov
      ? "No provisional tax line: the tax rate needs no normalisation."
      : prov.accepted
        ? `A provisional line of ${m1(prov.amountM)} M$ (${prov.calc}) is taken out of tax, accepted by the analyst. It stands in for a one-off item not yet identified.`
        : `A provisional line of ${m1(prov.amountM)} M$ (${prov.calc}) is in use but not accepted: identify the one-off tax item or accept the line.`,
    figures: prov ? [{ label: "Provisional line", valueM: prov.amountM, text: prov.calc }] : [],
    fix: { text: !prov ? "Nothing to fix." : "Review it in step 4 (Unusual tax rate).", step: prov ? "4" : undefined },
  });
}

// ——— Return (step 5) ———

const step5: CheckSource = { kind: "step", label: "Step 5 · ROIC vs cost of capital", step: "5" };
const rate = (r: { ok: boolean; value?: number }) => (r.ok ? pct(r.value!) : "n/m");

function roeIdentity(x: RoicCheckInput): Check {
  const s = x.ratios.economic.current;
  const t = s.roeTerms;
  const b = s.balances;
  const gapM = b.noaM - b.netDebtM - b.equityM;
  const figures: CheckFigure[] = [
    { label: "ROIC", valueM: null, text: rate(t.roic) },
    { label: "Spread × leverage", valueM: null, text: rate(t.spreadTimesLeverage) },
    { label: "One-off and other items / equity", valueM: null, text: rate(t.oneOffOtherOverEquity) },
    { label: "ROE (DuPont)", valueM: null, text: rate(t.roe) },
    { label: "ROE (net income / equity)", valueM: null, text: rate(s.traditional.roe) },
  ];
  if (!t.residual.ok) {
    return check({ id: "return.identity", area: "return", title: "ROE = ROIC + spread × leverage − one-off / equity", status: "pass", explanation: `Not checked: ${t.roe.ok ? t.residual.nm : t.roe.nm}`, figures, sources: [step5], fix: { text: "Nothing to fix." } });
  }
  const ok = Math.abs(t.residual.value) <= ROE_IDENTITY_TOLERANCE;
  return check({
    id: "return.identity",
    area: "return",
    title: "ROE = ROIC + spread × leverage − one-off / equity",
    status: ok ? "pass" : "warn",
    explanation: ok
      ? `ROE ${rate(t.roe)} = ROIC ${rate(t.roic)} + spread × leverage ${rate(t.spreadTimesLeverage)} − one-off and other items / equity ${rate(t.oneOffOtherOverEquity)}, equal to net income / equity.`
      : `The DuPont ROE (${rate(t.roe)}) differs from net income / equity (${rate(s.traditional.roe)}) by ${pct(t.residual.value)}: NOA and net debt + equity differ by ${m1(gapM)} M$${s.balances.basis === "average" ? " (average balances)" : ""}.`,
    figures: [...figures, { label: "NOA − (net debt + equity)", valueM: gapM }],
    sources: [step5, step4],
    fix: { text: ok ? "Nothing to fix." : "Find the line that breaks the tie-out in step 4 (redeemable shares, an unclassified line).", step: ok ? undefined : "4" },
  });
}

function roicPlausible(x: RoicCheckInput): Check {
  const r = x.ratios.economic.current.alternative.roic;
  const title = `ROIC is plausible (${pctT(ROIC_PLAUSIBLE.min).replace("-", "−")} to ${pctT(ROIC_PLAUSIBLE.max)})`;
  if (!r.ok) return check({ id: "return.roic", area: "return", title, status: "warn", explanation: `ROIC is not meaningful: ${r.nm}`, figures: [], sources: [step5, step4], fix: { text: "Check net operating assets in step 4.", step: "4" } });
  const out = r.value > ROIC_PLAUSIBLE.max || r.value < ROIC_PLAUSIBLE.min;
  const s = x.ratios.economic.current;
  return check({
    id: "return.roic",
    area: "return",
    title,
    status: out ? "warn" : "pass",
    explanation: out
      ? `ROIC is ${pct(r.value)}: NOPAT ${m1(s.nopatM)} M$ on NOA ${m1(s.balances.noaM)} M$.${x.highRoic ? ` ${x.highRoic}` : " Check that no operating asset is classified as financing in step 4."}`
      : `ROIC is ${pct(r.value)}: NOPAT ${m1(s.nopatM)} M$ on NOA ${m1(s.balances.noaM)} M$.`,
    figures: [
      { label: "NOPAT", valueM: s.nopatM },
      { label: "NOA", valueM: s.balances.noaM },
      { label: "ROIC", valueM: null, text: pct(r.value) },
    ],
    sources: [step5, step4],
    fix: { text: out ? (x.highRoic ? "Confirm here if the explanation holds; otherwise review the operating / financing split in step 4." : "Review the operating / financing split in step 4.") : "Nothing to fix.", step: out ? "4" : undefined },
  });
}

function waccInputs(x: RoicCheckInput): Check {
  const w = x.wacc;
  return check({
    id: "return.wacc",
    area: "return",
    title: "Every cost-of-capital input is set",
    status: x.open.length ? "fail" : "pass",
    explanation: x.open.length ? `Open in step 5: ${list(x.open)}. WACC and economic earnings are not computed.` : `Risk-free ${rate(w.riskFree)}, equity risk premium ${rate(w.erp)}, beta ${w.leveredBeta.ok ? w.leveredBeta.value.toFixed(2) : "n/m"}, cost of debt ${rate(w.costOfDebtPreTax)}: WACC ${rate(w.wacc)}.`,
    figures: [
      { label: "WACC", valueM: null, text: rate(w.wacc) },
      ...x.open.map((o) => ({ label: "Open", valueM: null, text: o })),
    ],
    sources: [step5],
    fix: { text: x.open.length ? "Enter the value or choose the industry in step 5 (chapter ③)." : "Nothing to fix.", step: x.open.length ? "5" : undefined },
  });
}

// ——— Applicability ———

function fitCheck(sic: string | null | undefined, facts: FactSet, p: PeriodResult): Check {
  const fit = fitFrom(sic, facts, p.statements.temporaryEquity?.valueM ?? 0);
  const a = fit.applicability;
  const status: CheckStatus = a.kind === "blocked" ? "fail" : a.kind !== "operating" || fit.disagree ? "warn" : "pass";
  const sources: CheckSource[] = [{ kind: "step", label: `Step 1 · SIC ${sic ?? "not on file"}`, step: "1" }, ...fit.signals.filter((s) => s.tag).map((s) => ({ kind: "xbrl" as const, label: `XBRL ${s.tag}`, tag: s.tag!, accession: facts.accession }))];
  return check({
    id: "fit.applicability",
    area: "fit",
    title: "The method fits the company",
    status,
    explanation: [
      a.kind === "operating" ? `An operating company${sic ? ` (SIC ${sic})` : ""}; no deposits, loans, insurance reserves or trust account above ${pctT(SIGNAL_SHARE)} of total assets.` : a.text,
      fit.disagree ? `The SIC code and the data disagree: ${fit.reason}` : fit.signals.length ? `The data agrees: ${fit.signals.map((s) => s.reason).join("; ")}.` : "",
    ]
      .filter(Boolean)
      .join(" "),
    figures: fit.signals.map((s) => ({ label: s.kind === "spac" ? "SPAC signal" : s.kind === "bank" ? "Bank signal" : "Insurer signal", valueM: null, text: s.reason })),
    sources,
    fix: { text: a.kind === "blocked" ? "Pick an operating company in step 1." : status === "warn" ? "Read the results as an illustration, or confirm here why the method still fits." : "Nothing to fix.", step: a.kind === "blocked" ? "1" : undefined },
  });
}

/** Every check, in the order the desk shows them (grouped by area). */
export function runChecks(input: ChecksInput): Check[] {
  const { r, facts } = input;
  const p = r.current;
  const periods = [p, ...(r.prior ? [r.prior] : [])];
  return [
    assetsEqual(facts, periods),
    sectionsAddUp(periods),
    tieOut(p, r.prior),
    incomeChain(p),
    nopatMatch(p),
    unitsConversion(periods, input.rows),
    unitsDecimals(periods, input.rows),
    signsStatements(p),
    signsItems(r),
    itemsBelowOperatingIncome(r),
    sourcesQuotes(input.rows),
    sourcesProposals(input.pending),
    yoySides(p, r.prior, input.journal),
    yoyJumps(p, r.prior, facts),
    taxSanityCheck(p),
    taxProvisional(p),
    ...(input.roic ? [roeIdentity(input.roic), roicPlausible(input.roic), waccInputs(input.roic)] : []),
    fitCheck(input.sic, facts, p),
  ];
}

export interface ChecksSummary {
  total: number;
  pass: number;
  warn: number;
  fail: number;
  /** "16 checks · 13 pass · 2 warnings · 1 failure". */
  text: string;
}

export function summarize(checks: Check[]): ChecksSummary {
  const n = (s: CheckStatus) => checks.filter((c) => c.status === s).length;
  const pass = n("pass");
  const warn = n("warn");
  const fail = n("fail");
  const parts = [plural(checks.length, "check"), `${pass} pass`, ...(warn ? [plural(warn, "warning")] : []), ...(fail ? [plural(fail, "failure")] : [])];
  return { total: checks.length, pass, warn, fail, text: parts.join(" · ") };
}
