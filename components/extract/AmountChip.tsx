// free signals: https://194-242-56-10.sslip.io/m/gh
"use client";

import * as m from "motion/react-m";

// A yellow reference chip that glides between the sheet and the ledger:
// render it in one place or the other with the same `travelId`.
export function AmountChip({ travelId, children }: { travelId: string; children: React.ReactNode }) {
  return (
    <m.span
      layoutId={travelId}
      transition={{ type: "spring", stiffness: 120, damping: 20 }}
      className="num inline-block rounded-full bg-human px-2.5 py-1 text-[11px] leading-none whitespace-nowrap text-ink"
    >
      {children}
    </m.span>
  );
}
