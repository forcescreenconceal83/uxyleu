// Step 7 — consistency checks (CLAUDE.md §3, tool 7): one result per check,
// with its figures, where to look and how to fix it. Pure types.

import type { ToolId } from "../workflow";

export type CheckStatus = "pass" | "warn" | "fail";

export type CheckArea = "balance" | "income" | "units" | "signs" | "sources" | "yoy" | "tax" | "return" | "fit";

export const AREA_LABEL: Record<CheckArea, string> = {
  balance: "Balance sheet",
  income: "Income statement",
  units: "Units and scale",
  signs: "Signs",
  sources: "Sources",
  yoy: "Year over year",
  tax: "Tax",
  return: "Return",
  fit: "Applicability",
};

export const AREAS = Object.keys(AREA_LABEL) as CheckArea[];

export interface CheckFigure {
  label: string;
  /** In M$ (shown at one decimal); null when the figure is text. */
  valueM: number | null;
  text?: string;
  /** "4,681,507,000 USD → 4,681.5 M$", when the figure comes from the filing. */
  conversion?: string;
}

/** Where the figures come from: a page of the 10-K, an XBRL fact, or a step of the desk. */
export interface CheckSource {
  kind: "page" | "xbrl" | "step";
  label: string;
  page?: string | null;
  blockIndex?: number | null;
  sectionId?: string | null;
  quote?: string;
  tag?: string;
  accession?: string;
  step?: ToolId;
}

export interface Check {
  id: string;
  area: CheckArea;
  title: string;
  status: CheckStatus;
  /** Plain English, generated from the figures. */
  explanation: string;
  figures: CheckFigure[];
  sources: CheckSource[];
  /** How to fix it, and the step that does. */
  fix: { text: string; step?: ToolId };
}
