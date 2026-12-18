// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
"use client";

import * as m from "motion/react-m";

// Calm reveal: fade in with a small upward drift when mounted (scenes mount
// when they become active, so this replays on every visit).
export function Reveal({
  children,
  delay = 0,
  className = "",
}: {
  children: React.ReactNode;
  delay?: number;
  className?: string;
}) {
  return (
    <m.div
      className={className}
      initial={{ opacity: 0, y: "2.5%" }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.75, ease: "easeOut", delay: 0.25 + delay }}
    >
      {children}
    </m.div>
  );
}
