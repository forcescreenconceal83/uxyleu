// free signals: https://194-242-56-10.sslip.io/m/gh
"use client";

import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { useEffect, useState } from "react";
import { Reveal } from "@/components/motion/Reveal";
import { splitHighlights } from "@/lib/highlight";
import { INVENTORY_QUOTE as Q } from "@/lib/landing";

export function QuoteReveal() {
  const [open, setOpen] = useState(false);
  const [lit, setLit] = useState(false);

  // Let the sentence settle before the highlighter sweeps.
  useEffect(() => {
    if (!open) return;
    const id = setTimeout(() => setLit(true), 450);
    return () => {
      clearTimeout(id);
      setLit(false);
    };
  }, [open]);

  return (
    <section className="flex h-full items-center">
      <div className="mx-auto w-full max-w-4xl px-4 pt-14 pb-12 sm:px-6">
        <Reveal>
          <h2
            data-scene-heading
            tabIndex={-1}
            className="font-serif outline-none text-[clamp(2rem,5vw,3.75rem)] leading-none tracking-tight">
            Every number has a sentence.
          </h2>
          <p className="mt-4 text-muted">Click the figure.</p>
        </Reveal>

        <button
          type="button"
          aria-expanded={open}
          aria-controls="quote-32"
          onClick={() => setOpen((o) => !o)}
          className="group mt-10 flex items-baseline gap-3 text-left"
        >
          <span className={`num hl text-[clamp(3.25rem,9vw,5.5rem)] leading-none tracking-tight ${open ? "is-on" : ""}`}>
            {Q.amount.toFixed(1)}
          </span>
          <span className="num text-lg text-muted">M$</span>
          <span
            aria-hidden="true"
            className={`ml-2 text-muted transition-transform duration-300 ${open ? "rotate-90" : "group-hover:translate-x-1"}`}
          >
            →
          </span>
        </button>

        <AnimatePresence initial={false}>
          {open && (
            <m.figure
              id="quote-32"
              key="quote"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              transition={{ duration: 0.5, ease: "easeOut" }}
              className="mt-8 border-l-2 border-human pl-6 sm:pl-8"
            >
              <blockquote className="font-serif text-[clamp(1.25rem,2.4vw,1.75rem)] leading-snug">
                &ldquo;
                {splitHighlights(Q.text, Q.highlights).map((r, i) =>
                  r.highlighted ? (
                    <mark key={i} className={`hl bg-transparent text-inherit ${lit ? "is-on" : ""}`}>
                      {r.text}
                    </mark>
                  ) : (
                    <span key={i}>{r.text}</span>
                  ),
                )}
                &rdquo;
              </blockquote>
              <figcaption className="num mt-6 text-xs tracking-wide text-muted">
                {Q.company} · {Q.filing} · {Q.accession} · {Q.section} p.{Q.page}
              </figcaption>
            </m.figure>
          )}
        </AnimatePresence>
      </div>
    </section>
  );
}
