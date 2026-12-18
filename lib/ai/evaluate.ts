// Compare extracted items with the group's hand-checked reference items.
// Amount agreement (same figure) and source agreement (same printed page as
// the reference) are counted separately: an item can carry the right number
// from a different place in the filing. Pure, unit-tested.

import { pageRef } from "../filing/exhibits";
import type { ReferenceItem } from "../reference/nvda-fy2015";
import type { ExtractedItem } from "./verify";

export const AMOUNT_TOLERANCE_M = 0.15;

export interface FoundMatch {
  reference: ReferenceItem;
  item: ExtractedItem;
  /** The item's primary source is the reference's printed page. */
  sourceAgree: boolean;
  /** Primary source differs, but the reference page is among the item's "also on" locations. */
  refSourceAlsoListed: boolean;
  aiSource: string;
  refSource: string;
  verdict: string;
}

export interface Comparison {
  found: FoundMatch[];
  missed: ReferenceItem[];
  extra: ExtractedItem[];
  summary: { references: number; amountAgreement: number; sourceAgreement: number; missed: number; extra: number };
}

/** "MD&A p.40", "Note 12 p.76", "Cash flows p.51". */
export function sourceLabel(sectionId: string | null, page: string | number | null): string {
  const where =
    sectionId === "item-7"
      ? "MD&A"
      : sectionId === "stmt-cash-flows"
        ? "Cash flows"
        : sectionId?.startsWith("note-")
          ? `Note ${sectionId.slice(5)}`
          : sectionId?.startsWith("stmt-")
            ? "Statement"
            : "Filing";
  return `${where} ${pageRef(page === null ? null : String(page))}`;
}

const refLabel = (ref: ReferenceItem) => `${ref.where === "Cash flow" ? "Cash flows" : ref.where} p.${ref.page}`;

export function compareWithReference(items: ExtractedItem[], reference: ReferenceItem[]): Comparison {
  const pool = items.filter((i) => i.status !== "rejected" && i.amountM !== null);
  const used = new Set<string>();
  const found: FoundMatch[] = [];
  const missed: ReferenceItem[] = [];

  for (const ref of reference) {
    const page = String(ref.page);
    const accepted = new Set([page, ...(ref.alternatePages ?? []).map(String)]);
    const candidates = pool
      .filter((i) => !used.has(i.id) && Math.abs((i.amountM ?? 0) - ref.amount) <= AMOUNT_TOLERANCE_M)
      .sort((a, b) => Number(accepted.has(b.page ?? "")) - Number(accepted.has(a.page ?? "")));
    const item = candidates[0];
    if (!item) {
      missed.push(ref);
      continue;
    }
    used.add(item.id);
    const sourceAgree = accepted.has(item.page ?? "");
    const refSourceAlsoListed = !sourceAgree && item.alsoFound.some((s) => s.page === page);
    const aiSource = sourceLabel(item.sectionId, item.page);
    const refSource = refLabel(ref);
    const verdict = sourceAgree
      ? "found · same source"
      : `found · different source (${aiSource} vs ${refSource})${refSourceAlsoListed ? " · reference source listed as “also on”" : ""}`;
    found.push({ reference: ref, item, sourceAgree, refSourceAlsoListed, aiSource, refSource, verdict });
  }

  const extra = pool.filter((i) => !used.has(i.id));
  return {
    found,
    missed,
    extra,
    summary: {
      references: reference.length,
      amountAgreement: found.length,
      sourceAgreement: found.filter((f) => f.sourceAgree).length,
      missed: missed.length,
      extra: extra.length,
    },
  };
}
