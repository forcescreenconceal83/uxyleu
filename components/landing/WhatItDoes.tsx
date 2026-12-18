// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
"use client";

import { AmountChip } from "@/components/extract/AmountChip";
import { useTravelSequence } from "@/components/extract/useTravelSequence";
import { CountUp } from "@/components/motion/CountUp";
import { Reveal } from "@/components/motion/Reveal";
import { REFERENCE_ITEMS } from "@/lib/landing";
import { PAGE_H, TenKPage, rowY } from "./TenKPage";

// Where each item sits on the stylised page (row index).
const ITEM_ROWS = [3, 6, 12, 19, 23];

const chipLabel = (i: number) => `${REFERENCE_ITEMS[i].where} p.${REFERENCE_ITEMS[i].page}`;

// What Footnote does, in general; NVIDIA FY2015 (the hand-checked reference
// set) is only the worked example: passages light up on the page and their
// amounts glide into the ledger.
export function WhatItDoes() {
  const { landed } = useTravelSequence(REFERENCE_ITEMS.length, { stepMs: 650, delayMs: 700 });

  return (
    <section className="flex h-full items-center">
      <div className="mx-auto w-full max-w-6xl px-4 pt-16 pb-12 sm:px-6">
        <Reveal>
          <h2
            data-scene-heading
            tabIndex={-1}
            className="font-serif text-[clamp(2rem,5vw,3.75rem)] leading-none tracking-tight outline-none"
          >
            What Footnote does.
          </h2>
          <p className="mt-4 max-w-3xl text-lg leading-snug text-ink md:text-xl">
            It reads the whole 10-K — MD&amp;A, the cash flow statement and the notes — finds the items hidden there, and turns reported earnings into
            economic earnings, with a source for every number.
          </p>
        </Reveal>

        <div className="mt-6 grid items-center gap-6 md:mt-8 md:grid-cols-[minmax(0,0.7fr)_minmax(0,1fr)] lg:gap-16">
          <div className="relative mx-auto w-full max-w-[140px] md:max-w-[min(280px,calc((100dvh-20rem)*0.77))] [@media(max-height:700px)]:max-md:hidden">
            <TenKPage tone="paper" highlights={ITEM_ROWS} className="h-auto w-full" />
            {REFERENCE_ITEMS.map((_, i) =>
              i >= landed ? (
                <span
                  key={i}
                  className="absolute right-[6%] -translate-y-1/2 max-md:right-auto max-md:left-1/2 max-md:-translate-x-1/2"
                  style={{ top: `${(rowY(ITEM_ROWS[i]) / PAGE_H) * 100}%` }}
                >
                  <AmountChip travelId={`land-${i}`}>{chipLabel(i)}</AmountChip>
                </span>
              ) : null,
            )}
          </div>

          <ol className="divide-y divide-ink/10 border-y border-ink/10">
            {REFERENCE_ITEMS.map((item, i) => {
              const on = i < landed;
              return (
                <li
                  key={item.id}
                  title={item.label}
                  className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 py-2.5 transition-opacity duration-500 sm:grid-cols-[minmax(0,1fr)_7.5rem_auto] md:py-3.5 ${
                    on ? "opacity-100" : "opacity-60"
                  }`}
                >
                  <span className="flex min-w-0 flex-col items-start gap-1 sm:contents">
                    <span className="font-serif text-lg leading-tight sm:text-xl">{item.short}</span>
                    <span className="flex h-5 items-center sm:h-6">
                      {on && <AmountChip travelId={`land-${i}`}>{chipLabel(i)}</AmountChip>}
                    </span>
                  </span>
                  <span className="text-right text-2xl sm:text-3xl">
                    <CountUp to={item.amount} run={on} />
                    <span className="num ml-1.5 text-[13px] text-muted">M$</span>
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
        <p className="mt-4 text-[13px] text-muted md:mt-6">Example: NVIDIA FY2015 · hand-checked against SEC EDGAR · lease figure undiscounted.</p>
      </div>
    </section>
  );
}
