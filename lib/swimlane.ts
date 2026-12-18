// The AI / Analyst swimlane (workflow-diagram style), shared by the
// landing scene and the desk's top bar. Pure geometry and state, tested:
// the AI line runs the steps; after each step, at a validation point, the
// work drops to the analyst line, then comes back.

import type { ToolId } from "./workflow";

export const STEPS = ["Read", "Extract", "Classify", "Calculate", "Compare", "Check", "Report"] as const;
export type Step = (typeof STEPS)[number];

/**
 * What the analyst does at the validation point after each step (2–3 words,
 * one or two lines); null where the AI goes straight on: Extract and
 * Classify share one review, after Classify.
 */
export const ANALYST_ACTIONS: (string[] | null)[] = [
  ["confirm", "filing"],
  null,
  ["review", "items"],
  ["check adjustments", "& WACC"],
  ["pick", "peers"],
  ["confirm", "checks"],
  ["sign off"],
];

/** The steps followed by a validation point, in order. */
export const REVIEW_STEPS = ANALYST_ACTIONS.flatMap((a, i) => (a ? [i] : []));
const actionAt = (k: number) => ANALYST_ACTIONS[REVIEW_STEPS[k]]!;

/** Which desk tool each step stands for (Calculate covers reformulation and ROIC). */
export const STEP_TOOLS: Record<Step, ToolId[]> = {
  Read: ["1"],
  Extract: ["2"],
  Classify: ["3"],
  Calculate: ["4", "5"],
  Compare: ["6"],
  Check: ["7"],
  Report: ["8"],
};

export const stepOfTool = (tool: ToolId): number => STEPS.findIndex((s) => STEP_TOOLS[s].includes(tool));

export interface Pt {
  x: number;
  y: number;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Lanes {
  orientation: "horizontal" | "vertical";
  width: number;
  height: number;
  /** Numbered dot of each step on the AI line. */
  steps: Pt[];
  /** Validation point after each step in REVIEW_STEPS: a diamond between the lines… */
  diamonds: Pt[];
  /** …and a dot on the analyst line. */
  analyst: Pt[];
  /** Where each step word and each analyst label is drawn (text anchor point + its estimated box). */
  stepLabels: { at: Pt; anchor: "middle" | "end"; box: Box }[];
  analystLabels: { at: Pt; anchor: "middle" | "start"; box: Box }[];
  /** The two lines: AI (blue) and Analyst (yellow). */
  aiLine: [Pt, Pt];
  analystLine: [Pt, Pt];
  stepFont: number;
  labelFont: number;
}

/** A label's width from its longest line (Newsreader / Plex ≈ 0.55 em per character). */
export const textWidth = (lines: string[], font: number) => Math.max(...lines.map((l) => l.length)) * font * 0.55;

/**
 * Horizontal: AI line on top, Analyst line below (projector, laptop).
 * Vertical: AI column on the left, Analyst on the right, steps top to bottom (phones).
 */
export function layoutLanes(orientation: Lanes["orientation"]): Lanes {
  const n = STEPS.length;
  if (orientation === "horizontal") {
    const width = 1200;
    const height = 330;
    const left = 120;
    const slot = (width - left - 20) / n;
    const aiY = 120;
    const anY = 230;
    const stepFont = 26;
    const labelFont = 15;
    const steps = Array.from({ length: n }, (_, i) => ({ x: left + i * slot, y: aiY }));
    const diamonds = REVIEW_STEPS.map((i) => ({ x: steps[i].x + slot / 2, y: (aiY + anY) / 2 }));
    const analyst = diamonds.map((d) => ({ x: d.x, y: anY }));
    const stepLabels = steps.map((s, i) => {
      const w = textWidth([STEPS[i]], stepFont);
      return { at: { x: s.x, y: aiY - 22 }, anchor: "middle" as const, box: { x: s.x - w / 2, y: aiY - 22 - stepFont, w, h: stepFont } };
    });
    const analystLabels = analyst.map((a, k) => {
      const lines = actionAt(k);
      const w = textWidth(lines, labelFont);
      return { at: { x: a.x, y: anY + 30 }, anchor: "middle" as const, box: { x: a.x - w / 2, y: anY + 30 - labelFont, w, h: lines.length * labelFont * 1.25 } };
    });
    return {
      orientation,
      width,
      height,
      steps,
      diamonds,
      analyst,
      stepLabels,
      analystLabels,
      aiLine: [{ x: left - 40, y: aiY }, { x: width - 20, y: aiY }],
      analystLine: [{ x: left - 40, y: anY }, { x: width - 20, y: anY }],
      stepFont,
      labelFont,
    };
  }
  const width = 440;
  const height = 740;
  const top = 70;
  const slot = (height - top - 30) / n;
  const aiX = 140;
  const anX = 265;
  const stepFont = 24;
  const labelFont = 16;
  const steps = Array.from({ length: n }, (_, i) => ({ x: aiX, y: top + i * slot }));
  const diamonds = REVIEW_STEPS.map((i) => ({ x: (aiX + anX) / 2, y: steps[i].y + slot / 2 }));
  const analyst = diamonds.map((d) => ({ x: anX, y: d.y }));
  const stepLabels = steps.map((s, i) => {
    const w = textWidth([STEPS[i]], stepFont);
    return { at: { x: aiX - 16, y: s.y + stepFont * 0.35 }, anchor: "end" as const, box: { x: aiX - 16 - w, y: s.y - stepFont * 0.65, w, h: stepFont } };
  });
  const analystLabels = analyst.map((a, k) => {
    const lines = actionAt(k);
    const w = textWidth(lines, labelFont);
    return { at: { x: anX + 14, y: a.y + labelFont * 0.35 }, anchor: "start" as const, box: { x: anX + 14, y: a.y - labelFont * 0.65, w, h: lines.length * labelFont * 1.25 } };
  });
  return {
    orientation,
    width,
    height,
    steps,
    diamonds,
    analyst,
    stepLabels,
    analystLabels,
    aiLine: [{ x: aiX, y: top - 30 }, { x: aiX, y: height - 20 }],
    analystLine: [{ x: anX, y: top - 30 }, { x: anX, y: height - 20 }],
    stepFont,
    labelFont,
  };
}

const overlap = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Pairs of labels whose boxes overlap (should be none). */
export function labelOverlaps(l: Lanes): [number, number][] {
  const boxes = [...l.stepLabels.map((s) => s.box), ...l.analystLabels.map((s) => s.box)];
  const out: [number, number][] = [];
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) if (overlap(boxes[i], boxes[j])) out.push([i, j]);
  return out;
}

export interface DotPath {
  xs: number[];
  ys: number[];
  /** Keyframe times in [0, 1], one per waypoint. */
  times: number[];
  /** The dot's colour at each waypoint: blue on the AI line, yellow with the analyst. */
  colors: ("ai" | "human")[];
  /** When the dot sits with analyst k: [arrive, leave] in [0, 1]. */
  analystWindows: [number, number][];
}

// Relative time of each move: along the line, down to the analyst, a pause, back up.
const W_TRAVEL = 1;
const W_DROP = 0.8;
const W_DWELL = 0.8;
const W_RETURN = 0.6;

/** The dot's loop: step 0 → validation 0 → analyst 0 → back → step 1 → step 2 (no review between) → … → sign off. */
export function dotPath(l: Lanes): DotPath {
  const h = l.orientation === "horizontal";
  const onAi = (d: Pt) => (h ? { x: d.x, y: l.steps[0].y } : { x: l.steps[0].x, y: d.y });
  const pts: Pt[] = [l.steps[0]];
  const colors: DotPath["colors"] = ["ai"];
  const weights: number[] = [0];
  const marks: { arrive: number; leave: number }[] = [];
  l.steps.forEach((_, i) => {
    const k = REVIEW_STEPS.indexOf(i);
    if (k >= 0) {
      const top = onAi(l.diamonds[k]);
      pts.push(top, l.analyst[k], l.analyst[k], top);
      colors.push("ai", "human", "human", "ai");
      weights.push(W_TRAVEL / 2, W_DROP, W_DWELL, W_RETURN);
      marks.push({ arrive: pts.length - 3, leave: pts.length - 2 });
    }
    if (i + 1 < l.steps.length) {
      pts.push(l.steps[i + 1]);
      colors.push("ai");
      weights.push(k >= 0 ? W_TRAVEL / 2 : W_TRAVEL);
    }
  });
  const total = weights.reduce((a, b) => a + b, 0);
  let acc = 0;
  const times = weights.map((w) => (acc += w) / total);
  return {
    xs: pts.map((p) => p.x),
    ys: pts.map((p) => p.y),
    times,
    colors,
    analystWindows: marks.map((m) => [times[m.arrive], times[m.leave]] as [number, number]),
  };
}

/** Seconds for one loop of the landing animation. */
export const LOOP_SECONDS = 8;

export type Turn = "choose" | "ready" | "ai" | "analyst" | "done";

export interface TurnState {
  turn: Turn;
  /** Index into STEPS of the current step. */
  step: number;
  /** Line the dot sits on. */
  lane: "ai" | "analyst";
  label: string;
}

/**
 * Whose turn it is on the desk, from the run state: the AI while it reads,
 * then while it classifies what it read; the analyst while items wait for
 * the one review of both parts (after Classify); then step 4.
 */
export function deskTurn(s: {
  filingOpen: boolean;
  ready: boolean;
  reading: boolean;
  classifying: boolean;
  items: number;
  /** Items not rejected that have no classification yet. */
  pending: number;
  /** Items whose review is not finished (either part undecided). */
  open: number;
  /** Every item decided and at least one accepted. */
  unlocked: boolean;
  /** Step 4 open on the desk, or confirmed. */
  step4?: "open" | "confirmed";
  /** Step 5 (ROIC vs cost of capital) open on the desk, or confirmed. */
  step5?: "open" | "confirmed";
  /** Step 6 (peer benchmark, optional) open on the desk, or confirmed. */
  step6?: "open" | "confirmed";
  /** Step 7 (consistency checks) open on the desk, or confirmed. */
  step7?: "open" | "confirmed";
  /** Step 8 (rating & report) open on the desk, or signed off (and not stale). */
  step8?: "open" | "signed";
}): TurnState {
  const extract = STEPS.indexOf("Extract");
  const classify = STEPS.indexOf("Classify");
  if (!s.filingOpen) return { turn: "choose", step: 0, lane: "analyst", label: "Choose a filing" };
  if (s.reading) return { turn: "ai", step: extract, lane: "ai", label: "AI is reading" };
  if (s.classifying) return { turn: "ai", step: classify, lane: "ai", label: "AI is classifying" };
  if (s.items > 0 && s.pending > 0) return { turn: "ready", step: classify, lane: "ai", label: "Ready to classify" };
  if (s.items > 0 && s.open > 0) return { turn: "analyst", step: classify, lane: "analyst", label: "Your turn" };
  if (s.unlocked && s.step4 === "confirmed" && s.step7 === "confirmed" && s.step8 === "signed") return { turn: "done", step: STEPS.indexOf("Report"), lane: "ai", label: "Signed off" };
  if (s.unlocked && s.step4 === "confirmed" && s.step7 === "confirmed" && s.step8 === "open") return { turn: "analyst", step: STEPS.indexOf("Report"), lane: "analyst", label: "Sign off" };
  if (s.unlocked && s.step4 === "confirmed" && s.step6 === "open") return { turn: "analyst", step: STEPS.indexOf("Compare"), lane: "analyst", label: "Pick peers" };
  if (s.unlocked && s.step4 === "confirmed" && s.step7 === "confirmed") return { turn: "done", step: STEPS.indexOf("Check"), lane: "ai", label: "Checks confirmed" };
  if (s.unlocked && s.step4 === "confirmed" && s.step7 === "open") return { turn: "analyst", step: STEPS.indexOf("Check"), lane: "analyst", label: "Confirm checks" };
  if (s.unlocked && s.step4 === "confirmed" && s.step5 === "confirmed" && s.step6 === "confirmed") return { turn: "done", step: STEPS.indexOf("Compare"), lane: "ai", label: "Peers confirmed" };
  if (s.unlocked && s.step4 === "confirmed" && s.step5 === "confirmed") return { turn: "done", step: STEPS.indexOf("Calculate"), lane: "ai", label: "Steps 6 and 7 unlocked" };
  if (s.unlocked && s.step4 === "confirmed" && s.step5 === "open") return { turn: "analyst", step: STEPS.indexOf("Calculate"), lane: "analyst", label: "Check adjustments & WACC" };
  if (s.unlocked && s.step4 === "confirmed") return { turn: "done", step: STEPS.indexOf("Calculate"), lane: "ai", label: "Step 5 unlocked" };
  if (s.unlocked && s.step4 === "open") return { turn: "analyst", step: STEPS.indexOf("Calculate"), lane: "analyst", label: "Check adjustments & WACC" };
  if (s.unlocked) return { turn: "ready", step: STEPS.indexOf("Calculate"), lane: "ai", label: "Step 4 unlocked" };
  if (s.items > 0) return { turn: "done", step: classify, lane: "analyst", label: "All decided" };
  return { turn: "ready", step: extract, lane: "ai", label: s.ready ? "Ready to read" : "Opening the filing" };
}

const pct = (t: number) => `${(t * 100).toFixed(3)}%`;

/**
 * The landing loop as CSS keyframes (CSS honours the percentages exactly):
 * the work dot's path, the yellow cover switched on at each hand-off, and
 * each analyst point lit while the work is there. Names are suffixed by
 * orientation so both diagrams can share a page.
 */
export function loopKeyframes(l: Lanes, p: DotPath): string {
  const id = l.orientation === "horizontal" ? "h" : "v";
  const e = 0.003;
  const move = p.times.map((t, i) => `${pct(t)}{transform:translate(${p.xs[i]}px,${p.ys[i]}px)}`).join("");
  const cover: string[] = [`0%{opacity:0}`];
  p.analystWindows.forEach(([a, b]) => cover.push(`${pct(a - e)}{opacity:0}`, `${pct(a)}{opacity:1}`, `${pct(b)}{opacity:1}`, `${pct(Math.min(1, b + e))}{opacity:0}`));
  cover.push(`100%{opacity:0}`);
  const lit = p.analystWindows
    .map(
      ([a, b], k) =>
        `@keyframes lane-${id}-lit-${k}{0%,${pct(Math.max(0, a - e))}{opacity:0}${pct(a)},${pct(b)}{opacity:1}${pct(Math.min(1, b + 0.03))},100%{opacity:0}}` +
        `@keyframes lane-${id}-label-${k}{0%,${pct(Math.max(0, a - e))}{fill:var(--color-muted)}${pct(a)},${pct(b)}{fill:var(--color-ink)}${pct(Math.min(1, b + 0.03))},100%{fill:var(--color-muted)}}`,
    )
    .join("");
  return `@keyframes lane-${id}-move{${move}}@keyframes lane-${id}-cover{${cover.join("")}}${lit}`;
}
