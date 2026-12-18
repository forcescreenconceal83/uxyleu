// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
"use client";

import { useInView, useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import { useEffect, useRef, useState } from "react";
import type { CheckRow } from "@/lib/checks/decisions";
import { AREAS, AREA_LABEL, type CheckStatus } from "@/lib/checks/types";

const EASE = [0.22, 1, 0.36, 1] as const;
/** The whole scene lasts about 6 s: each check is read, then takes its result. */
const SCENE_S = 5.2;

export const STATUS_MARK: Record<CheckStatus, string> = { pass: "✓", warn: "!", fail: "×" };
export const STATUS_WORD: Record<CheckStatus, string> = { pass: "Pass", warn: "Warning", fail: "Failure" };
export const STATUS_TONE: Record<CheckStatus, string> = { pass: "bg-ok text-white", warn: "bg-[#a16207] text-white", fail: "bg-bad text-white" };

/**
 * Step 7's scene: code reads the figures of step 4 area by area; each check
 * lights up with its result, the open warnings and failures stay marked for
 * the analyst. Plays once when in view (Replay); reduced motion shows the end.
 */
export function ChecksScene({ rows, caption, onPick }: { rows: CheckRow[]; caption: string; onPick: (id: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.5 });
  const reduced = useReducedMotion();
  const [replays, setReplays] = useState(0);
  const run = inView ? replays + 1 : 0;
  const n = rows.length;
  const step = n ? SCENE_S / n : 0;
  const [reached, setReached] = useState<{ run: number; k: number }>({ run: 0, k: -1 });
  useEffect(() => {
    if (!run || reduced || !n) return;
    const timers = rows.map((_, k) => setTimeout(() => setReached({ run, k }), (0.4 + k * step) * 1000));
    return () => timers.forEach(clearTimeout);
  }, [run, reduced, n]); // eslint-disable-line react-hooks/exhaustive-deps
  const done = reduced ? n - 1 : run && reached.run === run ? reached.k : -1;
  const order = new Map(rows.map((r, k) => [r.check.id, k]));
  const shownPass = rows.filter((r, k) => k <= done && r.check.status === "pass").length;

  return (
    <div ref={ref} className="mt-5 rounded-md border border-line bg-surface px-5 py-4">
      <div className="grid grid-cols-8 gap-2">
        {AREAS.map((a) => {
          const mine = rows.filter((r) => r.check.area === a);
          const lit = mine.some((r) => order.get(r.check.id)! <= done);
          return (
            <div key={a} className="min-w-0">
              <p className={`text-[13px] leading-tight transition-colors duration-500 ${lit ? "text-ink" : "text-muted"}`}>{AREA_LABEL[a]}</p>
              <ul className="mt-2 space-y-1.5">
                {mine.map((r) => {
                  const k = order.get(r.check.id)!;
                  const on = k <= done;
                  const reading = !reduced && k === done + 1 && run > 0;
                  return (
                    <li key={r.check.id}>
                      <m.button
                        type="button"
                        onClick={() => onPick(r.check.id)}
                        title={r.check.title}
                        initial={false}
                        animate={{ scale: reading ? 1.06 : 1, opacity: on || reading ? 1 : 0.45 }}
                        transition={{ duration: 0.35, ease: EASE }}
                        className={`flex min-h-8 w-full items-center gap-1.5 rounded-md px-2 text-left text-[12px] leading-tight ${on ? (r.check.status === "pass" ? "bg-ok/12 text-ok" : r.open ? "bg-canvas text-ink ring-2 ring-inset ring-[#a16207]/50" : "bg-human/40 text-ink") : reading ? "bg-ai/15 text-ai" : "bg-ink/6 text-muted"}`}
                        style={on && r.open ? HATCH : undefined}
                      >
                        <span aria-hidden="true" className={`num inline-flex size-4 shrink-0 items-center justify-center rounded-full text-[11px] ${on ? STATUS_TONE[r.check.status] : "bg-ink/15 text-transparent"}`}>
                          {STATUS_MARK[r.check.status]}
                        </span>
                        <span className="min-w-0">{SHORT[r.check.id] ?? r.check.title}</span>
                      </m.button>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
      <div className="mt-3 flex items-baseline justify-between gap-4 border-t border-line pt-2.5">
        <p className="text-[15px] text-muted">
          <span className="num mr-2 text-ink">
            {shownPass}/{n}
          </span>
          {caption}
        </p>
        <button type="button" onClick={() => setReplays((x) => x + 1)} className="shrink-0 text-[13px] text-muted underline underline-offset-4 hover:text-ink">
          Replay
        </button>
      </div>
    </div>
  );
}

/** The scene's short names (the full title is on hover and in the table). */
const SHORT: Record<string, string> = {
  "bs.balance": "Assets = L + E",
  "bs.sections": "Subtotals",
  "bs.tieout": "NOA tie-out",
  "is.chain": "Income chain",
  "is.nopat": "NOPAT both ways",
  "units.conversion": "Conversions",
  "units.decimals": "One decimal",
  "signs.statements": "Statements",
  "signs.items": "Adjustments",
  "items.belowOperatingIncome": "Below op. income",
  "src.quotes": "Quotes or notes",
  "src.proposals": "Proposals",
  "yoy.sides": "Same side",
  "yoy.jumps": "Large moves",
  "tax.sanity": "Tax rate",
  "tax.provisional": "Provisional",
  "return.identity": "ROE identity",
  "return.roic": "ROIC plausible",
  "return.wacc": "WACC inputs",
  "fit.applicability": "Method fits",
};

/** Open items: hatched (desk convention). */
export const HATCH: React.CSSProperties = { backgroundImage: "repeating-linear-gradient(135deg, rgb(161 98 7 / 0.10) 0 6px, transparent 6px 12px)" };
