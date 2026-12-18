"use client";

import { useReducedMotion } from "motion/react";
import { Reveal } from "@/components/motion/Reveal";
import { ANALYST_ACTIONS, LOOP_SECONDS, REVIEW_STEPS, STEPS, dotPath, layoutLanes, loopKeyframes, type Lanes } from "@/lib/swimlane";

const DIAMOND = 13;
const loop = (name: string, timing = "ease-out") => ({ animation: `${name} ${LOOP_SECONDS}s ${timing} infinite` });

// The loop runs on CSS keyframes generated from lib/swimlane.ts (exact
// timing): the work moves along the blue AI line, turns yellow when it
// reaches the analyst, and each analyst point lights while the work is there.
function Diagram({ orientation, still }: { orientation: Lanes["orientation"]; still: boolean }) {
  const l = layoutLanes(orientation);
  const path = dotPath(l);
  const h = orientation === "horizontal";
  const id = h ? "h" : "v";

  return (
    <svg viewBox={`0 0 ${l.width} ${l.height}`} className="h-auto w-full" role="img" aria-labelledby={`lanes-${orientation}`}>
      <title id={`lanes-${orientation}`}>
        {`The AI line runs ${STEPS.join(", ")}. At each validation point the analyst accepts or adjusts: ${REVIEW_STEPS.map((i) => `${ANALYST_ACTIONS[i]!.join(" ")} (after ${STEPS[i]})`).join(", ")}.`}
      </title>
      {!still && <style>{loopKeyframes(l, path)}</style>}

      {/* The two lines: the machine in blue, the analyst in yellow */}
      <line x1={l.aiLine[0].x} y1={l.aiLine[0].y} x2={l.aiLine[1].x} y2={l.aiLine[1].y} stroke="var(--color-ai)" strokeWidth="2" />
      <line x1={l.analystLine[0].x} y1={l.analystLine[0].y} x2={l.analystLine[1].x} y2={l.analystLine[1].y} stroke="var(--color-human)" strokeWidth="2.5" />
      {h ? (
        <>
          <text x="12" y={l.aiLine[0].y} dy="0.35em" fontSize="19" fill="var(--color-ai)" className="font-sans font-medium">
            AI
          </text>
          <text x="12" y={l.analystLine[0].y} dy="0.35em" fontSize="19" fill="var(--color-ink)" className="font-sans font-medium">
            Analyst
          </text>
        </>
      ) : (
        <>
          <text x={l.aiLine[0].x} y="30" textAnchor="middle" fontSize="19" fill="var(--color-ai)" className="font-sans font-medium">
            AI
          </text>
          <text x={l.analystLine[0].x} y="30" textAnchor="middle" fontSize="19" fill="var(--color-ink)" className="font-sans font-medium">
            Analyst
          </text>
        </>
      )}

      {/* Validation points: a link down to the analyst, a yellow-outlined diamond between the lines */}
      {l.diamonds.map((d, k) => {
        const top = h ? { x: d.x, y: l.aiLine[0].y } : { x: l.aiLine[0].x, y: d.y };
        return (
          <g key={`v${k}`}>
            <line x1={top.x} y1={top.y} x2={l.analyst[k].x} y2={l.analyst[k].y} stroke="var(--color-ink)" strokeOpacity="0.18" strokeDasharray="3 4" />
            <rect
              x={d.x - DIAMOND / 2}
              y={d.y - DIAMOND / 2}
              width={DIAMOND}
              height={DIAMOND}
              transform={`rotate(45 ${d.x} ${d.y})`}
              fill="var(--color-canvas)"
              stroke="var(--color-human)"
              strokeWidth="2.5"
            />
          </g>
        );
      })}

      {/* Steps: a numbered blue dot on the AI line and the step in serif */}
      {l.steps.map((s, i) => (
        <g key={STEPS[i]}>
          <circle cx={s.x} cy={s.y} r="12" fill="var(--color-ai)" />
          <text x={s.x} y={s.y} dy="0.35em" textAnchor="middle" fontSize="12" fill="#ffffff" className="num">
            {i + 1}
          </text>
          <text x={l.stepLabels[i].at.x} y={l.stepLabels[i].at.y} textAnchor={l.stepLabels[i].anchor} fontSize={l.stepFont} fill="var(--color-ink)" className="font-serif">
            {STEPS[i]}
          </text>
        </g>
      ))}

      {/* What the analyst does at each point; it lights while the work is with the analyst */}
      {l.analyst.map((a, k) => {
        const label = l.analystLabels[k];
        return (
          <g key={`a${k}`}>
            <circle cx={a.x} cy={a.y} r="6" fill="#ffffff" stroke="var(--color-ink)" strokeWidth="1.5" />
            <circle cx={a.x} cy={a.y} r="9" fill="var(--color-human)" stroke="var(--color-ink)" strokeWidth="1.5" style={still ? undefined : { opacity: 0, ...loop(`lane-${id}-lit-${k}`, "linear") }} />
            <text
              x={label.at.x}
              y={label.at.y}
              textAnchor={label.anchor}
              fontSize={l.labelFont}
              className="font-sans"
              fill={still ? "var(--color-ink)" : "var(--color-muted)"}
              style={still ? undefined : loop(`lane-${id}-label-${k}`, "linear")}
            >
              {ANALYST_ACTIONS[REVIEW_STEPS[k]]!.map((line, j) => (
                <tspan key={line} x={label.at.x} dy={j ? l.labelFont * 1.25 : 0}>
                  {line}
                </tspan>
              ))}
            </text>
          </g>
        );
      })}

      {/* The work: blue along the AI line, covered in yellow while it is with the analyst */}
      {!still && (
        <g className="lane-dot">
          <circle data-work-dot="ai" r="8" fill="var(--color-ai)" stroke="#ffffff" strokeWidth="2" style={loop(`lane-${id}-move`)} />
          <g style={{ opacity: 0, ...loop(`lane-${id}-cover`, "linear") }}>
            <circle data-work-dot="human" r="8" fill="var(--color-human)" stroke="#ffffff" strokeWidth="2" style={loop(`lane-${id}-move`)} />
          </g>
        </g>
      )}
    </svg>
  );
}

export function Swimlane() {
  const still = !!useReducedMotion();
  return (
    <section className="flex h-full items-center">
      <div className="mx-auto w-full max-w-6xl px-4 pt-14 pb-8 sm:px-6">
        <Reveal>
          <h2 data-scene-heading tabIndex={-1} className="font-serif text-[clamp(2rem,5vw,3.75rem)] leading-none tracking-tight outline-none">
            The machine reads. The analyst decides.
          </h2>
        </Reveal>
        <div className="mx-auto mt-6 hidden w-full max-w-[min(72rem,calc((100dvh-15rem)*3.6))] md:block">
          <Diagram orientation="horizontal" still={still} />
        </div>
        <div className="mx-auto mt-4 w-full max-w-[min(26rem,calc((100dvh-15rem)*0.6))] md:hidden">
          <Diagram orientation="vertical" still={still} />
        </div>
        <p className="mt-3 text-center text-[14px] text-muted md:text-right">
          <span aria-hidden="true" className="mr-1 inline-block size-2.5 rotate-45 border-2 border-human align-middle" /> Validation point — the analyst accepts or adjusts.
        </p>
      </div>
    </section>
  );
}
