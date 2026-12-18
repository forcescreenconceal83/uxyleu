// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
"use client";

import { useInView, useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import { useEffect, useRef, useState } from "react";
import type { PeersScene as Scene } from "@/lib/peers/scene";
import { bigUnit, bigValue } from "@/lib/reformulate/story";

/** Seconds of the timeline (≈6 s): reported earnings, economic earnings next to them, then the company picked out. */
const AT = { reported: 0.3, economic: 2.1, company: 4.1, done: 5.6 };
const EASE = [0.22, 1, 0.36, 1] as const;
const RAISE = "#16794c";
const LOWER = "#c2412d";
const PLOT_H = 260;
const HATCH = "repeating-linear-gradient(135deg,rgb(15 23 42/0.10) 0 4px,transparent 4px 8px)";
const money = (n: number) => `${n < 0 ? "−" : ""}${bigValue(Math.abs(n))} ${bigUnit(n)}`;

/**
 * Chapter ①: for the company and each peer, reported earnings (net income, grey) next to economic
 * earnings ((ROIC − WACC) × NOA, green or red), then the company's pair picked out. Plays once
 * when half in view (about 6 s), then stays still; Replay runs it again; with reduced motion, the
 * end state.
 */
export function PeersScene({ scene, onOpen }: { scene: Scene; onOpen: (id: string) => void }) {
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

  const values = scene.pairs.flatMap((p) => [p.reportedM, p.economicM ?? 0]);
  const hi = Math.max(...values, 1);
  const lo = Math.min(...values, 0);
  const scale = PLOT_H / (hi - lo);
  const base = hi * scale;
  const top = (v: number) => base - Math.max(v, 0) * scale;
  const h = (v: number) => Math.max(1.5, Math.abs(v) * scale);
  const n = scene.pairs.length;

  return (
    <div ref={ref} className="mt-4">
      <div className="flex items-center gap-5 text-[13px] text-muted">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-3 rounded-sm bg-ink/35" /> Reported earnings (net income)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-3 rounded-sm" style={{ background: RAISE }} />
          <span className="-ml-1 inline-block h-3 w-3 rounded-sm" style={{ background: LOWER }} /> Economic earnings
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-3 rounded-sm border border-dashed border-ink/50" style={{ background: HATCH }} /> n/m
        </span>
      </div>
      <div className="relative mt-3" style={{ height: PLOT_H + 76 }} role="img" aria-label={scene.caption}>
        <div className="absolute inset-x-0 top-4" style={{ height: PLOT_H }}>
          <div className="absolute inset-x-0 border-t border-ink/30" style={{ top: base }} />
          {scene.pairs.map((p, i) => {
            const left = `${(i / n) * 100}%`;
            const width = `${100 / n}%`;
            const dim = !p.isCompany && show;
            const tone = p.economicM !== null && p.economicM < 0 ? LOWER : RAISE;
            return (
              <m.button
                key={`${p.id}${play}`}
                type="button"
                onClick={() => onOpen(p.id)}
                className="group absolute inset-y-0 focus-visible:outline-2 focus-visible:outline-ai"
                style={{ left, width }}
                title={`${p.label}: reported ${money(p.reportedM)}; economic ${p.economicM === null ? `n/m (${p.nm ?? ""})` : money(p.economicM)}`}
                initial={false}
                animate={{ opacity: dim ? 0.45 : 1 }}
                transition={{ duration: 0.5, delay: delay(AT.company) }}
              >
                {p.isCompany && (
                  <m.span
                    className="absolute inset-y-[-10px] left-[8%] right-[8%] rounded-md border-2 border-ai bg-ai/5"
                    initial={reduced ? false : { opacity: 0, scale: 0.9 }}
                    animate={show ? { opacity: 1, scale: 1 } : { opacity: 0 }}
                    transition={{ duration: 0.5, delay: delay(AT.company), ease: EASE }}
                  />
                )}
                {/* Reported */}
                <m.span
                  className="absolute left-[20%] w-[28%] rounded-t-sm bg-ink/35"
                  style={{ top: p.reportedM >= 0 ? top(p.reportedM) : base, height: h(p.reportedM), transformOrigin: p.reportedM >= 0 ? "bottom" : "top" }}
                  initial={reduced ? false : { scaleY: 0 }}
                  animate={show ? { scaleY: 1 } : { scaleY: 0 }}
                  transition={{ duration: 0.9, delay: delay(AT.reported + i * 0.08), ease: EASE }}
                />
                {/* Economic */}
                {p.economicM !== null ? (
                  <m.span
                    className="absolute left-[52%] w-[28%] rounded-t-sm"
                    style={{ top: p.economicM >= 0 ? top(p.economicM) : base, height: h(p.economicM), background: tone, transformOrigin: p.economicM >= 0 ? "bottom" : "top" }}
                    initial={reduced ? false : { scaleY: 0 }}
                    animate={show ? { scaleY: 1 } : { scaleY: 0 }}
                    transition={{ duration: 0.9, delay: delay(AT.economic + i * 0.08), ease: EASE }}
                  />
                ) : (
                  <m.span
                    className="absolute left-[52%] w-[28%] border border-dashed border-ink/50"
                    style={{ top: base - 44, height: 44, background: HATCH }}
                    initial={reduced ? false : { opacity: 0 }}
                    animate={show ? { opacity: 1 } : { opacity: 0 }}
                    transition={{ duration: 0.5, delay: delay(AT.economic + i * 0.08) }}
                  />
                )}
              </m.button>
            );
          })}
        </div>
        <div className="absolute inset-x-0 bottom-0 h-12">
          {scene.pairs.map((p, i) => (
            <span key={p.id} className={`absolute top-1 text-center text-[13px] leading-tight whitespace-nowrap ${p.isCompany ? "font-semibold text-ai" : "text-muted"}`} style={{ left: `${(i / n) * 100}%`, width: `${100 / n}%` }}>
              {p.label}
              {p.isCompany ? (
                <span className="num block text-[12px] font-normal">
                  <span className="text-muted">{money(p.reportedM)}</span> · <span style={{ color: p.economicM !== null && p.economicM < 0 ? LOWER : RAISE }}>{p.economicM === null ? "n/m" : money(p.economicM)}</span>
                </span>
              ) : (
                p.economicM === null && <span className="block text-[11px] text-muted">n/m</span>
              )}
            </span>
          ))}
        </div>
      </div>
      <div className="mt-3 flex items-start justify-between gap-4">
        <div className="max-w-[75ch]">
          <p className="text-[20px] leading-snug text-ink" aria-live="polite">
            {scene.caption}
          </p>
          <p className="mt-1.5 text-[16px] leading-snug text-muted">{scene.note}</p>
        </div>
        <button type="button" onClick={() => setReplays((x) => x + 1)} className="shrink-0 rounded-full border border-line px-3 py-0.5 text-[13px] text-muted hover:text-ink">
          ↻ Replay
        </button>
      </div>
    </div>
  );
}
