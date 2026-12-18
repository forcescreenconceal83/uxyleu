// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
"use client";

import type { FigureKey } from "@/lib/peers/basic";
import { BASIC_LABEL } from "@/lib/peers/basic";
import type { PeerTable } from "@/lib/peers/scene";

const HATCH = "bg-[repeating-linear-gradient(135deg,rgb(15_23_42/0.06)_0_4px,transparent_4px_8px)]";

export interface CellTarget {
  column: string;
  row: FigureKey;
}

/**
 * Chapter ②: Company (economic) | Company (basic) | Peer median | each peer, for the six figures.
 * The peers and the basic column carry the "basic: no footnote adjustments" label; every cell
 * opens its source and calculation in the drawer; an n/m cell says why under the table.
 */
export function PeersTable({ t, onOpen, note }: { t: PeerTable; onOpen: (c: CellTarget) => void; note: string }) {
  const peers = t.columns.filter((c) => c.kind === "peer");
  const nms = t.columns.filter((c) => c.figures?.nm || c.status?.startsWith("error"));
  return (
    <div className="mt-6">
      <div className="scroll-light overflow-x-auto">
        <table className="w-full min-w-[900px] table-fixed text-[15px]">
          <colgroup>
            <col className="w-[13.5rem]" />
            {t.columns.map((c) => (
              <col key={c.id} />
            ))}
          </colgroup>
          <thead className="text-[13px] text-muted">
            <tr>
              <th />
              <th colSpan={2} className="border-b border-line pb-1 text-left font-normal">
                {t.columns[0].head}
              </th>
              <th colSpan={1 + peers.length} className="border-b border-line pb-1 text-left font-normal">
                Peers · <span className="rounded-full bg-surface px-2 py-0.5 text-ink">{BASIC_LABEL}</span>
              </th>
            </tr>
            <tr className="align-bottom">
              <th />
              {t.columns.map((c) => (
                <th key={c.id} scope="col" className={`px-1 pt-2 pb-1.5 text-right font-normal ${c.kind === "economic" ? "bg-ai/5" : c.kind === "median" ? "bg-surface" : ""}`}>
                  <span className={`block truncate text-[14px] ${c.kind === "peer" ? "text-ink" : "font-medium text-ink"}`} title={c.figures?.name ?? c.head}>
                    {c.kind === "economic" ? "Economic" : c.kind === "basic" ? "Basic" : c.head}
                  </span>
                  <span className="block text-[11px] leading-tight">{c.kind === "economic" ? "with footnotes" : c.kind === "basic" ? "like the peers" : c.kind === "median" ? `of ${t.medianOf}` : "basic"}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {t.rows.map((row) => (
              <tr key={row.key} className="border-t border-line">
                <th scope="row" className="py-2 pr-3 text-left font-normal" title={row.what}>
                  {row.label}
                </th>
                {row.cells.map((cell, i) => {
                  const c = t.columns[i];
                  const nmCell = !cell.ratio.ok && cell.text === "n/m";
                  const neg = cell.ratio.ok && cell.ratio.value < 0 && (row.key === "spread" || row.key === "economicEarnings");
                  return (
                    <td key={c.id} className={`p-0 text-right ${c.kind === "economic" ? "bg-ai/5" : c.kind === "median" ? "bg-surface" : ""}`}>
                      <button
                        type="button"
                        onClick={() => onOpen({ column: c.id, row: row.key })}
                        title={cell.ratio.ok ? `${c.kind === "economic" ? "economic" : BASIC_LABEL} · click for the source` : cell.ratio.nm}
                        className={`num block w-full px-1 py-2 text-right hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-ai ${nmCell ? `${HATCH} text-muted` : neg ? "text-bad" : c.kind === "median" ? "font-medium text-ink" : "text-ink"}`}
                      >
                        {cell.text}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-[13px] text-muted">Economic earnings in M$ · ratios on ending balances · WACC: the run&apos;s risk-free rate and ERP, each company&apos;s own beta and debt.</p>
      {nms.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-[13px] text-muted">
          {nms.map((c) => (
            <li key={c.id}>
              <span className="text-ink">{c.figures?.name ?? c.head}</span> n/m: {c.figures?.nm ?? c.status}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 max-w-[90ch] rounded-sm border-l-4 border-l-ai bg-surface px-3 py-2 text-[15px] leading-snug text-ink">{note}</p>
    </div>
  );
}
