// free signals: https://194-242-56-10.sslip.io/m/gh
"use client";

import * as m from "motion/react-m";
import { bigUnit, bigValue, num, type Headline as H } from "@/lib/reformulate/story";
import { AnimatedNumber } from "./shared";
import { Term } from "./Term";

const T = { duration: 0.8, ease: [0.22, 1, 0.36, 1] as const };

/** The conclusion first: reported operating income → NOPAT, one sentence, what is still open. */
export function Headline({ h, onDecide }: { h: H; onDecide: (id: string) => void }) {
  const toBig = (n: number) => Number((Math.abs(n) > 10_000 ? n / 1000 : n).toFixed(1));
  return (
    <header>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
        <div>
          <p className="num text-[40px] leading-none text-ink">
            {bigValue(h.reportedM)}
            <span className="ml-1 text-[15px] text-muted">{bigUnit(h.reportedM)}</span>
          </p>
          <p className="mt-1.5 text-[13px] text-muted">reported operating income</p>
        </div>
        <svg width="72" height="28" viewBox="0 0 72 28" aria-hidden="true" className="mb-6 shrink-0">
          <m.path d="M2 14 H62" stroke="var(--color-ai)" strokeWidth="2" fill="none" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={T} />
          <m.path d="M54 6 L64 14 L54 22" stroke="var(--color-ai)" strokeWidth="2" fill="none" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ ...T, delay: 0.6 }} />
        </svg>
        <div>
          <p className="num text-[40px] leading-none text-ai">
            <AnimatedNumber value={toBig(h.nopatM)} format={(v) => num(v)} />
            <span className="ml-1 text-[15px] text-muted">{bigUnit(h.nopatM)}</span>
          </p>
          <p className="mt-1.5 text-[13px] text-muted">
            <Term k="NOPAT" /> (economic)
            {h.rangeText && <span className="ml-2 rounded-sm bg-human/45 px-1.5 py-0.5 text-[12px] text-ink">{h.rangeText}</span>}
          </p>
        </div>
      </div>
      <p className="mt-4 max-w-[60ch] font-serif text-[21px] leading-snug text-ink">{h.sentence}</p>
      {h.provisional && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-md bg-human/30 px-4 py-2.5 text-[14px] text-ink">
          <p>{h.banner}</p>
          {h.open[0] && (
            <button type="button" onClick={() => onDecide(h.open[0].id)} className="shrink-0 rounded-full bg-human px-3 py-1 text-[13px] font-medium">
              Decide →
            </button>
          )}
        </div>
      )}
    </header>
  );
}
