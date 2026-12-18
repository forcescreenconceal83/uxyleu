"use client";

import { useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import { Reveal } from "@/components/motion/Reveal";

const REASONS = [
  { title: "One-offs inside operating income", text: "Restructuring, impairments and write-downs are booked as if they were normal costs." },
  { title: "Capital kept off the balance sheet", text: "Lease commitments use capital that the balance sheet does not show." },
  { title: "Gains that aren't operations", text: "Selling assets or investments lifts profit without selling more products." },
];

// A schematic bridge: the heights are illustrative and carry no figures.
// Economic earnings = NOPAT − cost of capital × all invested capital (CLAUDE.md §5).
const BASE = 250;
const BARS: { label: string[]; from: number; to: number; kind: "total" | "add" | "remove" }[] = [
  { label: ["Reported"], from: BASE, to: 120, kind: "total" },
  { label: ["+ one-offs"], from: 120, to: 85, kind: "add" },
  { label: ["− gains"], from: 85, to: 110, kind: "remove" },
  { label: ["− capital", "charge"], from: 110, to: 165, kind: "remove" },
  { label: ["Economic"], from: BASE, to: 165, kind: "total" },
];
const BAR_W = 64;
const GAP = 34;
const X0 = 30;
const STEP_S = 0.7;

export function WhyMislead() {
  const reduced = useReducedMotion();
  return (
    <section className="flex h-full items-center">
      <div className="mx-auto grid w-full max-w-6xl items-center gap-10 px-4 pt-16 pb-12 sm:px-6 lg:grid-cols-[1fr_1.05fr] lg:gap-16">
        <Reveal>
          <h2 data-scene-heading tabIndex={-1} className="font-serif text-[clamp(2rem,5vw,3.75rem)] leading-none tracking-tight outline-none">
            Why reported earnings mislead.
          </h2>
          <ul className="mt-7 space-y-5">
            {REASONS.map((r) => (
              <li key={r.title} className="grid grid-cols-[0.75rem_1fr] gap-x-3">
                <span aria-hidden="true" className="mt-2.5 h-2.5 w-2.5 rounded-full bg-human" />
                <span>
                  <span className="block font-serif text-[22px] leading-tight">{r.title}</span>
                  <span className="mt-1 block text-[16px] leading-snug text-muted">{r.text}</span>
                </span>
              </li>
            ))}
          </ul>
        </Reveal>

        <figure className="relative mx-auto w-full max-w-[560px]">
          <svg viewBox={`0 0 ${X0 * 2 + BARS.length * BAR_W + (BARS.length - 1) * GAP} 305`} className="h-auto w-full" role="img" aria-labelledby="bridge-title">
            <title id="bridge-title">Illustrative bridge from reported earnings to economic earnings: one-off charges are added back, non-operating gains and a charge for all the capital used are removed.</title>
            <line x1="0" x2="100%" y1={BASE} y2={BASE} stroke="var(--color-line)" strokeWidth="2" />
            {BARS.map((b, i) => {
              const x = X0 + i * (BAR_W + GAP);
              const top = Math.min(b.from, b.to);
              const h = Math.abs(b.from - b.to);
              const fill = b.kind === "total" ? "var(--color-ink)" : b.kind === "add" ? "var(--color-human)" : "var(--color-canvas)";
              const next = BARS[i + 1];
              return (
                <g key={b.label.join(" ")}>
                  {next && (
                    <m.line
                      x1={x + BAR_W}
                      x2={x + BAR_W + GAP}
                      y1={b.to}
                      y2={b.to}
                      stroke="var(--color-ink)"
                      strokeOpacity="0.35"
                      strokeDasharray="4 4"
                      initial={reduced ? false : { opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ delay: 0.3 + (i + 1) * STEP_S, duration: 0.4 }}
                    />
                  )}
                  <m.rect
                    x={x}
                    y={top}
                    width={BAR_W}
                    height={h}
                    rx="3"
                    fill={fill}
                    stroke={b.kind === "remove" ? "var(--color-ink)" : "none"}
                    strokeWidth="2"
                    strokeDasharray={b.kind === "remove" ? "5 4" : undefined}
                    style={{ transformBox: "fill-box", transformOrigin: b.kind === "total" || b.kind === "add" ? "50% 100%" : "50% 0%" }}
                    initial={reduced ? false : { scaleY: 0, opacity: 0 }}
                    animate={{ scaleY: 1, opacity: 1 }}
                    transition={{ delay: 0.3 + i * STEP_S, duration: STEP_S, ease: [0.2, 0.7, 0.2, 1] }}
                  />
                  <text x={x + BAR_W / 2} y={BASE + 28} textAnchor="middle" fontSize="15" fill="var(--color-ink)" className="font-sans">
                    {b.label.map((line, k) => (
                      <tspan key={line} x={x + BAR_W / 2} dy={k ? 18 : 0}>
                        {line}
                      </tspan>
                    ))}
                  </text>
                </g>
              );
            })}
          </svg>
          <figcaption className="mt-2 text-right text-[13px] text-muted">Illustrative · no figures</figcaption>
        </figure>
      </div>
    </section>
  );
}
