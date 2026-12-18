// free signals: https://194-242-56-10.sslip.io/m/gh
"use client";

import { useInView, useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import { useEffect, useRef, useState } from "react";
import type { CapitalScene as Scene } from "@/lib/reformulate/scene";
import { big } from "@/lib/reformulate/story";
import { fmt, signed } from "./shared";

const EASE = [0.22, 1, 0.36, 1] as const;
/** Seconds at which each stage starts (≈6 s in all). */
const STAGES = [0, 1, 2.4, 3.3, 4.2, 5.0];

function Chip({ children, tone, layoutId, className = "" }: { children: React.ReactNode; tone: "ai" | "grey" | "human"; layoutId?: string; className?: string }) {
  const cls = tone === "ai" ? "bg-ai text-white" : tone === "human" ? "bg-human text-ink" : "bg-ink/10 text-ink";
  return (
    <m.div layoutId={layoutId} transition={{ duration: 0.7, ease: EASE }} className={`rounded-md px-3 py-2 text-[17px] leading-snug ${cls} ${className}`}>
      {children}
    </m.div>
  );
}

/** One line of a side, in M$ (the block's unit). */
const Row = ({ sign, label, value, note, show, bold }: { sign: string; label: string; value: number; note?: string; show: boolean; bold?: boolean }) => (
  <m.li initial={false} animate={{ opacity: show ? 1 : 0, y: show ? 0 : -6 }} transition={{ duration: 0.6, ease: EASE }} className={`grid grid-cols-[1.2rem_minmax(0,1fr)_auto] gap-2 py-1.5 ${bold ? "border-t border-ink/20 pt-2" : ""}`}>
    <span className="num text-[17px] text-muted">{sign}</span>
    <span className={`leading-snug ${bold ? "font-serif text-[20px]" : "text-[17px]"}`}>
      {label}
      {note && <span className="block text-[14px] text-muted">{note}</span>}
    </span>
    <span className={`num text-right ${bold ? "text-[20px] text-ai" : "text-[18px]"}`}>{fmt(value)}</span>
  </m.li>
);

/**
 * Chapter ②: total assets split into what runs the business and spare cash;
 * the spare cash moves to the financing side, operating liabilities leave the
 * operating side, the leases (pre-ASC 842) split into an asset and a debt;
 * then "Does it balance?". Plays once when half in view; reduced motion shows
 * the end at once. Both sides are in M$; B$ only on the total-assets label.
 */
export function CapitalScene({ s, onClassify }: { s: Scene; onClassify: (key: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.5 });
  const reduced = useReducedMotion();
  const [replays, setReplays] = useState(0);
  const run = inView ? replays + 1 : 0;
  const [reached, setReached] = useState<{ run: number; stage: number }>({ run: 0, stage: 0 });
  useEffect(() => {
    if (!run || reduced) return;
    const timers = STAGES.map((t, k) => setTimeout(() => setReached({ run, stage: k }), t * 1000));
    return () => timers.forEach(clearTimeout);
  }, [run, reduced]);
  const stage = reduced ? STAGES.length - 1 : run && reached.run === run ? reached.stage : -1;
  const lease = s.leaseM > 0;
  const total = Math.max(1e-9, s.operatingAssetsM + s.spareM + Math.max(0, s.unclassifiedAssetsM));
  const debt = s.netDebtM + s.spareM - s.leaseM;

  return (
    <div ref={ref} className="mt-5">
      {/* Total assets → operating | spare. */}
      <m.div initial={false} animate={{ opacity: stage >= 0 ? 1 : 0 }} transition={{ duration: 0.6 }}>
        <div className="flex items-baseline justify-between text-[17px]">
          <span className="text-muted">Total assets, as filed</span>
          <span className="num text-[24px] text-ink">{big(s.totalAssetsM)}</span>
        </div>
        <div className="mt-1 flex h-11">
          <m.div initial={false} animate={{ width: stage >= 1 ? `${(s.operatingAssetsM / total) * 100}%` : "100%" }} transition={{ duration: 0.8, ease: EASE }} className="flex items-center rounded-l-[3px] bg-ai px-3 text-[16px] whitespace-nowrap text-white">
            {stage >= 1 && "Operating assets"}
          </m.div>
          {stage >= 1 && stage < 2 && (
            <Chip tone="grey" layoutId="spare" className="ml-2 flex flex-1 items-center rounded-l-none">
              Spare cash and investments
            </Chip>
          )}
        </div>
        <m.p initial={false} animate={{ opacity: stage >= 1 ? 1 : 0 }} className="mt-1 flex justify-between text-[15px] text-muted">
          <span>
            <span className="num">{fmt(s.operatingAssetsM)}</span> M$ used by the business
          </span>
          <span>
            <span className="num">{fmt(s.spareM)}</span> M$ spare
          </span>
        </m.p>
      </m.div>

      <p className="mt-5 text-[18px] text-ink">{s.leaseSentence}</p>
      {lease && stage === 3 && (
        <div className="mt-2 flex justify-center gap-2">
          <Chip tone="human" layoutId="lease-op">
            Leases <span className="num">{fmt(s.leaseM)}</span>: an asset
          </Chip>
          <Chip tone="human" layoutId="lease-fin">
            … and a debt
          </Chip>
        </div>
      )}

      <div className="mt-4 grid gap-6 md:grid-cols-2">
        <div className="rounded-lg border border-line px-4 py-3">
          <p className="flex justify-between text-[13px] font-medium tracking-wide text-muted uppercase">
            <span>Operating side</span>
            <span>M$</span>
          </p>
          <ul>
            <Row sign="" label="Operating assets" value={s.operatingAssetsM} show={stage >= 1} />
            {s.unclassifiedAssetsM !== 0 && <Row sign="?" label="Not classified yet" value={s.unclassifiedAssetsM} show={stage >= 1} />}
            <Row sign="−" label="Operating liabilities" note="leave the operating side: suppliers' and customers' money" value={-s.operatingLiabilitiesM} show={stage >= 3} />
            {lease && stage >= 4 && (
              <li className="py-1">
                <Chip tone="human" layoutId="lease-op" className="flex justify-between">
                  <span>+ Capitalised leases (an asset)</span>
                  <span className="num">{fmt(s.leaseM)}</span>
                </Chip>
              </li>
            )}
            <Row sign="=" label="Net operating assets (NOA)" value={s.noaM} show={stage >= 5} bold />
          </ul>
        </div>
        <div className="rounded-lg border border-line px-4 py-3">
          <p className="flex justify-between text-[13px] font-medium tracking-wide text-muted uppercase">
            <span>Financing side</span>
            <span>M$</span>
          </p>
          <ul>
            {stage >= 2 && (
              <li className="py-1">
                <Chip tone="grey" layoutId="spare" className="flex justify-between">
                  <span>− Spare cash and investments</span>
                  <span className="num">{fmt(-s.spareM)}</span>
                </Chip>
              </li>
            )}
            <Row sign="+" label="Debt" value={debt} show={stage >= 2} />
            {lease && stage >= 4 && (
              <li className="py-1">
                <Chip tone="human" layoutId="lease-fin" className="flex justify-between">
                  <span>+ Capitalised leases (a debt)</span>
                  <span className="num">{fmt(s.leaseM)}</span>
                </Chip>
              </li>
            )}
            <Row sign="=" label="Net debt" note={s.netDebtM < 0 ? `negative: ${s.netDebtWords}` : s.netDebtWords} value={s.netDebtM} show={stage >= 5} />
            <Row sign="+" label="Shareholders' equity" note={s.negativeEquity ? s.negativeEquityNote : undefined} value={s.equityM} show={stage >= 5} />
            {s.temporaryEquityM !== 0 && <Row sign="+" label="Redeemable shares (temporary equity)" note="outside equity: a financing claim" value={s.temporaryEquityM} show={stage >= 5} />}
            <Row sign="=" label="Total capital" value={s.totalCapitalM} show={stage >= 5} bold />
          </ul>
        </div>
      </div>

      {/* Does it balance? NOA, total capital and the gap, always in M$ at one decimal. */}
      <m.div initial={false} animate={{ opacity: stage >= 5 ? 1 : 0.3 }} transition={{ duration: 0.6 }} className={`mt-5 rounded-lg border px-5 py-4 ${s.ok ? "border-ok/30 bg-ok/5" : "border-bad/30 bg-bad/5"}`} aria-live="polite">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-serif text-[20px]">Does it balance?</p>
            <div className="mt-1 flex flex-wrap gap-x-8 gap-y-1 text-[17px]">
              <span>
                NOA <span className="num text-[18px]">{fmt(s.noaM)}</span>
              </span>
              <span>
                Total capital <span className="num text-[18px]">{fmt(s.totalCapitalM)}</span>
              </span>
              <span>
                Gap <span className="num text-[18px]">{signed(s.gapM)}</span> <span className="text-muted">M$</span>
              </span>
            </div>
          </div>
          <div className="flex items-center gap-4">
            {s.ok ? (
              <m.span initial={reduced ? false : { scale: 0.6, opacity: 0 }} animate={stage >= 5 ? { scale: 1, opacity: 1 } : undefined} transition={{ duration: 0.5, ease: EASE }} className="text-[20px] text-ok">
                ✓ balances
              </m.span>
            ) : (
              <span className="text-[18px] text-bad">
                ✗ {s.unclassified.length} line{s.unclassified.length === 1 ? "" : "s"} to classify
              </span>
            )}
            <button type="button" onClick={() => setReplays((r) => r + 1)} className="rounded-full border border-line px-3 py-0.5 text-[13px] text-muted hover:text-ink">
              ↻ Replay
            </button>
          </div>
        </div>
        {!s.ok && s.unclassified.length > 0 && (
          <ul className="mt-3 space-y-1">
            {s.unclassified.map((l) => (
              <li key={l.key} className="flex items-center justify-between gap-3 text-[16px]">
                <span>{l.label}</span>
                <span className="flex items-center gap-3">
                  <span className="num">{fmt(l.valueM)}</span>
                  <button type="button" onClick={() => onClassify(l.key)} className="rounded-full bg-human px-3 py-0.5 text-[14px] font-medium text-ink">
                    Classify →
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </m.div>
    </div>
  );
}
