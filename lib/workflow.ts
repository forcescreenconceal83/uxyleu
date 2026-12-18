// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
// Single source of truth for the analysis workflow (landing diagram + desk rail).

export type ToolId = "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "E";

export interface WorkflowTool {
  id: ToolId;
  name: string;
  short: string;
  core: boolean;
  machine: string;
  human: string;
}

export const WORKFLOW: WorkflowTool[] = [
  {
    id: "1",
    name: "Company & peers",
    short: "Company",
    core: true,
    machine: "Ticker → CIK → 10-K filings; fetches XBRL facts and the filing document.",
    human: "Confirm company, fiscal year and peer group.",
  },
  {
    id: "2",
    name: "Footnote extractor",
    short: "Extract",
    core: true,
    machine:
      "Reads MD&A, cash flow statement and notes; extracts unusual items with amount, units, page and exact quote.",
    human: "Accept or reject each item; edit amounts.",
  },
  {
    id: "3",
    name: "Classifier",
    short: "Classify",
    core: true,
    machine:
      "Labels items operating / non-operating, recurring / non-recurring, with a confidence score and rationale.",
    human: "Resolve the low-confidence “To decide” queue.",
  },
  {
    id: "4",
    name: "NOPAT & net operating assets",
    short: "Reformulate",
    core: true,
    machine: "Deterministic code applies adjustments and reformulates the statements.",
    human: "Edit any adjustment, with a mandatory justification.",
  },
  {
    id: "5",
    name: "ROIC vs cost of capital",
    short: "ROIC",
    core: true,
    machine: "Computes NOPAT margin, turnover, ROIC, spread, leverage and economic earnings.",
    human: "Validate WACC and interest-rate assumptions.",
  },
  {
    id: "6",
    name: "Peer benchmark",
    short: "Peers",
    core: false,
    machine: "Same metrics for peers; reported vs economic earnings chart.",
    human: "Exclude non-comparable peers.",
  },
  {
    id: "7",
    name: "Consistency checks",
    short: "Checks",
    core: false,
    machine: "Checks totals, signs, balance-sheet tie-outs and units; flags anomalies.",
    human: "Confirm or correct each flag.",
  },
  {
    id: "8",
    name: "Rating & report",
    short: "Report",
    core: true,
    machine: "Rule-based rating and a memo citing every source, with the validation journal.",
    human: "Sign off before PDF export.",
  },
  {
    id: "E",
    name: "Evaluation — Man + Machine",
    short: "Evaluate",
    core: false,
    machine:
      "Scores reported vs AI alone vs AI + human on a hand-labelled test set, per prompt version.",
    human: "The group maintains the labelled test set.",
  },
];
