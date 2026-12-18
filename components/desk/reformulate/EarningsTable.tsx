// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
"use client";

import { useState } from "react";
import { sourceLabel } from "@/lib/ai/evaluate";
import type { Treatment } from "@/lib/ai/prompts/classify";
import type { PeriodResult } from "@/lib/finance/reformulation";
import { outcomeEffect, type EarningsTable as Table, type TableRow } from "@/lib/reformulate/scene";
import type { SourceTarget } from "./DetailPanel";
import { fmt, signed } from "./shared";

const cell = (v: number | null, sign = false) => (v === null ? "—" : sign ? (v === 0 ? "0.0" : signed(v)) : fmt(v));

/** The button's word: a location question is answered "inside" or "below" operating income. */
const word = (t: Treatment, location: boolean) =>
  location ? (t === "no adjustment" ? "Below operating income (already excluded)" : `Inside operating income (${t === "remove from operating income" ? "remove" : "add back"})`) : t === "no adjustment" ? "Keep as reported" : t === "remove from operating income" ? "Remove" : t === "reclassify (e.g. tax, not operating)" ? "Take out of tax" : "Add back";

function Settle({ row, onSettle }: { row: TableRow; onSettle: (id: string, t: Treatment, reason: string) => string | null }) {
  const o = row.open!;
  const adjusting = o.outcomes.find((x) => outcomeEffect(x.treatment, o.amountM) !== 0)?.treatment ?? (o.outcomes.some((x) => x.treatment === "reclassify (e.g. tax, not operating)") ? "reclassify (e.g. tax, not operating)" : "add back to operating income");
  const [pick, setPick] = useState<Treatment | null>(null);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="mt-1">
      <div className="flex flex-wrap gap-1.5">
        {([adjusting, "no adjustment"] as Treatment[]).map((t) => (
          <button key={t} type="button" aria-pressed={pick === t} onClick={() => (setPick(t), setErr(null))} className={`rounded-full border px-2.5 py-0.5 text-[12px] ${pick === t ? "border-ink bg-human" : "border-ink/30 bg-canvas"}`}>
            {word(t, !!o.location)}
          </button>
        ))}
      </div>
      {pick && (
        <form
          className="mt-1.5 flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setErr(onSettle(o.id, pick, reason));
          }}
        >
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (required, kept in the journal)" className="min-w-0 flex-1 rounded-md border border-line px-2 py-1 text-[12px]" />
          <button type="submit" className="rounded-full bg-human px-3 py-0.5 text-[12px] font-medium">
            {word(pick, !!o.location)}
          </button>
          {err && <p className="w-full text-[12px] text-bad">{err}</p>}
        </form>
      )}
    </div>
  );
}

/**
 * Chapter ①'s detail: "Reported | Adjustments | Adjusted". Every row adds
 * across and every column adds down in the displayed rounding (a "Rounding"
 * row carries any difference). Linked to the scene: hover highlights the same
 * step; a click opens its source in the right column.
 */
export function EarningsTable({
  table,
  p,
  hoverId,
  onHover,
  onPick,
  onOpen,
  onSettle,
  rangeText,
}: {
  table: Table;
  p: PeriodResult;
  hoverId: string | null;
  onHover: (id: string | null) => void;
  onPick: (id: string) => void;
  onOpen: (t: SourceTarget) => void;
  onSettle: (id: string, t: Treatment, reason: string) => string | null;
  rangeText: string | null;
}) {
  const n = p.nopat;
  const ok = Math.abs(n.checkM) <= 0.05;
  const rowClass = (r: TableRow) =>
    r.kind === "subtotal" || r.kind === "nopat"
      ? "border-t-2 border-ink/20 bg-surface"
      : r.kind === "rounding"
        ? "text-muted"
        : r.kind === "before"
          ? "text-ink/80"
          : (r.kind === "provisionalTax" && r.by === "open") || (r.kind === "open" && r.location)
            ? "bg-[repeating-linear-gradient(135deg,rgb(15_23_42/0.06)_0_4px,transparent_4px_8px)]"
            : r.kind === "excluded"
              ? "text-ink/60"
              : "";
  return (
    <div className="mt-6">
      <table className="w-full border-collapse text-[17px]">
        <caption className="mb-2 text-left text-[12px] font-medium tracking-wide text-muted uppercase">Every row adds across · every column adds down (M$)</caption>
        <thead>
          <tr className="border-b border-line text-[14px] text-muted">
            <th className="py-1.5 text-left font-normal" />
            <th className="w-[8rem] py-1.5 text-right font-normal">Reported</th>
            <th className="w-[9rem] py-1.5 text-right font-normal">Adjustments</th>
            <th className="w-[8rem] py-1.5 text-right font-normal">Adjusted</th>
          </tr>
        </thead>
        <tbody>
          {table.rows.map((r) => {
            const linked = r.id === "tax" || r.id === "lease" || r.id === "provisionalTax" || !!r.itemId;
            const on = hoverId !== null && hoverId === r.id;
            return (
              <tr
                key={r.id}
                onMouseEnter={() => linked && onHover(r.id)}
                onMouseLeave={() => linked && onHover(null)}
                onClick={() => linked && onPick(r.id)}
                className={`border-b border-line align-top ${rowClass(r)} ${linked ? "cursor-pointer hover:bg-ink/4" : ""} ${on ? "bg-human/25" : ""}`}
              >
                <td className="py-2 pr-3">
                  <span className={`leading-snug ${r.kind === "nopat" ? "font-serif text-[17px] font-semibold" : r.kind === "subtotal" ? "font-medium" : ""}`}>
                    {r.kind === "nopat" ? "═ NOPAT" : r.label}
                    {r.kind === "excluded" && <span className="ml-2 rounded-full border border-line px-1.5 py-px align-middle text-[11px] text-muted">kept out</span>}
                  </span>
                  {(r.note || r.source) && (
                    <span className="block text-[14px] leading-snug text-muted">
                      {r.note}
                      {r.source && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpen({ title: r.source!.title, sectionId: r.source!.sectionId, blockIndex: r.source!.blockIndex, quote: r.source!.quote, page: r.source!.page });
                          }}
                          className="num ml-2 rounded-sm border border-line px-1 text-[11px] text-ink hover:bg-human/30"
                        >
                          {sourceLabel(r.source.sectionId, r.source.page)} ↗
                        </button>
                      )}
                    </span>
                  )}
                  {r.kind === "nopat" && rangeText && <span className="mt-1 inline-block rounded-sm bg-human/45 px-1.5 py-0.5 text-[12px]">{rangeText}</span>}
                  {r.kind === "open" && (
                    <div onClick={(e) => e.stopPropagation()}>
                      <Settle row={r} onSettle={onSettle} />
                    </div>
                  )}
                </td>
                <td className="num py-2 text-right text-[18px]">{cell(r.show.r)}</td>
                <td className="num py-2 text-right text-[18px]">
                  {r.kind === "open" && r.open ? (
                    <span className="text-muted">
                      ({signed(r.ifAdjustedM ?? -r.trueR)})<span className="block font-sans text-[11px]">{r.location ? "if inside · to decide" : "to decide"}</span>
                    </span>
                  ) : (
                    cell(r.show.a, true)
                  )}
                </td>
                <td className={`num py-2 text-right ${r.kind === "nopat" ? "text-[20px] text-ai" : "text-[18px]"}`}>{cell(r.show.d)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-2 flex flex-wrap justify-between gap-2 text-[12px] text-muted">
        <span>{table.roundingNote ? "Figures computed unrounded; display rounded to 0.1." : "Display rounded to 0.1."}</span>
        <span className={ok ? "text-ok" : "text-bad"}>
          Same NOPAT from net income: <span className="num">{fmt(n.bottomUpM)}</span> {ok ? "✓" : `Δ ${fmt(n.checkM)}`}
        </span>
      </p>
    </div>
  );
}
