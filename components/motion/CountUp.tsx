// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
"use client";

import { animate, useReducedMotion } from "motion/react";
import { useEffect, useRef } from "react";

// Counts a figure up from zero once `run` turns true. Text is written straight
// to the DOM so React does not re-render on every frame.
export function CountUp({
  to,
  decimals = 1,
  run,
  duration = 1.1,
  className = "",
}: {
  to: number;
  decimals?: number;
  run: boolean;
  duration?: number;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    const el = ref.current;
    if (!el || !run) return;
    if (reduced) {
      el.textContent = to.toFixed(decimals);
      return;
    }
    const controls = animate(0, to, {
      duration,
      ease: "easeOut",
      onUpdate: (v) => (el.textContent = v.toFixed(decimals)),
    });
    return () => controls.stop();
  }, [run, to, decimals, duration, reduced]);

  return (
    <span ref={ref} className={`num ${className}`}>
      {(0).toFixed(decimals)}
    </span>
  );
}
