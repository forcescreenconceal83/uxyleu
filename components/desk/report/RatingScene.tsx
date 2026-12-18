// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
"use client";

import { useInView, useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import { useEffect, useRef, useState } from "react";
import type { Confidence } from "@/lib/report/confidence";
import { DISCLAIMER, type Rating } from "@/lib/report/rating";

/** Seconds of the timeline (≈6 s): one bar per criterion, the mean, the rounding down, the rating, then the confidence beside it. */
const BAR_AT = [0.3, 1.4];
const AT = { mean: 2.7, floor: 3.6, rating: 4.5, confidence: 5.1, done: 5.8 };
const EASE = [0.22, 1, 0.36, 1] as const;
const CONF_TONE = { High: "bg-ok/15 text-ok", Medium: "bg-human/45 text-ink", Low: "bg-bad/15 text-bad" } as const;
const signed = (x: number) => `${x > 0 ? "+" : x < 0 ? "−" : ""}${String(+Math.abs(x).toFixed(2))}`;

/**
 * Chapter ①: the two criteria fill to their grades (out of 5) one after the other, each with
 * the rule or quintile that fired; a marker settles at their mean, then drops to the whole grade
 * below it (rounded down), which pops as the rating; the analysis confidence settles beside it,
 * apart from the rating. Plays once when half in view (about 6 s), then stays still; Replay runs
 * it again; with reduced motion, the end state.
 */
export function RatingScene({ rating, confidence, caption, onPick, onConfidence }: { rating: Rating; confidence: Confidence; caption: string; onPick: (key: string) => void; onConfidence: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.5 });
  const reduced = useReducedMotion();
  const [replays, setReplays] = useState(0);
  const play = inView ? replays + 1 : 0;
  const [doneFor, setDoneFor] = useState(0);
  useEffect(() => {
    if (!play || reduced) return;
    const t = setTimeout(() => setDoneFor(play), AT.done * 1000);
    return () => clearTimeout(t);
  }, [play, reduced]);
  const played = reduced || (play > 0 && doneFor === play);
  const delay = (s: number) => (played ? 0 : s);
  const show = !!play || reduced;
  const fade = (at: number) => ({ initial: reduced ? false : { opacity: 0 }, animate: show ? { opacity: 1 } : { opacity: 0 }, transition: { duration: 0.4, delay: delay(at) } }) as const;
  // Positions on the 0–5 scale of the bars.
  const at = (x: number) => `${(x / 5) * 100}%`;

  return (
    <div ref={ref} className="mt-4">
      <div className="grid grid-cols-[minmax(0,1.25fr)_minmax(0,0.75fr)] items-center gap-10">
        <div>
          <ol className="space-y-5" aria-label="Criterion grades">
            {rating.criteria.map((c, i) => (
              <li key={`${c.key}${play}`}>
                <button type="button" onClick={() => onPick(c.key)} className="group block w-full text-left">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="text-[17px] group-hover:underline">{c.name}</span>
                    <m.span className="num text-[22px] text-ai" {...fade(BAR_AT[i] + 0.7)}>
                      {c.grade ?? "n/m"}
                      <span className="text-[13px] text-muted"> / 5{c.contribution !== null ? ` · ${signed(c.contribution)}` : ""}</span>
                    </m.span>
                  </span>
                  <span className="relative mt-1 block h-4 overflow-hidden rounded-sm bg-surface">
                    {[1, 2, 3, 4].map((t) => (
                      <span key={t} aria-hidden="true" className="absolute inset-y-0 z-10 w-px bg-canvas" style={{ left: `${t * 20}%` }} />
                    ))}
                    {c.grade === null ? (
                      <span className="absolute inset-0 bg-[repeating-linear-gradient(135deg,rgb(15_23_42/0.10)_0_4px,transparent_4px_8px)]" />
                    ) : (
                      <m.span
                        className="absolute inset-y-0 left-0 bg-ai"
                        style={{ width: at(c.grade), transformOrigin: "left" }}
                        initial={reduced ? false : { scaleX: 0 }}
                        animate={show ? { scaleX: 1 } : { scaleX: 0 }}
                        transition={{ duration: 0.8, delay: delay(BAR_AT[i]), ease: EASE }}
                      />
                    )}
                  </span>
                  <m.span className="mt-1 block text-[13px] leading-snug text-muted" {...fade(BAR_AT[i] + 0.7)}>
                    {c.hit ? (c.key === "quality" ? `Rule ${c.hit.id}, ${c.hit.label}` : `${c.figures[0].display}: ${c.hit.label} of US companies`) : `n/m — ${c.nm}`}
                    {c.notes.find((n) => n.startsWith("Trend not assessed")) ? " · trend not assessed" : ""}
                  </m.span>
                </button>
              </li>
            ))}
          </ol>
          {rating.score !== null && rating.level !== null && (
            <div key={`mean${play}`} className="relative mt-6 h-16" aria-label={`Mean ${rating.score}, rounded down to ${rating.level}`}>
              <span className="absolute inset-x-0 top-5 h-px bg-line" />
              {[1, 2, 3, 4, 5].map((t) => (
                <span key={t} className="num absolute top-7 -translate-x-1/2 text-[11px] text-muted" style={{ left: at(t) }}>
                  {t}
                </span>
              ))}
              <m.span
                className="num absolute top-0 -translate-x-1/2 rounded-full bg-ai px-2 text-[12px] text-white"
                initial={reduced ? false : { opacity: 0, left: at(rating.score) }}
                animate={show ? { opacity: 1, left: [at(rating.score), at(rating.score), at(rating.level)] } : { opacity: 0 }}
                transition={{ opacity: { delay: delay(AT.mean) }, left: { duration: reduced ? 0 : 1.2, delay: delay(AT.mean), times: [0, 0.6, 1], ease: EASE } }}
              >
                {rating.score === rating.level ? rating.level : `${rating.score} → ${rating.level}`}
              </m.span>
              <m.span className="absolute top-12 left-0 text-[12px] text-muted" {...fade(AT.floor)}>
                mean of the two, rounded down
              </m.span>
            </div>
          )}
        </div>

        <div className="flex flex-col items-start gap-4">
          <m.div
            key={`r${play}`}
            className="w-full rounded-xl border-2 border-ai px-6 py-5"
            initial={reduced ? false : { opacity: 0, scale: 0.8 }}
            animate={show ? { opacity: 1, scale: [0.8, 1.06, 1] } : { opacity: 0 }}
            transition={{ duration: 0.7, delay: delay(AT.rating), ease: EASE }}
          >
            <p className="text-[15px] text-muted">Business strength rating</p>
            <p className="mt-1 font-serif text-[40px] leading-none text-ink">{rating.word}</p>
            <p className="num mt-3 text-[15px] text-ink">{rating.score === null ? rating.excluded.join("; ") : `mean ${rating.score} → ${rating.level} of 5`}</p>
          </m.div>
          <m.button
            key={`c${play}`}
            type="button"
            onClick={onConfidence}
            className="flex w-full items-center justify-between gap-3 rounded-lg border border-line px-4 py-3 text-left hover:border-ink/40"
            initial={reduced ? false : { opacity: 0, y: 8 }}
            animate={show ? { opacity: 1, y: 0 } : { opacity: 0 }}
            transition={{ duration: 0.5, delay: delay(AT.confidence) }}
          >
            <span>
              <span className="block text-[13px] text-muted">Analysis confidence · not part of the rating</span>
              <span className="text-[14px] text-ink">
                {confidence.points} point{confidence.points === 1 ? "" : "s"} against · see the rules
              </span>
            </span>
            <span className={`rounded-full px-3 py-0.5 text-[17px] font-medium ${CONF_TONE[confidence.level]}`}>{confidence.level}</span>
          </m.button>
        </div>
      </div>
      <div className="mt-5 flex items-start justify-between gap-4">
        <div className="max-w-[80ch]">
          <p className="text-[19px] leading-snug text-ink" aria-live="polite">
            {caption}
          </p>
          <p className="mt-1.5 text-[14px] leading-snug text-muted">{DISCLAIMER}</p>
        </div>
        <button type="button" onClick={() => setReplays((x) => x + 1)} className="shrink-0 rounded-full border border-line px-3 py-0.5 text-[13px] text-muted hover:text-ink">
          ↻ Replay
        </button>
      </div>
    </div>
  );
}
