// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
"use client";

import type { BalanceTable, BalanceRow } from "@/lib/reformulate/scene";
import { fmt, signed, type Selection } from "./shared";

const cell = (v: number | null, sign = false) => (v === null ? "—" : sign ? (v === 0 ? "0.0" : signed(v)) : fmt(v));

/**
 * Chapter ②'s detail: "Reported | Reclassification | Economic" for every
 * balance-sheet line. Totals: reported = equity, reclassification = net debt,
 * economic = NOA; then net debt + equity = total capital. A click on a line
 * shows its XBRL tag, period, accession and conversion in the right column.
 */
export function CapitalTable({ t, period, onSelect, pillFor }: { t: BalanceTable; period: "current" | "prior"; onSelect: (s: Selection) => void; pillFor?: (r: BalanceRow) => { text: string; tone: "ai" | "human" } | null }) {
  const pick = (r: BalanceRow) => {
    if (r.kind === "lease") return onSelect({ kind: "step", key: "leaseInterest" });
    if (r.line && r.section) onSelect({ kind: "line", period, section: r.section as "ca", key: r.line.key });
  };
  return (
    <div className="mt-6">
      <table className="w-full border-collapse text-[17px]">
        <caption className="mb-2 text-left text-[12px] font-medium tracking-wide text-muted uppercase">Every row adds across · every column adds down (M$)</caption>
        <thead>
          <tr className="border-b border-line text-[14px] text-muted">
            <th className="py-1.5 text-left font-normal" />
            <th className="w-[8rem] py-1.5 text-right font-normal">Reported</th>
            <th className="w-[10rem] py-1.5 text-right font-normal">Reclassification</th>
            <th className="w-[8rem] py-1.5 text-right font-normal">Economic</th>
          </tr>
        </thead>
        <tbody>
          {t.rows.map((r, i) => {
            const heading = r.group && r.group !== t.rows[i - 1]?.group ? r.group : null;
            const clickable = r.kind === "line" || r.kind === "lease" || r.kind === "unclassified";
            const pill = pillFor?.(r) ?? null;
            return [
              heading && (
                <tr key={`h-${r.group}`}>
                  <td colSpan={4} className="pt-3 pb-1 text-[12px] font-medium tracking-wide text-muted uppercase">
                    {heading}
                  </td>
                </tr>
              ),
              <tr key={r.id} onClick={() => clickable && pick(r)} className={`border-b border-line align-top ${clickable ? "cursor-pointer hover:bg-ink/4" : ""} ${r.kind === "total" ? "border-t-2 border-ink/20 bg-surface" : ""} ${r.kind === "rounding" ? "text-muted" : ""}`}>
                <td className="py-1.5 pr-3">
                  <span className={`leading-snug ${r.kind === "total" ? "font-medium" : ""}`}>
                    {r.kind === "unclassified" && <span className="mr-1 rounded-sm bg-human/40 px-1 text-[11px]">?</span>}
                    {r.label}
                  </span>
                  {pill && <span className={`ml-2 inline-block rounded-full px-2 py-0.5 align-middle text-[12px] ${pill.tone === "ai" ? "bg-ai/10 text-ai" : "bg-human/45 text-ink"}`}>{pill.text}</span>}
                  {r.note && <span className="block text-[14px] leading-snug text-muted">{r.note}</span>}
                  {r.line?.printed && !r.line.source && <span className="block text-[13px] text-muted">printed {r.line.printed.page ? `p.${r.line.printed.page}` : ""}{r.line.printed.extensionTag ? ` · ${r.line.printed.extensionTag}` : ""}</span>}
                </td>
                <td className="num py-2 text-right text-[18px]">{cell(r.show.r)}</td>
                <td className="num py-2 text-right text-[18px]">{cell(r.show.a, true)}</td>
                <td className="num py-2 text-right text-[18px]">{cell(r.show.d)}</td>
              </tr>,
            ];
          })}
        </tbody>
      </table>
      <table className="mt-4 w-full max-w-xl border-collapse text-[17px]">
        <caption className="mb-1 text-left text-[12px] font-medium tracking-wide text-muted uppercase">Financed by</caption>
        <tbody>
          {t.financing.map((f) => (
            <tr key={f.id} className={`border-b border-line ${f.kind === "total" ? "border-t-2 border-ink/20 bg-surface" : ""} ${f.kind === "rounding" ? "text-muted" : ""}`}>
              <td className="py-1.5 pr-3">
                <span className={f.kind === "total" ? "font-medium" : ""}>
                  {f.kind === "total" ? "═ " : f.id === "equity" ? "+ " : ""}
                  {f.label}
                  {f.kind === "total" && <span className={`ml-2 ${t.ok ? "text-ok" : "text-bad"}`}>{t.ok ? "= NOA ✓" : "≠ NOA"}</span>}
                </span>
                {f.note && <span className="block text-[14px] text-muted">{f.note}</span>}
              </td>
              <td className="num py-2 text-right text-[18px]">{fmt(f.show)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-[12px] text-muted">{t.roundingNote ? "Figures computed unrounded; display rounded to 0.1." : "Display rounded to 0.1."}</p>
    </div>
  );
}
