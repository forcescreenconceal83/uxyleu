// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
"use client";

import { useInView, useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import { useRef } from "react";
import type { PeerRef } from "@/lib/peers/decisions";
import type { FiguresState } from "./usePeers";

export type BoxTarget = { kind: "peer"; cik: number } | { kind: "add" } | { kind: "excluded"; cik: number };

const m1 = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const pct = (x: number) => `${x < 0 ? "−" : ""}${Math.abs(x * 100).toFixed(1)}%`;
const HATCH = "bg-[repeating-linear-gradient(135deg,rgb(15_23_42/0.06)_0_4px,transparent_4px_8px)]";

function figureLine(f: FiguresState): { text: string; nm: boolean } {
  if (f.status === "loading") return { text: "Computing the basic figures…", nm: false };
  if (f.status === "error") return { text: `n/m: ${f.error}`, nm: true };
  // The short reason here; the full one in the drawer and under the table.
  if (f.figures.nm) return { text: `n/m: ${f.figures.nm.split(";")[0]}`, nm: true };
  return { text: `ROIC ${f.figures.roic.ok ? pct(f.figures.roic.value) : "n/m"} · basic: no footnote adjustments`, nm: false };
}

/**
 * Chapter ③: one box per peer (who, why it was proposed, its basic ROIC), the "Add a peer" box,
 * then the excluded peers with the analyst's reason. A box opens the peer in the drawer.
 */
export function PeerBoxes({ peers, excluded, runRevenueM, onOpen }: { peers: { peer: PeerRef; f: FiguresState }[]; excluded: { peer: PeerRef; reason: string }[]; runRevenueM: number; onOpen: (t: BoxTarget) => void }) {
  const ref = useRef<HTMLUListElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.2 });
  const reduced = useReducedMotion();
  return (
    <>
      <ul ref={ref} className="mt-5 grid grid-cols-3 gap-4 min-[1400px]:grid-cols-4">
        {peers.map(({ peer: p, f }, i) => {
          const fl = figureLine(f);
          const pr = p.proposal;
          return (
            <m.li key={p.cik} initial={reduced ? false : { opacity: 0, scale: 0.94, y: 8 }} animate={inView || reduced ? { opacity: 1, scale: 1, y: 0 } : undefined} transition={{ duration: 0.45, delay: reduced ? 0 : 0.06 * i, ease: [0.22, 1, 0.36, 1] }} className="h-full">
              <button
                type="button"
                onClick={() => onOpen({ kind: "peer", cik: p.cik })}
                className="flex h-full w-full flex-col rounded-lg border border-line bg-canvas px-4 pt-3 pb-3 text-left transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-[0_8px_24px_rgb(15_23_42/0.10)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ai"
              >
                <span className="flex items-baseline justify-between gap-2">
                  <span className="num text-[13px] tracking-wide text-muted uppercase">{p.ticker ?? "no ticker"}</span>
                  <span className="num text-[12px] text-muted">SIC {p.sic ?? "—"}</span>
                </span>
                <span className="mt-0.5 font-serif text-[19px] leading-tight text-ink">{p.name}</span>
                <span className="mt-1 text-[13px] leading-snug text-muted">{pr?.sicDescription ?? (p.by === "analyst" ? "Added by the analyst" : "")}</span>
                {pr && (
                  <span className="mt-2 text-[14px] text-ink">
                    <span className="num">
                      {m1(pr.revenueM)} M$
                    </span>{" "}
                    revenue · <span className="num">{pr.ratio >= 1 ? `${pr.ratio.toFixed(1)}×` : `${Math.round(pr.ratio * 100)}%`}</span> of the company&apos;s{" "}
                    <span className="num">
                      {m1(runRevenueM)} M$
                    </span>
                  </span>
                )}
                <span className="text-[13px] text-muted">
                  10-K, fiscal year ended <span className="num">{p.reportDate}</span>
                </span>
                <span className={`mt-2 flex-1 text-[14px] leading-snug ${fl.nm ? `rounded-sm px-1.5 py-0.5 text-muted ${HATCH}` : "text-ink"}`}>{fl.text}</span>
                <span className="mt-3 border-t border-line pt-2">
                  <span className={`inline-block rounded-full px-2 py-0.5 text-[12px] ${p.by === "analyst" ? "bg-human/55 text-ink" : "bg-ai/10 text-ai"}`}>{p.by === "analyst" ? "Added by the analyst" : pr?.match === "sic3" ? "Rule · industry group + revenue" : "Rule · SIC code + revenue"}</span>
                </span>
              </button>
            </m.li>
          );
        })}
        <li className="h-full">
          <button type="button" onClick={() => onOpen({ kind: "add" })} className="flex h-full min-h-[11rem] w-full flex-col items-center justify-center rounded-lg border border-dashed border-ink/40 px-4 text-center text-[16px] text-ink hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-ai">
            <span className="text-[28px] leading-none text-muted">+</span>
            Add a peer
            <span className="mt-1 text-[13px] text-muted">from the other candidates, or by ticker</span>
          </button>
        </li>
      </ul>
      {excluded.length > 0 && (
        <div className="mt-6">
          <p className="text-[13px] tracking-wide text-muted uppercase">Excluded by the analyst</p>
          <ul className="mt-2 space-y-1.5">
            {excluded.map(({ peer: p, reason }) => (
              <li key={p.cik}>
                <button type="button" onClick={() => onOpen({ kind: "excluded", cik: p.cik })} className="flex w-full items-baseline gap-3 rounded-md border border-line px-3 py-2 text-left text-[15px] hover:bg-ink/5">
                  <span className="text-muted line-through">{p.name}</span>
                  <span className="rounded-sm bg-human/45 px-1.5 text-[14px] text-ink">“{reason}”</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
