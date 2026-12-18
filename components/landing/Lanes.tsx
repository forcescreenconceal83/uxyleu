// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
"use client";

import { useReducedMotion } from "motion/react";
import { Reveal } from "@/components/motion/Reveal";

type Pt = [number, number];
type Cubic = [Pt, Pt, Pt, Pt];

const W = 600;
const H = 300;
const END: Pt = [480, 150];

// Three ways to read a filing; all end in the same validated block.
// Speeds are illustrative, not measured: the Evaluation module tests the claim.
const LANES: {
  id: string;
  label: string;
  curve: Cubic;
  dur: number;
  count: number;
  color: string;
  strong?: boolean;
}[] = [
  { id: "ai", label: "AI alone", curve: [[10, 50], [240, 50], [330, 150], END], dur: 1.8, count: 6, color: "var(--color-ai)" },
  { id: "both", label: "AI + analyst", curve: [[10, 150], [160, 150], [320, 150], END], dur: 3, count: 4, color: "var(--color-ai)", strong: true },
  { id: "human", label: "Analyst alone", curve: [[10, 250], [240, 250], [330, 150], END], dur: 7.5, count: 2, color: "var(--color-human)" },
];

const toPath = ([a, b, c, e]: Cubic) => `M${a} C${b} ${c} ${e}`;

function pointAt([a, b, c, e]: Cubic, t: number): Pt {
  const u = 1 - t;
  const f = (i: 0 | 1) => u ** 3 * a[i] + 3 * u * u * t * b[i] + 3 * u * t * t * c[i] + t ** 3 * e[i];
  return [f(0), f(1)];
}

export function Lanes() {
  // The scene is only mounted while active, so the particles never run off screen.
  const reduced = useReducedMotion();

  return (
    <section className="flex h-full items-center">
      <div className="mx-auto w-full max-w-6xl px-4 pt-14 pb-12 sm:px-6">
        <Reveal>
          <h2
            data-scene-heading
            tabIndex={-1}
            className="font-serif outline-none text-[clamp(2rem,5vw,3.75rem)] leading-none tracking-tight">
            Man + Machine.
          </h2>
          <p className="mt-4 text-night-mute">Fast, careful, or both.</p>
        </Reveal>

        <div className="relative mx-auto mt-10 w-full max-w-[min(56rem,calc((100dvh-19.5rem)*2))]" style={{ aspectRatio: `${W} / ${H}` }}>
          <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 h-full w-full" aria-hidden="true">
            {LANES.map((lane) => (
              <path
                key={lane.id}
                id={`lane-${lane.id}`}
                d={toPath(lane.curve)}
                fill="none"
                stroke={lane.strong ? "#ffffff" : "var(--color-night-mute)"}
                strokeOpacity={lane.strong ? 0.6 : 0.3}
                strokeWidth={lane.strong ? 2 : 1}
              />
            ))}
            {LANES.flatMap((lane) =>
              Array.from({ length: lane.count }, (_, k) => {
                const key = `${lane.id}-${k}`;
                if (reduced) {
                  const [x, y] = pointAt(lane.curve, (k + 0.5) / lane.count);
                  return <circle key={key} cx={x} cy={y} r="3.5" fill={lane.strong && k % 2 ? "var(--color-human)" : lane.color} />;
                }
                return (
                  // AI + analyst: the work alternates between the machine (blue) and the human (yellow).
                  <circle key={key} r="3.5" fill={lane.strong && k % 2 ? "var(--color-human)" : lane.color}>
                    <animateMotion
                      dur={`${lane.dur}s`}
                      begin={`${(-lane.dur * k) / lane.count}s`}
                      repeatCount="indefinite"
                    >
                      <mpath href={`#lane-${lane.id}`} />
                    </animateMotion>
                  </circle>
                );
              }),
            )}
            <rect x={END[0] - 6} y="112" width="116" height="76" rx="12" fill="var(--color-human)" className="pulse" opacity="0.35" />
            <rect x={END[0]} y="118" width="104" height="64" rx="8" fill="var(--color-night-2)" stroke="var(--color-human)" />
          </svg>

          {LANES.map((lane) => (
            <span
              key={lane.id}
              className={`absolute left-0 -translate-y-full pb-2 text-sm sm:text-base ${
                lane.strong ? "font-medium text-human" : "text-night-mute"
              }`}
              style={{ top: `${(lane.curve[0][1] / H) * 100}%` }}
            >
              {lane.label}
            </span>
          ))}
          <span
            className="absolute -translate-1/2 text-[clamp(0.7rem,1.6vw,1rem)] font-medium"
            style={{ left: `${((END[0] + 52) / W) * 100}%`, top: "50%" }}
          >
            Validated
          </span>
        </div>

        <p className="mt-8 flex items-center gap-2 text-sm text-night-mute">
          <span className="inline-block size-1.5 rounded-full bg-human" />
          Our hypothesis — tested in the Evaluation module.
        </p>
      </div>
    </section>
  );
}
