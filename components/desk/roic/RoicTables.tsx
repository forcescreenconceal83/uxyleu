// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
"use client";

import type { DupontTable as Table, AmountRow, RatioRow, WaccRow } from "@/lib/roic/scene";
import { ratioText } from "@/lib/roic/scene";
import type { RoicAssumptionKey } from "@/lib/roic/wacc";
import { fmt, signed } from "../reformulate/shared";

const HATCH = "bg-[repeating-linear-gradient(135deg,rgb(15_23_42/0.06)_0_4px,transparent_4px_8px)]";

function AmountRows({ rows }: { rows: AmountRow[] }) {
  return (
    <>
      {rows.map((r) => (
        <tr key={r.id} className={r.kind === "total" ? "border-t-2 border-line bg-surface font-medium" : r.kind === "rounding" ? "text-[13px] text-muted" : "border-t border-line"}>
          <td className="py-1.5 pr-3">
            {r.label}
            {r.note && <span className="block text-[13px] leading-snug font-normal text-muted">{r.note}</span>}
          </td>
          <td className="num py-1.5 text-right">{fmt(r.show.r)}</td>
          <td className="num py-1.5 text-right text-ai">{r.show.a ? signed(r.show.a) : "—"}</td>
          <td className="num py-1.5 text-right">{fmt(r.show.e)}</td>
        </tr>
      ))}
    </>
  );
}

function RatioCell({ r, kind }: { r: RatioRow["reported"]; kind: RatioRow["kind"] }) {
  return (
    <td className="num py-1.5 text-right" title={r.ok ? undefined : r.nm}>
      {ratioText(r, kind)}
    </td>
  );
}

/**
 * Chapter ① table: the amounts behind the ratios (Reported | Adjustments | Economic, every
 * row adds across, every column adds down), then the alternative DuPont rows, reported and
 * economic. An n/m cell says why under its row.
 */
export function DupontTable({ t, year }: { t: Table; year: string }) {
  // Each n/m reason is written once, under the first row it applies to.
  const seen = new Set<string>();
  const reasonsOf = new Map(
    t.ratios.map((r) => {
      const all = [...new Set([r.economic, r.reported].filter((x) => !x.ok).map((x) => (x.ok ? "" : x.nm)))];
      const fresh = all.filter((x) => !seen.has(x));
      for (const x of all) seen.add(x);
      return [r.id, { fresh, repeated: all.length > fresh.length }];
    }),
  );
  return (
    <div className="mt-6 grid grid-cols-1 gap-8 min-[1300px]:grid-cols-2">
      <table className="w-full text-[15px]">
        <caption className="mb-2 text-left text-[13px] text-muted">
          {year} · every row adds across · every column adds down (M$)
        </caption>
        <thead className="text-[13px] text-muted">
          <tr>
            <th className="text-left font-normal" />
            <th className="w-[8rem] text-right font-normal">Reported</th>
            <th className="w-[8rem] text-right font-normal">Adjustments</th>
            <th className="w-[8rem] text-right font-normal">Economic</th>
          </tr>
        </thead>
        <tbody>
          <AmountRows rows={t.earnings} />
          <tr>
            <td colSpan={4} className="pt-4" />
          </tr>
          <AmountRows rows={t.capital} />
        </tbody>
      </table>
      <table className="w-full text-[15px]">
        <caption className="mb-2 text-left text-[13px] text-muted">Alternative DuPont · NOPAT margin × turnover = ROIC; ROE = ROIC + spread × leverage − one-off / equity</caption>
        <thead className="text-[13px] text-muted">
          <tr>
            <th className="w-6 font-normal" />
            <th className="text-left font-normal" />
            <th className="w-[7rem] text-right font-normal">Reported</th>
            <th className="w-[7rem] text-right font-normal">Economic</th>
          </tr>
        </thead>
        <tbody>
          {t.ratios.map((r) => (
            <tr key={r.id} className={`align-top ${r.total ? "border-t-2 border-line bg-surface font-medium" : "border-t border-line"}`}>
              <td className="num py-1.5 text-muted">{r.op ?? ""}</td>
              <td className="py-1.5 pr-3">
                {r.label}
                {reasonsOf.get(r.id)!.fresh.map((why) => (
                  <span key={why} className="block text-[13px] leading-snug font-normal text-muted">
                    n/m: {why}
                  </span>
                ))}
                {reasonsOf.get(r.id)!.repeated && <span className="block text-[13px] leading-snug font-normal text-muted">n/m: as above</span>}
              </td>
              <RatioCell r={r.reported} kind={r.kind} />
              <RatioCell r={r.economic} kind={r.kind} />
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Chapter ②: the WACC build-up, each input with its source pill and its calculation; an input opens its drawer. */
export function WaccTable({ rows, onOpen }: { rows: WaccRow[]; onOpen: (k: RoicAssumptionKey) => void }) {
  return (
    <table className="mt-5 w-full text-[15px]">
      <thead className="text-[13px] text-muted">
        <tr>
          <th className="text-left font-normal" />
          <th className="w-[9rem] text-right font-normal">Value</th>
          <th className="pl-6 text-left font-normal">How it was obtained</th>
          <th className="w-[16rem] text-left font-normal">Source</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id} className={`align-top ${r.total ? "border-t-2 border-line bg-surface font-medium" : "border-t border-line"} ${r.open ? HATCH : ""}`}>
            <td className="py-2 pr-3">
              {r.key ? (
                <button type="button" onClick={() => onOpen(r.key!)} className="text-left underline decoration-ink/25 underline-offset-4 hover:decoration-ink">
                  {r.label}
                </button>
              ) : (
                r.label
              )}
            </td>
            <td className={`num py-2 text-right ${r.edited ? "" : r.key ? "text-ai" : ""}`}>
              <span className={r.edited ? "rounded-sm bg-human/55 px-1" : ""}>{r.value}</span>
            </td>
            <td className="num py-2 pl-6 text-[13px] leading-snug text-muted">{r.calc}</td>
            <td className="py-2">{r.pill && <span className={`inline-block rounded-full px-2 py-0.5 text-[12px] ${r.open ? "bg-human text-ink" : r.edited ? "bg-human/45 text-ink" : "bg-ai/10 text-ai"}`}>{r.pill}</span>}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
