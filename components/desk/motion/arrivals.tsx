"use client";

import { useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import { useEffect, useState } from "react";

/** One item every this many ms while a reading brings new items. */
const STEP_MS = 800;

/**
 * Reveal items one at a time, in filing order, while a reading is live: each
 * arrival highlights its passage and sends its amount to the notebook. Items
 * already there when the desk opens (a stored run) show at once, and so does
 * everything under prefers-reduced-motion.
 */
export function useArrivals(ids: string[], live: boolean) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState<string[]>(ids);
  const [fresh, setFresh] = useState<string[]>([]);
  const [latest, setLatest] = useState<{ id: string; n: number } | null>(null);
  const key = ids.join(",");

  // A new run cleared the items: forget the ones that are gone.
  const present = shown.filter((id) => ids.includes(id));
  if (present.length !== shown.length) setShown(present);

  useEffect(() => {
    const missing = key ? key.split(",").filter((id) => !shown.includes(id)) : [];
    if (!missing.length) return;
    const instant = !live || reduced;
    const t = setTimeout(
      () => {
        if (instant) {
          setShown((s) => [...s, ...missing]);
          return;
        }
        setShown((s) => [...s, missing[0]]);
        setFresh((f) => [...f, missing[0]]);
        setLatest((l) => ({ id: missing[0], n: (l?.n ?? 0) + 1 }));
      },
      instant ? 0 : STEP_MS,
    );
    return () => clearTimeout(t);
  }, [key, shown, live, reduced]);

  return { shown: new Set(shown), fresh: new Set(fresh), latest };
}

export interface Flight {
  key: number;
  text: string;
  from: { x: number; y: number };
  to: { x: number; y: number };
}

/** Where an item's amount starts: its passage on the sheet, else its section in the contents, else the sheet's edge. */
export function measureFlight(itemId: string, sectionId: string | null, text: string, key: number): Flight | null {
  const target = document.querySelector(`[data-row-id="${CSS.escape(itemId)}"] [data-amount]`)?.getBoundingClientRect();
  if (!target) return null;
  const source =
    document.querySelector(`[data-item-mark="${CSS.escape(itemId)}"]`)?.getBoundingClientRect() ??
    (sectionId ? document.querySelector(`[data-nav-id="${CSS.escape(sectionId)}"]`)?.getBoundingClientRect() : undefined) ??
    document.querySelector("[data-sheet]")?.getBoundingClientRect();
  if (!source || source.width === 0) return null;
  const visible = source.bottom > 0 && source.top < window.innerHeight;
  const from = visible ? { x: source.left + Math.min(source.width / 2, 120), y: source.top + Math.min(source.height / 2, 14) } : { x: source.right - 40, y: window.innerHeight / 2 };
  return { key, text, from, to: { x: target.left, y: target.top } };
}

/** A small amount chip gliding from the passage to its notebook row (0.8 s). */
export function TravelChip({ flight, onDone }: { flight: Flight; onDone: () => void }) {
  return (
    <m.span
      key={flight.key}
      aria-hidden="true"
      className="num pointer-events-none fixed top-0 left-0 z-50 rounded-full bg-ai px-2.5 py-0.5 text-[14px] text-white shadow-[0_6px_18px_rgb(15_23_42/0.18)]"
      initial={{ x: flight.from.x, y: flight.from.y, opacity: 0, scale: 0.9 }}
      animate={{ x: flight.to.x, y: flight.to.y, opacity: [0, 1, 1, 0], scale: 1 }}
      transition={{ duration: 0.8, ease: [0.2, 0.7, 0.2, 1], opacity: { duration: 0.8, times: [0, 0.15, 0.8, 1] } }}
      onAnimationComplete={onDone}
    >
      {flight.text}
    </m.span>
  );
}
