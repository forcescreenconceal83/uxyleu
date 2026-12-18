// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
"use client";

import { animate, useReducedMotion } from "motion/react";
import { useEffect, useRef } from "react";
import type { Period } from "@/lib/finance/facts";
import type { PeriodResult } from "@/lib/finance/reformulation";
import type { SectionKey } from "@/lib/finance/tags";
import type { AssumptionBox } from "@/lib/reformulate/boxes";
import { FIGURE_LABEL, type Badge, type FigureKey, type ReferenceCheck } from "@/lib/finance/referenceCheck";

/** What the right column shows. */
export type Selection =
  | { kind: "item"; id: string }
  /** An open item, settled in the review panel without leaving step 4. */
  | { kind: "review"; id: string }
  | { kind: "line"; period: Period; section: SectionKey | "is" | "equity"; key: string }
  | { kind: "step"; key: "operatingIncome" | "leaseInterest" | "taxes" | "nopat" | "bottomUp" }
  | { kind: "issue"; key: string }
  | { kind: "figure"; key: FigureKey }
  | { kind: "assumptions" }
  /** One assumption box, opened in the drawer. */
  | { kind: "assumption"; key: AssumptionBox["key"] }
  /** Every mapping question of the run. */
  | { kind: "issues" }
  /** The unusual tax rate and its provisional line. */
  | { kind: "tax" };

const MINUS = "−";

/** 1642.21 → "1,642.2"; −2775.8 → "−2,775.8" (M$ shown in the column header). */
export function fmt(n: number, d = 1): string {
  const s = Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  return `${n < 0 && s !== (0).toFixed(d) ? MINUS : ""}${s}`;
}

export const signed = (n: number, d = 1) => `${n > 0 ? "+" : ""}${fmt(n, d)}`;
export const pct = (x: number, d = 1) => `${(x * 100).toFixed(d)}%`;

/** A figure that moves from its last value to the new one (0.7 s); counts up from 0 the first time. */
export function AnimatedNumber({ value, decimals = 1, className = "", format = fmt, duration = 0.8 }: { value: number; decimals?: number; className?: string; format?: (n: number, d: number) => string; duration?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const last = useRef(0);
  const reduced = useReducedMotion();
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (reduced) {
      el.textContent = format(value, decimals);
      last.current = value;
      return;
    }
    const c = animate(last.current, value, { duration, ease: "easeOut", onUpdate: (v) => (el.textContent = format(v, decimals)) });
    last.current = value;
    return () => c.stop();
  }, [value, decimals, reduced, format, duration]);
  return (
    <span ref={ref} className={`num ${className}`}>
      {format(0, decimals)}
    </span>
  );
}

/** The reference check next to a figure: ✓ within 0.5%, else the gap. Nothing for companies without a reference. */
export function RefBadge({ check, k, onOpen }: { check: ReferenceCheck | null | undefined; k: FigureKey; onOpen?: (k: FigureKey) => void }) {
  const b: Badge | undefined = check?.badges[k];
  if (!check) return null;
  const skipped = check.skipped.find((s) => s.key === k);
  if (skipped) return <span title={skipped.why} className="num text-[11px] text-muted">ref. n/a</span>;
  if (!b) return null;
  const title = `${FIGURE_LABEL[k]}: reference ${fmt(b.reference, k === "tax_rate" ? 4 : 2)} (${check.label}, ${check.variant})${b.note ? `. ${b.note}` : ""}`;
  return b.ok ? (
    <button type="button" onClick={() => onOpen?.(k)} title={title} className="num inline-flex size-[18px] items-center justify-center rounded-full bg-ok/12 text-[11px] text-ok">
      ✓<span className="sr-only">{title}</span>
    </button>
  ) : (
    <button type="button" onClick={() => onOpen?.(k)} title={`${title}. Gap ${fmt(b.gap)}`} className="text-[11px] leading-tight whitespace-nowrap text-ink underline decoration-ink/30 underline-offset-2 hover:decoration-ink">
      differs · why?
    </button>
  );
}

export function Dot({ status }: { status: "todo" | "mapping" | "confirmed" | "ok" }) {
  const cls = status === "confirmed" ? "bg-ok" : status === "mapping" ? "bg-human" : status === "ok" ? "bg-ai" : "border border-ink/30";
  const label = status === "confirmed" ? "Confirmed" : status === "mapping" ? "Needs mapping" : status === "ok" ? "Computed, to confirm" : "To do";
  return (
    <span title={label} className="inline-flex items-center">
      <span aria-hidden="true" className={`size-2 rounded-full ${cls}`} />
      <span className="sr-only">{label}</span>
    </span>
  );
}

/** Where the rate NOPAT uses comes from: the statutory rate, the effective rate, or the analyst's own. */
export const rateBasis = (p: PeriodResult): "effective" | "statutory" | "analyst" => {
  const t = p.nopat.taxRate;
  const same = (x: number | null) => x !== null && Math.abs(t - x) < 1e-9;
  // A provisional line normalises the rate at the statutory one (the effective rate after it is that rate too).
  if (p.provisionalTax) return same(p.provisionalTax.rate) ? "statutory" : "analyst";
  if (same(p.taxSanity.rate)) return "effective";
  return same(p.statements.statutoryRate.value) ? "statutory" : "analyst";
};

/** "−119.8%": a rate with its sign (a proper minus). */
export const signedPct = (x: number, d = 1) => `${x < 0 ? MINUS : ""}${Math.abs(x * 100).toFixed(d)}%`;

/**
 * The tax rates, kept apart: the real effective rate (reported tax ÷ pre-tax income, after the tax items
 * taken out), with its sign and whether it is unusual; then the rate NOPAT uses and where it comes from.
 */
export function TaxRates({ effective, unusual, used, basis }: { effective: number | null; unusual: boolean; used: number; statutory?: number; basis: "effective" | "statutory" | "analyst" }) {
  return (
    <div className="mt-2 space-y-1 text-[14px]">
      <p className="flex items-baseline justify-between gap-3">
        <span className="text-muted">Effective rate (tax ÷ pre-tax income)</span>
        <span className="flex items-baseline gap-2">
          <span className="num">{effective === null ? "—" : signedPct(effective)}</span>
          {unusual && <span className="rounded-full bg-bad/10 px-2 py-0.5 text-[12px] text-bad">unusual</span>}
        </span>
      </p>
      <p className="flex items-baseline justify-between gap-3">
        <span className="text-muted">Rate used</span>
        <span className="num">
          {pct(used)} <span className="font-sans text-[13px] text-muted">({basis === "statutory" ? "statutory" : basis === "effective" ? "effective" : "set by the analyst"})</span>
        </span>
      </p>
    </div>
  );
}

