// The face statements (lib/filing/faceStatements.ts) cut into step 4's
// sections (docs/decisions.md, "Face statements from the filing's structure").
// A face line belongs to the section its calculation ancestry leads to: a child
// of current assets is a current asset, the other children of total assets are
// non-current, and so on; without a calculation link, its place between the
// printed subtotals decides. Only the direct parts of a section count: a line
// whose calculation parent is another line on the face is inside that line.
// Values carry the sign of their weights up to the section total. Pure, tested.

import type { FaceLine, FaceStatement } from "../filing/faceStatements";
import type { SectionKey } from "./tags";

export interface FaceSectionLine {
  line: FaceLine;
  /** Signed value for this period, as it adds into the section total (M$). */
  valueM: number;
  /** The calculation parent's printed label, when it is on the face. */
  parentLabel: string | null;
}

const TOTAL: Record<string, string[]> = {
  ca: ["us-gaap:AssetsCurrent"],
  nca: ["us-gaap:AssetsNoncurrent"],
  assets: ["us-gaap:Assets"],
  cl: ["us-gaap:LiabilitiesCurrent"],
  ncl: ["us-gaap:LiabilitiesNoncurrent"],
  liabilities: ["us-gaap:Liabilities"],
  le: ["us-gaap:LiabilitiesAndStockholdersEquity", "us-gaap:LiabilitiesAndPartnersCapital"],
};
const ALL_TOTALS = new Set(Object.values(TOTAL).flat());

/** Equity, redeemable shares and the commitments caption: not operating or debt lines (equity is read from its own tag). */
export const isEquityLine = (tag: string, label: string) =>
  /:(?:StockholdersEquity\w*|PartnersCapital\w*|MembersEquity\w*|CommonStock\w*|PreferredStock\w*|AdditionalPaidInCapital\w*|RetainedEarnings\w*|TreasuryStock\w*|AccumulatedOtherComprehensive\w*|MinorityInterest\w*|TemporaryEquity\w*|CommitmentsAndContingencies|RedeemableNoncontrollingInterest\w*)$/.test(tag) ||
  /\b(?:shareholders'?|stockholders'?) equity\b|\bpaid-in capital\b|\bretained (?:earnings|deficit)\b|\btreasury stock\b|\bcommitments and contingencies\b/i.test(label);

/** Each balance-sheet section's direct lines for one period end, with their signed values. */
export function faceSections(stmt: FaceStatement, end: string): Partial<Record<SectionKey, FaceSectionLine[]>> {
  // A line with nothing this year (a 0 or a dash) is not a line of that year's balance sheet.
  const lines = stmt.lines.filter((l) => l.values[end] !== undefined && (l.values[end] !== 0 || ALL_TOTALS.has(l.tag)));
  const byTag = new Map(lines.map((l) => [l.tag, l]));
  const parentOf = new Map(stmt.lines.filter((l) => l.parent).map((l) => [l.tag, { parent: l.parent!, weight: l.weight }]));
  const hasCalc = parentOf.size > 0;
  // The chain of calculation ancestors, with the product of weights down to each.
  const chain = (tag: string) => {
    const out: { tag: string; weight: number }[] = [];
    let w = 1;
    let t = tag;
    for (let i = 0; i < 12; i++) {
      const p = parentOf.get(t);
      if (!p) break;
      w *= p.weight;
      out.push({ tag: p.parent, weight: w });
      t = p.parent;
    }
    return out;
  };
  const isTotal = (tag: string) => ALL_TOTALS.has(tag);
  const sectionOf = (l: FaceLine): { key: SectionKey; weight: number } | null => {
    const c = chain(l.tag);
    const hit = (k: keyof typeof TOTAL) => c.find((x) => TOTAL[k].includes(x.tag));
    const ca = hit("ca");
    if (ca) return { key: "ca", weight: ca.weight };
    const cl = hit("cl");
    if (cl) return { key: "cl", weight: cl.weight };
    const nca = hit("nca");
    if (nca) return { key: "nca", weight: nca.weight };
    const ncl = hit("ncl");
    if (ncl) return { key: "ncl", weight: ncl.weight };
    const a = hit("assets");
    if (a) return { key: "nca", weight: a.weight };
    const li = hit("liabilities") ?? hit("le");
    if (li) return { key: "ncl", weight: li.weight };
    return null;
  };
  // Without a calculation link: the place between the printed subtotals.
  const pos = (tags: string[]) => lines.findIndex((l) => tags.includes(l.tag));
  const iCa = pos(TOTAL.ca);
  const iA = pos(TOTAL.assets);
  const iCl = pos(TOTAL.cl);
  const iL = pos(TOTAL.liabilities);
  const byPlace = (i: number): SectionKey | null => (iCa >= 0 && i < iCa ? "ca" : iA >= 0 && i < iA ? "nca" : iCl >= 0 && i > iA && i < iCl ? "cl" : iCl >= 0 && i > iCl && (iL < 0 || i < iL) ? "ncl" : null);

  const out: Partial<Record<SectionKey, FaceSectionLine[]>> = {};
  lines.forEach((l, i) => {
    if (isTotal(l.tag) || isEquityLine(l.tag, l.label)) return;
    const p = parentOf.get(l.tag);
    // A part of another face line (not of a section total) is already inside that line.
    if (p && byTag.has(p.parent) && !isTotal(p.parent)) return;
    const s = hasCalc && p ? sectionOf(l) : null;
    const key = s?.key ?? (!p ? byPlace(i) : null);
    if (!key) return;
    (out[key] ??= []).push({ line: l, valueM: (s?.weight ?? 1) * l.values[end], parentLabel: p ? (byTag.get(p.parent)?.label ?? null) : null });
  });
  return out;
}

const PRETAX = ["us-gaap:IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest", "us-gaap:IncomeLossFromContinuingOperationsBeforeIncomeTaxesMinorityInterestAndIncomeLossFromEquityMethodInvestments", "us-gaap:IncomeLossFromContinuingOperationsBeforeIncomeTaxesDomesticAndForeign"];

/** The lines between operating income and pre-tax income: the direct parts of pre-tax income other than operating income, signed as they add. Null when the structure does not show it. */
export function faceNonop(stmt: FaceStatement, end: string): FaceSectionLine[] | null {
  const lines = stmt.lines.filter((l) => l.values[end] !== undefined);
  const pretax = lines.find((l) => PRETAX.includes(l.tag));
  if (!pretax || !lines.some((l) => l.tag === "us-gaap:OperatingIncomeLoss" && l.parent === pretax.tag)) return null;
  return lines.filter((l) => l.parent === pretax.tag && l.tag !== "us-gaap:OperatingIncomeLoss").map((l) => ({ line: l, valueM: l.weight * l.values[end], parentLabel: pretax.label }));
}
