// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
// Step 6 basic mode: two placement rules used only when no analyst decision exists (docs/decisions.md,
// "Step 6: basic-mode placement rules"). Step 4 (economic mode) does not use them.
// 1. A lease liability that is not a line of its own goes where the filing's own XBRL says it is
//    (us-gaap:*LeaseLiability*StatementOfFinancialPositionExtensibleList) and is carved out of that line:
//    into net debt when the line is operating; when it is already financial (debt), net debt does not
//    change and an operating lease stays counted for the ASC 842 interest. No location: unchanged.
// 2. A generic "Other liabilities" line no word rule decides is operating, like step 4's section
//    default (Mauboussin & Callahan, 2022); a debt-like word in its tag or label already makes it financing.
// Pure, unit-tested.

import type { MappedLine, MappingChoice } from "../finance/mapping";
import type { LeaseLocation } from "../finance/printedLines";
import type { PeriodResult, Reformulation } from "../finance/reformulation";
import { SECTIONS, type Side } from "../finance/tags";
import { ruleProposal, tagWords, type LineProposal, type OpenLine } from "../reformulate/lineProposals";

const m1 = (n: number) => `${n < 0 ? "−" : ""}${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`;

const LIABILITIES = new Set(["cl", "ncl"]);
/** The nested lease lines (tags.ts) and their us-gaap element. */
const LEASE_LINES = new Map(SECTIONS.flatMap((s) => s.lines.filter((l) => l.nestable && /^(?:op|fin)Lease/.test(l.key)).map((l) => [l.key, l.tags[0]] as const)));

const GENERIC_OTHER_TAGS = new Set(["OtherLiabilities", "OtherLiabilitiesNoncurrent", "OtherLiabilitiesCurrent"]);
const GENERIC_OTHER_LABEL = /^other (?:long-term |non-?current |current )?liabilities$/i;

export const OTHER_LIABILITIES_REASON = "generic “other liabilities” → operating (Mauboussin & Callahan, 2022; step 4's section default)";

/** Rule 2: a generic "Other liabilities" line with no word rule → operating. */
export function otherLiabilitiesRule(o: OpenLine): LineProposal | null {
  if (o.kind !== "side" || !LIABILITIES.has(o.section) || ruleProposal(o)) return null;
  const local = o.tag?.replace(/^us-gaap:/, "") ?? "";
  const generic = (o.tag?.startsWith("us-gaap:") && GENERIC_OTHER_TAGS.has(local)) || GENERIC_OTHER_LABEL.test(o.label.trim()) || GENERIC_OTHER_LABEL.test(tagWords(o.tag).replace(/ (?:noncurrent|current)$/, ""));
  if (!generic) return null;
  return { key: o.key, choice: { kind: "side", period: o.period, section: o.section, line: o.lineKey, side: "operating" }, by: "rule", side: "operating", reason: OTHER_LIABILITIES_REASON, needsConfirm: false };
}

/** The element a line stands for: its face element, else its XBRL tag (no prefix). */
const elementOf = (l: MappedLine) => (l.face?.tag ?? l.source?.tag ?? "").replace(/^[\w-]+:/, "");

export interface LeasePlacement {
  choice: MappingChoice;
  period: PeriodResult["period"];
  label: string;
  valueM: number;
  into: string;
  side: Side;
}

/**
 * Rule 1: one container choice per nested lease line the filing locates, on a reformulation where the
 * line proposals already apply (a face line with no standard tag has a side only then). A filing that
 * tags the location on its current year only (AMD) places its prior-year column, printed on the same
 * balance sheet, the same way.
 */
export function leasePlacements(r: Reformulation, locations: LeaseLocation[]): LeasePlacement[] {
  const out: LeasePlacement[] = [];
  for (const p of [r.current, r.prior]) {
    if (!p) continue;
    for (const s of p.statements.sections) {
      if (!LIABILITIES.has(s.key)) continue;
      for (const l of s.lines) {
        const element = LEASE_LINES.get(l.key);
        // Nested only: a lease line of its own on the face has nothing to place.
        if (!element || (l.status !== "carved" && !(l.status === "needs_mapping" && !l.face))) continue;
        const loc = locations.find((x) => x.element === element && x.end === p.end) ?? locations.find((x) => x.element === element);
        if (!loc || loc.located.length !== 1) continue;
        const target = s.lines.find((t) => t !== l && !LEASE_LINES.has(t.key) && elementOf(t) === loc.located[0]);
        const side = target?.side;
        if (!target || !side) continue;
        // The line as printed (before any carve-out) must be able to hold the amount.
        const printedM = target.valueM + (target.carvedOut ?? []).reduce((a, c) => a + c.valueM, 0);
        if (printedM + 1e-9 < l.valueM) continue;
        out.push({ choice: { kind: "container", period: p.period, section: s.key, line: l.key, container: target.key, by: "rule" }, period: p.period, label: l.label, valueM: l.valueM, into: target.label, side });
      }
    }
  }
  return out;
}

/** The drawer's line for a placement. */
export const placementNote = (x: LeasePlacement) =>
  x.side === "operating"
    ? `${x.label} ${m1(x.valueM)} M$ carved out of ${x.into} into net debt: the filing's XBRL locates it there.`
    : `${x.label} ${m1(x.valueM)} M$ is inside ${x.into}, already in net debt: the filing's XBRL locates it there; shown on its own line, net debt unchanged.`;
