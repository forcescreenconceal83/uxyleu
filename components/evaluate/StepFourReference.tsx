"use client";

import { useFacts } from "@/components/desk/reformulate/useFacts";
import { settledRowsFrom } from "@/lib/finance/adjustments";
import { FIGURE_LABEL, checkReference, referenceKeysFor, type FigureKey } from "@/lib/finance/referenceCheck";
import { computeReformulation } from "@/lib/finance/reformulation";
import { referenceAssumptionsFor, reformulateState } from "@/lib/reformulate/decisions";
import { dataDefaults } from "@/lib/reformulate/defaults";
import type { StoredRun } from "@/lib/runFile";

const n1 = (x: number, d = 1) => `${x < 0 ? "−" : ""}${Math.abs(x).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d })}`;
const sg = (x: number) => `${x > 0 ? "+" : ""}${n1(x)}`;
const pct = (x: number, d = 2) => `${(x * 100).toFixed(d)}%`;

/**
 * Step 4 against the reference figures computed outside the app (lib/reference),
 * with the reference calculation's own fixed assumptions so the figures are
 * comparable; then what the desk's data-driven defaults change.
 */
export function StepFourReference({ accession, run }: { accession: string; run: StoredRun }) {
  const keys = referenceKeysFor(accession);
  const facts = useFacts(run.filing?.cik ?? "", accession);
  if (!keys || !run.filing) return null;
  if (facts.status !== "ready") return <p className="mt-6 text-[14px] text-muted">{facts.status === "error" ? facts.error : "Loading the XBRL statements for the step-4 reference check…"}</p>;

  const rows = settledRowsFrom(run);
  const base = referenceAssumptionsFor(keys.current);
  const choices = reformulateState(run.journal, base).choices;
  const r = computeReformulation(facts.facts, rows, base, choices);
  const check = checkReference(accession, "current", r.current, r.items, base);
  if (!check) return null;
  const d = dataDefaults({ facts: facts.facts, current: r.current.statements, prior: r.prior?.statements ?? null, regime: r.current.lease.regime.regime, capitalise: !!r.items.capitalise, fred: null });
  const rd = computeReformulation(facts.facts, rows, d.assumptions, choices);
  const changed: string[] = [];
  if (Math.abs(d.assumptions.leaseRate - base.leaseRate) > 1e-9 && r.current.lease.capitalised) changed.push(`lease rate ${pct(d.assumptions.leaseRate)} ${d.meta.leaseRate?.pill ?? ""}`.trim());
  if (d.assumptions.thereafterYears !== base.thereafterYears && r.current.lease.capitalised) changed.push(`“thereafter” over ${d.assumptions.thereafterYears} years`);
  if (d.assumptions.operatingCashPct !== base.operatingCashPct) changed.push(`operating cash ${pct(d.assumptions.operatingCashPct, 0)} of sales`);
  const dNopat = rd.current.nopat.topDownM - r.current.nopat.topDownM;
  const dNoa = rd.current.bs.noaM - r.current.bs.noaM;
  const badges = Object.values(check.badges).filter((b): b is NonNullable<typeof b> => !!b);
  const ok = badges.filter((b) => b.ok).length;
  const decimals = (k: FigureKey) => (k === "tax_rate" ? 4 : 2);

  return (
    <div className="mt-8">
      <h3 className="font-serif text-lg">Reference check · step 4 figures</h3>
      <p className="mt-1 text-[14px] text-muted">
        {check.label}, {check.variant} variant, against the reference figures computed outside the app from the 10-K statements. Computed with the reference calculation&apos;s fixed assumptions for comparability: lease rate {pct(base.leaseRate)}, “thereafter” over {base.thereafterYears} years, operating cash {pct(base.operatingCashPct, 0)} of sales, effective tax rate.
      </p>
      <p className="mt-2 text-[15px]">
        {ok} of {badges.length} figures within 0.5%.
      </p>
      <table className="mt-2 w-full text-[13px]">
        <thead>
          <tr className="border-b border-line text-left text-[12px] text-muted">
            <th className="py-1 font-normal">Figure</th>
            <th className="py-1 pl-6 text-right font-normal">This run</th>
            <th className="py-1 pl-6 text-right font-normal">Reference</th>
            <th className="py-1 pl-4 font-normal">Check</th>
          </tr>
        </thead>
        <tbody>
          {badges.map((b) => (
            <tr key={b.key} className="border-b border-ink/8 align-top">
              <td className="py-1.5 pr-3">{FIGURE_LABEL[b.key]}</td>
              <td className="num py-1.5 pl-6 text-right whitespace-nowrap">{n1(b.ours, decimals(b.key))}</td>
              <td className="num py-1.5 pl-6 text-right whitespace-nowrap">{n1(b.reference, decimals(b.key))}</td>
              <td className="py-1.5 pl-4">
                {b.ok ? (
                  <span className="text-ok">✓{b.note ? ` · ${b.note}` : ""}</span>
                ) : (
                  <span>
                    gap <span className="num">{n1(b.gap, decimals(b.key))}</span>
                    {b.relative !== null && <span className="num text-muted"> ({(b.relative * 100).toFixed(2)}%)</span>} — {b.causes[0]}
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 text-[14px]">
        <span className="text-muted">With the desk&apos;s data-driven defaults</span>
        {changed.length ? ` (${changed.join(", ")})` : ""}: NOPAT <span className="num">{n1(rd.current.nopat.topDownM)}</span> ({sg(dNopat)}), NOA <span className="num">{n1(rd.current.bs.noaM)}</span> ({sg(dNoa)}).
      </p>
    </div>
  );
}
