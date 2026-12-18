// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
"use client";

import { REVIEW_STEPS, STEPS, type TurnState } from "@/lib/swimlane";

/** Steps the desk has built so far; the rest are shown, faint. */
const BUILT = new Set<string>(["Read", "Extract", "Classify", "Calculate", "Check", "Report"]);

const GAP = 30;
const X0 = 12;
const AI_Y = 10;
const AN_Y = 27;
const W = X0 * 2 + (STEPS.length - 1) * GAP + GAP / 2;

/**
 * The landing's swimlane in miniature: numbered blue dots on the AI line, a
 * yellow analyst line with a validation point after each reviewed step (one
 * shared review after Extract and Classify), and the dot
 * of whose turn it is (blue with the AI, yellow with the analyst).
 */
export function MiniLanes({ turn, onRead }: { turn: TurnState; onRead: () => void }) {
  const stepX = (i: number) => X0 + i * GAP;
  const withAnalyst = turn.lane === "analyst";
  const dot = withAnalyst ? { x: stepX(turn.step) + GAP / 2, y: AN_Y } : { x: stepX(turn.step), y: AI_Y };
  return (
    <div className="flex items-center gap-3">
      <button type="button" onClick={onRead} title="Choose a filing" aria-label="Choose a company and filing" className="hidden rounded-sm p-0.5 hover:bg-white/5 sm:block">
        <svg viewBox={`0 0 ${W} 36`} width={W} height="36" aria-hidden="true" className="block">
          <line x1={X0 - 6} x2={W - 4} y1={AI_Y} y2={AI_Y} stroke="var(--color-ai)" strokeWidth="1.5" />
          <line x1={X0 - 6} x2={W - 4} y1={AN_Y} y2={AN_Y} stroke="var(--color-human)" strokeWidth="2" />
          {STEPS.map((s, i) => {
            const current = i === turn.step;
            return (
              <g key={s} opacity={BUILT.has(s) ? 1 : 0.3}>
                {REVIEW_STEPS.includes(i) && <rect x={stepX(i) + GAP / 2 - 3} y={(AI_Y + AN_Y) / 2 - 3} width="6" height="6" transform={`rotate(45 ${stepX(i) + GAP / 2} ${(AI_Y + AN_Y) / 2})`} fill="var(--color-night)" stroke="var(--color-human)" strokeWidth="1.5" />}
                <circle cx={stepX(i)} cy={AI_Y} r={current ? 5 : 3.5} fill="var(--color-ai)" />
              </g>
            );
          })}
          <circle className="mini-dot" style={{ transform: `translate(${dot.x}px, ${dot.y}px)` }} r="5" fill={withAnalyst ? "var(--color-human)" : "var(--color-ai)"} stroke="var(--color-night)" strokeWidth="2" />
        </svg>
      </button>
      <p className="flex items-center gap-1.5 text-[13px] leading-tight whitespace-nowrap text-white" aria-live="polite">
        <span className="font-serif text-[15px]">{STEPS[turn.step]}</span>
        <span className="text-night-mute">·</span>
        <span aria-hidden="true" className={`size-2 rounded-full ${withAnalyst ? "bg-human" : "bg-ai"}`} />
        <span className="text-white">{turn.label}</span>
      </p>
      <ol className="sr-only">
        {STEPS.map((s, i) => (
          <li key={s} aria-current={i === turn.step ? "step" : undefined}>
            {s}
            {BUILT.has(s) ? "" : " (coming next)"}
          </li>
        ))}
      </ol>
    </div>
  );
}
