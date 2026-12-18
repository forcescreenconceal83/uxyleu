// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
"use client";

import { useReducedMotion } from "motion/react";
import { useCallback, useEffect, useState } from "react";

/**
 * Drives "items travel one by one" sequences: `landed` counts up from 0 to
 * `count`, one step every `stepMs`, after `delayMs`. Reduced motion lands
 * everything at once. `replay()` restarts the sequence.
 */
export function useTravelSequence(count: number, { stepMs = 650, delayMs = 400, run = true } = {}) {
  const reduced = useReducedMotion();
  const [ticks, setTicks] = useState(0);
  const [round, setRound] = useState(0);

  useEffect(() => {
    if (!run || reduced) return;
    let interval: ReturnType<typeof setInterval> | undefined;
    const start = setTimeout(() => {
      setTicks(1);
      interval = setInterval(() => {
        setTicks((n) => {
          if (n + 1 >= count) clearInterval(interval);
          return Math.min(n + 1, count);
        });
      }, stepMs);
    }, delayMs);
    return () => {
      clearTimeout(start);
      clearInterval(interval);
    };
  }, [count, stepMs, delayMs, run, reduced, round]);

  const replay = useCallback(() => {
    setTicks(0);
    setRound((r) => r + 1);
  }, []);

  return { landed: reduced ? count : ticks, replay };
}
