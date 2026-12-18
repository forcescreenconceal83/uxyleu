// Where the company reports a footnote item: inside operating income, or below
// it (interest and other, gains on investments or divestitures, other
// non-operating income). An item is added back to or removed from operating
// income only when it sits inside it; below, it is already out of operating
// income and of NOPAT (docs/decisions.md, "Adjust an item only if it sits
// inside operating income"). Evidence, in order:
//   (a) the filing's structure: the item's amount on a face income line or on
//       one of its parts in the calculation linkbase (Intel's 5,553 "Gain on
//       divestiture of Altera" inside "Interest and other, net");
//   (b) the filing's own wording, searched by code: "recognized within interest
//       and other, net", "Litigation charges and other includes a $163 million
//       benefit";
//   (c) otherwise, by the item's nature: an operating charge (restructuring,
//       impairment, acquisition costs, inventory, litigation, operating taxes)
//       is inside; a gain or loss that can sit on either side is unclear, for
//       the analyst to decide.
// Pure, unit-tested.

import type { FaceLine, FaceSet } from "../filing/faceStatements";
import type { ContentBlock } from "../filing/pages";

export type Where = "inside" | "below";

export interface LocationEvidence {
  via: "structure" | "wording" | "by nature" | "analyst";
  /** The face line the item sits in ("Interest and other, net"); null when not known. */
  line: string | null;
  /** One plain sentence: why. */
  text: string;
  /** (a) the element whose value matches the amount. */
  tag?: string;
  /** (b) the sentence that says where, with its place in the filing. */
  quote?: string;
  blockIndex?: number;
  page?: string | null;
}

export type ItemLocation = { where: Where; evidence: LocationEvidence } | { where: "unclear"; text: string };

/** One element of the income statement or its Notes, with where it sits. */
export interface LocatedLine {
  tag: string;
  label: string;
  /** This year, M$ (signed as reported). */
  valueM: number;
  where: Where;
  /** The face line it is part of (itself when on the face). */
  line: string;
}

export interface LocationIndex {
  lines: LocatedLine[];
  /** Face line labels, with where each sits: what a sentence may name. */
  faceLines: { label: string; where: Where }[];
  blocks: ContentBlock[];
}

export interface LocatableItem {
  label: string;
  category: string;
  amountM: number | null;
  unit: "billions" | "millions" | "thousands" | "units";
  quote: string;
  blockIndex: number | null;
}

const OI = "us-gaap:OperatingIncomeLoss";
const PRETAX = /:IncomeLossFromContinuingOperationsBefore\w*$/;

/** Every face income line and its Notes parts for the year ending `end`, each placed inside or below operating income. */
export function locationIndex(face: FaceSet | null | undefined, end: string, blocks: ContentBlock[] = []): LocationIndex {
  const income = face?.income;
  if (!income || !income.lines.some((l) => l.tag === OI)) return { lines: [], faceLines: [], blocks };
  const all: FaceLine[] = [...income.lines, ...(face?.incomeDetail ?? [])];
  const parentOf = new Map(all.filter((l) => l.parent).map((l) => [l.tag, l.parent!]));
  const onFace = new Map(income.lines.map((l) => [l.tag, l]));
  const iOi = income.lines.findIndex((l) => l.tag === OI);
  const iPre = income.lines.findIndex((l) => PRETAX.test(l.tag));
  // A face line with no calculation parent: its place between operating income and pre-tax income decides.
  const byOrder = (tag: string): Where | null => {
    const i = income.lines.findIndex((l) => l.tag === tag);
    if (i < 0 || parentOf.has(tag)) return null;
    return i < iOi ? "inside" : iPre > iOi && i < iPre ? "below" : null;
  };
  const place = (tag: string): { where: Where; line: string } | null => {
    let t = tag;
    let line: string | null = onFace.has(tag) ? onFace.get(tag)!.label : null;
    for (let k = 0; k < 16; k++) {
      const p = parentOf.get(t);
      if (!p) {
        const w = byOrder(t);
        return w ? { where: w, line: line ?? onFace.get(t)?.label ?? t } : null;
      }
      if (p === OI) return { where: "inside", line: line ?? onFace.get(t)?.label ?? t };
      if (PRETAX.test(p)) return { where: "below", line: line ?? onFace.get(t)?.label ?? t };
      t = p;
      // The face line nearest the element names where it is ("Interest and other, net", not pre-tax income).
      if (!line && onFace.has(t)) line = onFace.get(t)!.label;
    }
    return null;
  };
  const lines: LocatedLine[] = [];
  for (const l of all) {
    if (l.tag === OI || PRETAX.test(l.tag) || l.values[end] === undefined) continue;
    const p = place(l.tag);
    if (p) lines.push({ tag: l.tag, label: l.label, valueM: l.values[end], ...p });
  }
  const faceLines = lines.filter((l) => onFace.has(l.tag)).map((l) => ({ label: l.label, where: l.where }));
  return { lines, faceLines, blocks };
}

/** How close an amount must be to a tagged value, from the precision the item was printed in. */
const toleranceOf = (unit: LocatableItem["unit"]) => (unit === "thousands" ? 0.0006 : unit === "units" ? 1e-6 : unit === "billions" ? 50 : 0.06);

/** (a) The located elements whose value is the item's amount. */
export function structureMatches(item: LocatableItem, index: LocationIndex): LocatedLine[] {
  if (item.amountM === null || item.amountM === 0) return [];
  const a = Math.abs(item.amountM);
  const tol = toleranceOf(item.unit);
  return index.lines.filter((l) => Math.abs(Math.abs(l.valueM) - a) <= tol);
}

// ── (b) Wording ──────────────────────────────────────────────────────────────

/** Phrases for a line below operating income, and for one inside it, when the sentence names no face line. */
const BELOW_PHRASE = /\b(?:interest and other|other income|other \(income\)|other expense|other \(expense\)|non-?operating|gains? \(losses?\) on (?:equity )?investments|gains? and losses? on (?:equity )?investments|investment income|interest income|interest expense|other, net)\b/i;
const INSIDE_PHRASE = /\b(?:cost of (?:sales|revenues?|goods|products|services)|operating expenses?|research and development|selling|general and administrative|marketing|restructuring|operating income|income from operations|gross (?:margin|profit)|costs? and expenses)\b/i;
const VERB = /\b(?:included|recorded|recognized|recognised|reported|presented|classified|reflected)\s+(?:in|within|as part of|as a component of|under)\s+(?:the\s+)?(?:line item\s+)?["“”']?([^.;]{3,90})/i;
const INCLUDES = /([A-Z][A-Za-z ,()&'-]{3,70}?)\s+(?:also\s+)?includes?\s+(?:a|an|the)?\s*(?:net\s+)?\$/;

const norm = (s: string) => s.toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9()' ]+/g, " ").replace(/\s+/g, " ").trim();

/** Where a phrase points: a face line it names, else a phrase for one side; null when it names neither. */
function placeOfPhrase(phrase: string, index: LocationIndex): { where: Where; line: string | null } | null {
  const p = norm(phrase);
  const named = [...index.faceLines, ...index.lines.map((l) => ({ label: l.label, where: l.where }))].filter((f) => norm(f.label).length >= 6 && p.startsWith(norm(f.label)));
  if (named.length) {
    const best = named.sort((x, y) => norm(y.label).length - norm(x.label).length)[0];
    const line = index.lines.find((l) => l.label === best.label)?.line ?? best.label;
    return { where: best.where, line };
  }
  const below = BELOW_PHRASE.exec(phrase);
  const inside = INSIDE_PHRASE.exec(phrase);
  // The phrase that comes first is what the sentence names ("interest and other, net, offset by lower operating expenses").
  if (below && (!inside || below.index <= inside.index)) return { where: "below", line: null };
  if (inside) return { where: "inside", line: null };
  return null;
}

/** The ways an amount in M$ is written in a sentence: "$5.6 billion", "$163 million", "$16,549". */
export function amountForms(aM: number): RegExp {
  const n = (x: number, d: number) => x.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }).replace(/\./g, "\\.");
  const forms = new Set<string>();
  if (aM >= 1000) for (const d of [1, 2]) forms.add(`${n(aM / 1000, d)}\\s*billion`);
  for (const d of [0, 1]) forms.add(`${n(aM, d)}\\s*million`);
  // Figures printed in thousands ("$16,549").
  forms.add(n(aM * 1000, 0));
  return new RegExp(`\\$\\s*(?:${[...forms].join("|")})(?![\\d,]*\\d)`, "i");
}

const sentencesOf = (text: string) => text.split(/(?<=[.;])\s+(?=[A-Z(])/);

/** (b) Sentences of the filing that say where the item is reported: its own block first, then any sentence with its amount. */
export function wordingMatches(item: LocatableItem, index: LocationIndex): { where: Where; line: string | null; quote: string; blockIndex: number; page: string | null }[] {
  if (item.amountM === null || !index.blocks.length) return [];
  const amount = amountForms(Math.abs(item.amountM));
  const out: { where: Where; line: string | null; quote: string; blockIndex: number; page: string | null }[] = [];
  index.blocks.forEach((b, i) => {
    if (b.kind !== "text") return;
    const own = i === item.blockIndex;
    if (!own && !amount.test(b.text)) return;
    for (const s of sentencesOf(b.text)) {
      const m = amount.exec(s);
      // A sentence about this amount (in its own paragraph, any sentence that names the item's place).
      if (!m && !own) continue;
      const after = m ? s.slice(m.index) : s;
      const verb = VERB.exec(after);
      const inc = m ? INCLUDES.exec(s.slice(0, m.index + 1)) : null;
      const hit = (verb && placeOfPhrase(verb[1], index)) || (inc && placeOfPhrase(inc[1], index));
      if (hit) out.push({ ...hit, quote: s.trim(), blockIndex: i, page: b.page });
    }
  });
  return out;
}

// ── (c) Nature ───────────────────────────────────────────────────────────────

/** Charges that are part of operations by nature: inside operating income unless the filing says otherwise. */
const OPERATING_BY_NATURE = new Set(["restructuring", "impairment", "acquisition_costs", "inventory_writedown", "inventory_recovery", "litigation"]);
const OPERATING_TAX = /\b(?:business|operational|operating|sales|payroll|property|indirect|excise|transaction|occupancy|hotel|lodging) taxes?\b/i;

const CATEGORY_NAME: Record<string, string> = { restructuring: "a restructuring charge", impairment: "an impairment", acquisition_costs: "an acquisition cost", inventory_writedown: "an inventory charge", inventory_recovery: "an inventory item", litigation: "a litigation charge", other: "an operating tax" };

export function locateItem(item: LocatableItem, index: LocationIndex): ItemLocation {
  const s = structureMatches(item, index);
  const sides = new Set(s.map((x) => x.where));
  if (sides.size === 1) {
    const x = s.find((y) => y.tag) ?? s[0];
    const where = x.where;
    return { where, evidence: { via: "structure", line: x.line, tag: x.tag, text: `${amountText(item.amountM!)} is ${x.label === x.line ? `the line “${x.line}”` : `“${x.label}”, part of “${x.line}”`} in the filing's XBRL: ${where === "inside" ? "inside" : "below"} operating income.` } };
  }
  const w = wordingMatches(item, index);
  const wSides = new Set(w.map((x) => x.where));
  if (wSides.size === 1) {
    const x = w.find((y) => y.blockIndex === item.blockIndex) ?? w[0];
    return { where: x.where, evidence: { via: "wording", line: x.line, quote: x.quote, blockIndex: x.blockIndex, page: x.page, text: `The filing says where it is reported${x.line ? ` (“${x.line}”)` : ""}: ${x.where === "inside" ? "inside" : "below"} operating income.` } };
  }
  if (sides.size > 1 || wSides.size > 1) return { where: "unclear", text: sides.size > 1 ? `${amountText(item.amountM!)} matches lines both inside and below operating income.` : "The filing's sentences point to both sides of operating income." };
  if (OPERATING_BY_NATURE.has(item.category) || (item.category === "other" && OPERATING_TAX.test(item.label))) {
    return { where: "inside", evidence: { via: "by nature", line: null, text: `The filing does not say where it is reported; as ${CATEGORY_NAME[item.category]}, it is taken as part of operating income.` } };
  }
  return { where: "unclear", text: "The filing does not say whether it is reported inside or below operating income." };
}

const amountText = (aM: number) => `${Math.abs(aM).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} M$`;
