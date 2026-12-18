// Step 8 — analysis confidence: how much of the analysis rests on the analyst's own decisions,
// shown next to the rating and never changing it (the rating measures the company,
// lib/report/rating.ts). Five fixed rules, each adding one point against confidence:
// 0 points → High, 1–2 → Medium, 3 or more → Low. Every rule lists what triggered it.
// Pure, unit-tested.

import type { CheckRow } from "../checks/decisions";
import type { JournalEntry } from "../journal";
import type { Rating } from "./rating";

export type ConfidenceLevel = "High" | "Medium" | "Low";
export type ConfidenceRuleKey = "individual" | "bulk" | "warnings" | "tax" | "nm";

export const INDIVIDUAL_MIN_SHARE = 0.5;
export const ACCEPTED_WARNINGS_MAX = 1;

export const CONFIDENCE_RULES: { key: ConfidenceRuleKey; label: string; rule: string }[] = [
  { key: "individual", label: "Items decided one by one", rule: `Less than ${INDIVIDUAL_MIN_SHARE * 100}% of the decided step-3 items were decided individually by the analyst → 1 point.` },
  { key: "bulk", label: "AI proposals confirmed in bulk", rule: "Any AI proposal confirmed with “Confirm all” (step-3 items, step-4 balance-sheet lines) → 1 point." },
  { key: "warnings", label: "Warnings accepted", rule: `More than ${ACCEPTED_WARNINGS_MAX} step-7 warning or failure confirmed as acceptable with a reason → 1 point.` },
  { key: "tax", label: "Tax flags", rule: "A step-7 tax check not passing (unusual effective rate, provisional tax line) or a provisional tax line in use → 1 point." },
  { key: "nm", label: "Figures not meaningful", rule: "Either rating criterion n/m (quality of earnings, ROIC by quintile) → 1 point." },
];

export const CONFIDENCE_SCALE = "0 points → High · 1–2 points → Medium · 3 or more → Low. It never changes the rating.";

export interface ConfidenceInput {
  /** Step-3 items the analyst decided, and those decided one by one (not by “Confirm all”). */
  decided: number;
  individual: number;
  /** Labels of the AI proposals confirmed in bulk. */
  bulk: string[];
  /** Step-7 warnings and failures confirmed as acceptable, with their reasons. */
  acceptedWarnings: { title: string; reason: string }[];
  /** Tax flags, in words. */
  tax: string[];
  /** Rating criteria that are n/m, with the reason. */
  nm: string[];
}

export interface ConfidenceRuleResult {
  key: ConfidenceRuleKey;
  label: string;
  rule: string;
  /** What code found ("3 of 5 items, 60%"). */
  found: string;
  point: boolean;
  /** What triggered it (labels, titles, reasons). */
  why: string[];
}

export interface Confidence {
  level: ConfidenceLevel;
  points: number;
  rules: ConfidenceRuleResult[];
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

export function confidenceFor(i: ConfidenceInput): Confidence {
  const share = i.decided ? i.individual / i.decided : null;
  const rows: Omit<ConfidenceRuleResult, "label" | "rule">[] = [
    {
      key: "individual",
      found: share === null ? "No step-3 item decided." : `${i.individual} of ${plural(i.decided, "item")} decided individually (${Math.round(share * 100)}%).`,
      point: share !== null && share < INDIVIDUAL_MIN_SHARE,
      why: [],
    },
    { key: "bulk", found: i.bulk.length ? `${plural(i.bulk.length, "proposal")} confirmed in bulk.` : "None.", point: i.bulk.length > 0, why: i.bulk },
    {
      key: "warnings",
      found: i.acceptedWarnings.length ? `${plural(i.acceptedWarnings.length, "warning")} accepted.` : "None.",
      point: i.acceptedWarnings.length > ACCEPTED_WARNINGS_MAX,
      why: i.acceptedWarnings.map((w) => `${w.title}: “${w.reason}”`),
    },
    { key: "tax", found: i.tax.length ? plural(i.tax.length, "flag") + "." : "None.", point: i.tax.length > 0, why: i.tax },
    { key: "nm", found: i.nm.length ? `${plural(i.nm.length, "figure")} n/m.` : "None.", point: i.nm.length > 0, why: i.nm },
  ];
  const rules = rows.map((r) => ({ ...r, ...CONFIDENCE_RULES.find((c) => c.key === r.key)! }));
  const points = rules.filter((r) => r.point).length;
  return { level: points === 0 ? "High" : points <= 2 ? "Medium" : "Low", points, rules };
}

/** Which entries are in force (not undone). */
const live = (journal: JournalEntry[]) => {
  const undone = new Set(journal.filter((e) => e.decision === "undo" && e.undoes).map((e) => e.undoes!));
  return journal.filter((e) => !undone.has(e.id));
};

/**
 * The input from the run: the review rows (decided, bulk), the step-4 bulk line confirmations in
 * the journal, the step-7 rows, the provisional tax line and the rating's n/m criteria.
 */
export function confidenceInput(args: {
  reviews: { label: string; decided: boolean; bulk: boolean }[];
  journal: JournalEntry[];
  checkRows: CheckRow[];
  provisionalTax: { amountM: number; accepted: boolean } | null;
  rating: Pick<Rating, "criteria">;
}): ConfidenceInput {
  const decided = args.reviews.filter((r) => r.decided);
  const lineBulk = live(args.journal).filter((e) => e.tool === "4-reformulate" && e.decision === "map_line_bulk");
  // A step-4 reset withdraws the bulk confirmations before it.
  const lastReset = live(args.journal).filter((e) => e.tool === "4-reformulate" && e.decision === "reset_step").pop();
  const lines = lineBulk.filter((e) => !lastReset || e.at > lastReset.at).flatMap((e) => (e.mappings?.length ? e.mappings.map(() => e.itemLabel) : [e.itemLabel]));
  const accepted = args.checkRows.filter((r) => r.check.status !== "pass" && r.decision === "confirmed" && !r.stale);
  const tax = [
    ...args.checkRows.filter((r) => r.check.area === "tax" && r.check.status !== "pass").map((r) => `${r.check.title}: ${r.check.explanation}`),
    ...(args.provisionalTax && !args.checkRows.some((r) => r.check.id === "tax.provisional" && r.check.status !== "pass") ? [`Provisional tax line of ${args.provisionalTax.amountM.toFixed(1)} M$ in use.`] : []),
  ];
  const nm = args.rating.criteria.filter((c) => c.nm).map((c) => `${c.name}: ${c.nm}`);
  return {
    decided: decided.length,
    individual: decided.filter((x) => !x.bulk).length,
    bulk: [...decided.filter((x) => x.bulk).map((x) => `Step 3: ${x.label}`), ...lines.map((l) => `Step 4: ${l}`)],
    acceptedWarnings: accepted.map((x) => ({ title: x.check.title, reason: x.entry?.reason ?? "" })),
    tax,
    nm,
  };
}
