// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
// Step 4 never asks about an unmatched line without a proposal
// (docs/decisions.md, "Line proposals"). Code rules first: the line's tag
// (the company's own element, split into words) and its printed label
// (debt, borrowings, notes, lease liabilities, commercial paper → financing;
// payables, accrued, deferred revenue, taxes, provisions → operating; on the
// asset side cash and investments → financing, receivables, inventories,
// property → operating). When no rule applies, an AI proposal (mapline.v1,
// stored in the run) is used. Proposals are applied at once, before any
// journal entry, so NOA and net debt balance straight away; the analyst
// confirms or changes them (map_line, journaled). An AI proposal, and the
// weak "section default" rule for an unnamed remainder, block "Confirm step
// 4" until confirmed. Pure, unit-tested.

import type { Period } from "../finance/facts";
import { choiceKey, type MappingChoice, type MappedLine } from "../finance/mapping";
import type { Reformulation } from "../finance/reformulation";
import type { SectionKey, Side } from "../finance/tags";
import type { JournalEntry } from "../journal";

export interface LineProposal {
  /** The choice key it settles ("side:current:cl:printed19", "residual:current:cl"). */
  key: string;
  choice: MappingChoice;
  by: "rule" | "ai";
  side: Side;
  /** Rule: why ("accrued → operating"); AI: its one-line rationale. */
  reason: string;
  /** Must be confirmed before step 4 can be (AI proposals and the section default). */
  needsConfirm: boolean;
  confidence?: number;
  quote?: string;
  quoteVerified?: boolean;
  blockIndex?: number | null;
  page?: string | null;
  model?: string;
}

/** What the desk stores per line from the AI (lib/ai/server.ts proposeLineSide). */
export interface StoredLineProposal {
  key: string;
  side: Side;
  confidence: number;
  rationale: string;
  quote: string;
  blockIndex: number | null;
  page: string | null;
  quoteVerified: boolean;
  provider: string;
  model: string;
  promptVersion: string;
  computedAt: string;
}

/** A line step 4 must classify: a printed row with no standard tag, an equity-method line no rule decides, or an unnamed remainder. */
export interface OpenLine {
  key: string;
  period: Period;
  section: SectionKey;
  kind: "side" | "residual";
  lineKey: string;
  label: string;
  valueM: number;
  /** The company's own element (printed line) or the line's tag. */
  tag: string | null;
  line: MappedLine;
}

const ASSET = new Set<SectionKey>(["ca", "nca"]);

const LIABILITY_FINANCING = /\b(?:debt|borrowings?|loans?|notes?(?! receivable)|bonds?|debentures?|commercial paper|credit (?:facility|facilities|line)|(?:finance|capital) leases?|lease (?:liabilit(?:y|ies)|obligations?)|long-term obligations?|redeemable|interest)\b/i;
const LIABILITY_OPERATING = /\b(?:payables?|accrued|accruals?|deferred revenues?|unearned|contract liabilit(?:y|ies)|customer (?:deposits|advances)|taxes|tax liabilit(?:y|ies)|provisions?|compensation|benefits|warrant(?:y|ies)|reserves?)\b/i;
const ASSET_FINANCING = /\b(?:cash|investments?|marketable|securities|time deposits|restricted cash|digital assets?|crypto(?:currenc(?:y|ies)|[- ]assets?)?|bitcoin)\b/i;
const ASSET_OPERATING = /\b(?:receivables?|inventor(?:y|ies)|prepaid|property|equipment|intangibles?|goodwill|right[- ]of[- ]use|deferred (?:income )?tax(?:es)?|deferred (?:costs?|commissions?)|contract assets?)\b/i;

/** "ptc:AccruedExpensesAndOtherLiabilityCurrent" → "accrued expenses and other liability current". */
export const tagWords = (tag: string | null) => (tag ? tag.replace(/^[\w-]+:/, "").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase() : "");

/** The side code can tell from the words, with the word that decided; null when none or both sides match. */
export function ruleSide(text: string, section: SectionKey): { side: Side; word: string } | null {
  const [fin, op] = ASSET.has(section) ? [ASSET_FINANCING, ASSET_OPERATING] : [LIABILITY_FINANCING, LIABILITY_OPERATING];
  const f = fin.exec(text)?.[0];
  const o = op.exec(text)?.[0];
  if (f && !o) return { side: "financial", word: f.toLowerCase() };
  if (o && !f) return { side: "operating", word: o.toLowerCase() };
  // "Accrued interest": interest makes an accrued liability debt-like.
  if (f && o && !ASSET.has(section) && /\binterest\b/i.test(f)) return { side: "financial", word: "interest" };
  return null;
}

const SIDE_WORD: Record<Side, string> = { operating: "operating", financial: "financing" };

/** The open lines of a reformulation: questions about a line's side or a remainder, not yet settled. */
export function openLines(r: Reformulation): OpenLine[] {
  const out: OpenLine[] = [];
  for (const p of [r.current, r.prior]) {
    if (!p) continue;
    for (const s of p.statements.sections) {
      for (const l of s.lines) {
        const key = `side:${p.period}:${s.key}:${l.key}`;
        if (l.status === "needs_mapping" && p.statements.issues.some((i) => i.key === key && !i.settled)) out.push({ key, period: p.period, section: s.key, kind: "side", lineKey: l.key, label: l.label, valueM: l.valueM, tag: l.face?.tag ?? l.printed?.extensionTag ?? l.source?.tag ?? null, line: l });
      }
      const rKey = `residual:${p.period}:${s.key}`;
      if (s.residual && p.statements.issues.some((i) => i.key === rKey && !i.settled)) out.push({ key: rKey, period: p.period, section: s.key, kind: "residual", lineKey: s.residual.key, label: s.residual.label, valueM: s.residual.valueM, tag: null, line: s.residual });
    }
  }
  return out;
}

function choiceFor(o: OpenLine, side: Side): MappingChoice {
  return o.kind === "side" ? { kind: "side", period: o.period, section: o.section, line: o.lineKey, side } : { kind: "residual", period: o.period, section: o.section, side };
}

/** Code rules: the tag's words, then the printed label; an unnamed remainder gets the section default (to confirm). */
export function ruleProposal(o: OpenLine): LineProposal | null {
  if (o.kind === "residual") {
    return { key: o.key, choice: choiceFor(o, "operating"), by: "rule", side: "operating", reason: "section default: an unnamed remainder is treated like the section's “other” line (operating); confirm or change it", needsConfirm: true };
  }
  // Equity-method investments follow where their income is reported; when that cannot be told, no word rule applies.
  if (o.lineKey === "equityMethod") return null;
  const byTag = ruleSide(tagWords(o.tag), o.section);
  const byLabel = ruleSide(o.label, o.section);
  const hit = byLabel ?? byTag;
  if (!hit || (byTag && byLabel && byTag.side !== byLabel.side)) return null;
  return { key: o.key, choice: choiceFor(o, hit.side), by: "rule", side: hit.side, reason: `${hit.word} → ${SIDE_WORD[hit.side]}`, needsConfirm: false };
}

export function aiProposal(o: OpenLine, s: StoredLineProposal): LineProposal {
  return { key: o.key, choice: choiceFor(o, s.side), by: "ai", side: s.side, reason: s.rationale, needsConfirm: true, confidence: s.confidence, quote: s.quote, quoteVerified: s.quoteVerified, blockIndex: s.blockIndex, page: s.page, model: s.model };
}

/**
 * Every proposal for the open lines: the side the analyst gave the same line in the other year of the run
 * ("same as FY2023 (confirmed)"), else a rule where one applies, else the stored AI proposal, else none
 * (the line still asks). `decided`: the analyst's line choices; `years`: the fiscal year of each period.
 */
export function proposalsFor(open: OpenLine[], stored: Record<string, StoredLineProposal>, decided: MappingChoice[] = [], years?: Record<Period, string>): LineProposal[] {
  const base = (o: OpenLine): LineProposal | null => {
    const rule = ruleProposal(o);
    if (rule && !(rule.needsConfirm && stored[o.key])) return rule;
    return stored[o.key] ? aiProposal(o, stored[o.key]) : rule;
  };
  return open.flatMap((o) => {
    const other = decided.find((c) => (c.kind === "side" || c.kind === "residual") && c.period !== o.period && c.section === o.section && (c.kind === "residual" ? o.kind === "residual" : c.line === o.lineKey));
    if (other && "side" in other && years) {
      const twin = open.find((x) => x.period === other.period && x.section === o.section && x.lineKey === o.lineKey);
      const was = twin ? base(twin) : null;
      const how = was && was.side === other.side ? "confirmed" : "changed";
      return [{ key: o.key, choice: choiceFor(o, other.side), by: "rule" as const, side: other.side, reason: `same as FY${years[other.period]} (${how})`, needsConfirm: false }];
    }
    const p = base(o);
    return p ? [p] : [];
  });
}

/** The lines an AI call should be made for: current year, no rule, no stored proposal, printed in the 10-K. */
export const needsAi = (open: OpenLine[], stored: Record<string, StoredLineProposal>) => open.filter((o) => o.period === "current" && o.kind === "side" && !!o.line.printed && !stored[o.key] && (!ruleProposal(o) || ruleProposal(o)!.needsConfirm));

/**
 * The choices to find the open lines with: the analyst's, without their line classifications, so a line the
 * analyst confirmed or changed keeps its proposal (for its pill, its history and "Revert to proposal").
 */
export const withoutLineChoices = (choices: MappingChoice[]) => choices.filter((c) => c.kind !== "side" && c.kind !== "residual");

/** Proposals first, the journal's choices after them (the analyst's choice wins for the same key). */
export const withProposals = (journalChoices: MappingChoice[], proposals: LineProposal[]): MappingChoice[] => {
  const decided = new Set(journalChoices.map(choiceKey));
  return [...proposals.filter((p) => !decided.has(p.key)).map((p) => p.choice), ...journalChoices];
};

/** The proposals still to confirm (current year): an AI proposal or the section default with no analyst choice for its key. */
export const toConfirm = (proposals: LineProposal[], journalChoices: MappingChoice[]) => {
  const decided = new Set(journalChoices.map(choiceKey));
  return proposals.filter((p) => p.needsConfirm && p.choice.period === "current" && !decided.has(p.key));
};

/** How a proposed line stands: "proposed" (blue), "confirmed" or "changed" by the analyst (yellow). */
export function proposalState(p: LineProposal, journalChoices: MappingChoice[]): "proposed" | "confirmed" | "changed" {
  const mine = journalChoices.find((c) => choiceKey(c) === p.key);
  if (!mine) return "proposed";
  return "side" in mine && mine.side === p.side ? "confirmed" : "changed";
}

/** The pill: "Proposed by AI · 82%" or "Rule · accrued → operating". */
export const proposalPill = (p: LineProposal) => (p.by === "ai" ? `Proposed by AI · ${Math.round((p.confidence ?? 0) * 100)}%${p.quoteVerified ? "" : " · unverified"}` : `Rule · ${p.reason}`);

export const isMapEntry = (e: JournalEntry) => e.tool === "4-reformulate" && (e.decision === "map_line" || e.decision === "map_line_bulk");
