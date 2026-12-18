// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
"use client";

import { LazyMotion, MotionConfig, domMax } from "motion/react";

// One lazy-loaded feature bundle for every animated scene; honours the OS
// reduced-motion setting (transforms off, end states shown).
export function MotionProvider({ children }: { children: React.ReactNode }) {
  return (
    <LazyMotion features={domMax} strict>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  );
}
