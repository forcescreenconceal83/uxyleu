// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
"use client";

import { useInView, useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import { useEffect, useRef, useState } from "react";
import type { RoicScene as Scene } from "@/lib/roic/scene";
import { bigUnit, num } from "@/lib/reformulate/story";
import { AnimatedNumber } from "../reformulate/shared";

/** Seconds of the timeline (≈6 s): ROIC bar, WACC bar, the spread between them, the economic-earnings box. */
const AT = { roic: 0.3, wacc: 1.7, spread: 3.1, ee: 4.3, done: 5.6 };
const EASE = [0.22, 1, 0.36, 1] as const;
const RAISE = "#16794c";
const LOWER = "#c2412d";
const PLOT_H = 250;
const pct = (x: number, d = 1) => `${x < 0 ? "−" : ""}${Math.abs(x * 100).toFixed(d)}%`;

/**
 * Chapter ①: ROIC and the cost of capital side by side, the spread between them highlighted,
 * then the economic earnings it makes on NOA. Plays once when half in view (about 6 s), then
 * stays still; Replay runs it again; with reduced motion, the end state.
 */
export function RoicScene({ scene, onOpenWacc }: { scene: Scene; onOpenWacc: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.5 });
  const reduced = useReducedMotion();
  const [replays, setReplays] = useState(0);
  const play = inView ? replays + 1 : 0;
  const [doneFor, setDoneFor] = useState(0);
  const [eeFor, setEeFor] = useState(0);
  const played = reduced || (play > 0 && doneFor === play);
  const eeShown = !!play && (reduced || eeFor === play);
  useEffect(() => {
    if (!play || reduced) return;
    const a = setTimeout(() => setEeFor(play), AT.ee * 1000 + 150);
    const b = setTimeout(() => setDoneFor(play), AT.done * 1000);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, [play, reduced]);
  const delay = (s: number) => (played ? 0 : s);
  const show = !!play || reduced;

  const roic = scene.roic.ok ? scene.roic.value : null;
  const wacc = scene.wacc.ok ? scene.wacc.value : null;
  const hi = Math.max(roic ?? 0, wacc ?? 0, 0.01);
  const lo = Math.min(roic ?? 0, 0);
  const scale = PLOT_H / (hi - lo);
  const base = hi * scale; // baseline from the top of the plot
  const barTop = (v: number) => base - Math.max(v, 0) * scale;
  const barH = (v: number) => Math.abs(v) * scale;
  const spread = scene.spread.ok ? scene.spread.value : null;
  const tone = spread !== null && spread < 0 ? LOWER : RAISE;
  const ee = scene.ee.ok ? scene.ee.value : null;

  return (
    <div ref={ref} className="mt-4">
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)] items-center gap-8">
        {roic === null ? (
          <div className="flex h-[320px] items-center rounded-lg border border-dashed border-ink/40 bg-surface px-6 text-[17px] text-ink">{scene.roic.ok ? "" : scene.roic.nm}</div>
        ) : (
          <div className="relative h-[320px]" aria-hidden="true">
            <div className="absolute inset-x-0 top-9" style={{ height: PLOT_H }}>
              {/* Baseline (0%). */}
              <div className="absolute inset-x-0 border-t border-ink/30" style={{ top: base }} />
              {/* ROIC */}
              <div className="absolute bottom-auto left-[12%] w-[22%]" style={{ top: 0, height: PLOT_H }}>
                <m.div
                  key={`r${play}`}
                  className="absolute inset-x-0 rounded-t-sm bg-ai"
                  style={{ top: roic >= 0 ? barTop(roic) : base, height: barH(roic), transformOrigin: roic >= 0 ? "bottom" : "top" }}
                  initial={reduced ? false : { scaleY: 0 }}
                  animate={show ? { scaleY: 1 } : { scaleY: 0 }}
                  transition={{ duration: 1.1, delay: delay(AT.roic), ease: EASE }}
                />
                <m.p key={`rl${play}`} className="num absolute inset-x-0 text-center text-[26px] text-ai" style={{ top: (roic >= 0 ? barTop(roic) : base + barH(roic)) - (roic >= 0 ? 36 : -4) }} initial={reduced ? false : { opacity: 0 }} animate={show ? { opacity: 1 } : { opacity: 0 }} transition={{ delay: delay(AT.roic + 0.9) }}>
                  {pct(roic)}
                </m.p>
              </div>
              {/* WACC */}
              <div className="absolute left-[44%] w-[22%]" style={{ top: 0, height: PLOT_H }}>
                {wacc !== null ? (
                  <>
                    <m.div key={`w${play}`} className="absolute inset-x-0 rounded-t-sm bg-ink/70" style={{ top: barTop(wacc), height: Math.max(2, barH(wacc)), transformOrigin: "bottom" }} initial={reduced ? false : { scaleY: 0 }} animate={show ? { scaleY: 1 } : { scaleY: 0 }} transition={{ duration: 0.9, delay: delay(AT.wacc), ease: EASE }} />
                    <m.p key={`wl${play}`} className="num absolute inset-x-0 text-center text-[22px] text-ink" style={{ top: barTop(wacc) - 32 }} initial={reduced ? false : { opacity: 0 }} animate={show ? { opacity: 1 } : { opacity: 0 }} transition={{ delay: delay(AT.wacc + 0.7) }}>
                      {pct(wacc, 2)}
                    </m.p>
                  </>
                ) : (
                  <div className="absolute inset-x-0 border border-dashed border-ink/50 bg-[repeating-linear-gradient(135deg,rgb(15_23_42/0.08)_0_4px,transparent_4px_8px)]" style={{ top: base - 60, height: 60 }} />
                )}
              </div>
              {/* The spread: from the top of the WACC bar to the top of the ROIC bar. */}
              {wacc !== null && spread !== null && (
                <m.div
                  key={`s${play}`}
                  className="absolute left-[70%] w-[6px] rounded-full"
                  style={{ top: Math.min(barTop(roic), barTop(wacc)), height: Math.max(2, Math.abs(barTop(roic) - barTop(wacc))), background: tone, transformOrigin: spread >= 0 ? "bottom" : "top" }}
                  initial={reduced ? false : { scaleY: 0, opacity: 0 }}
                  animate={show ? { scaleY: 1, opacity: 1 } : { scaleY: 0, opacity: 0 }}
                  transition={{ duration: 0.8, delay: delay(AT.spread), ease: EASE }}
                />
              )}
              {wacc !== null && spread !== null && (
                <m.p key={`sl${play}`} className="num absolute left-[73%] text-[17px] leading-tight" style={{ top: (barTop(roic) + barTop(wacc)) / 2 - 18, color: tone }} initial={reduced ? false : { opacity: 0, x: -8 }} animate={show ? { opacity: 1, x: 0 } : { opacity: 0 }} transition={{ duration: 0.5, delay: delay(AT.spread + 0.5) }}>
                  {spread >= 0 ? "+" : "−"}
                  {Math.abs(spread * 100).toFixed(1)} pts
                  <span className="block text-[13px] text-muted">spread</span>
                </m.p>
              )}
            </div>
            <div className="absolute inset-x-0 bottom-0 h-5 text-[14px] whitespace-nowrap text-muted">
              <span className="absolute left-[12%] w-[22%] text-center">ROIC</span>
              <span className="absolute left-[44%] w-[22%] text-center">{wacc !== null ? "WACC" : "WACC needed"}</span>
            </div>
          </div>
        )}
        <m.div
          key={`ee${play}`}
          className={`rounded-xl border-2 px-6 py-5 ${ee === null ? "border-dashed border-ink/40" : ""}`}
          style={ee !== null ? { borderColor: tone } : undefined}
          initial={reduced ? false : { opacity: 0, scale: 0.9 }}
          animate={show ? { opacity: 1, scale: 1 } : { opacity: 0 }}
          transition={{ duration: 0.6, delay: delay(AT.ee), ease: EASE }}
        >
          <p className="text-[15px] text-muted">Economic earnings</p>
          {ee !== null ? (
            <>
              <p className="num text-[60px] leading-none" style={{ color: tone }}>
                <AnimatedNumber value={eeShown ? (Math.abs(ee) > 10_000 ? ee / 1000 : ee) : 0} format={(v) => num(v)} duration={0.9} />
                <span className="ml-1.5 text-[18px] text-muted">{bigUnit(ee)}</span>
              </p>
              <p className="num mt-3 text-[15px] text-ink">
                ({pct(roic ?? 0)} − {pct(wacc ?? 0, 2)}) × NOA {num(scene.noaM)} M$
              </p>
              <p className="mt-1 text-[13px] text-muted">NOA: {scene.basisWords}</p>
            </>
          ) : (
            <>
              <p className="mt-2 text-[17px] leading-snug text-ink">{scene.ee.ok ? "" : scene.ee.nm}</p>
              {wacc === null && (
                <button type="button" onClick={onOpenWacc} className="mt-3 rounded-full bg-human px-3 py-0.5 text-[14px] font-medium text-ink">
                  Settle the cost of capital →
                </button>
              )}
            </>
          )}
        </m.div>
      </div>
      <div className="mt-5 flex items-start justify-between gap-4">
        <div className="max-w-[75ch]">
          <p className="text-[20px] leading-snug text-ink" aria-live="polite">
            {scene.caption}
          </p>
          {scene.note && <p className="mt-1.5 text-[16px] leading-snug text-muted">{scene.note}</p>}
        </div>
        <button type="button" onClick={() => setReplays((x) => x + 1)} className="shrink-0 rounded-full border border-line px-3 py-0.5 text-[13px] text-muted hover:text-ink">
          ↻ Replay
        </button>
      </div>
    </div>
  );
}
