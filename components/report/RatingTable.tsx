// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
import type { ReportModel } from "@/lib/report/model";
import { F } from "./FigLink";

const signed = (x: number) => `${x > 0 ? "+" : x < 0 ? "−" : ""}${Math.abs(x).toFixed(2).replace(/\.?0+$/, "") || "0"}`;

/**
 * The rule table: each criterion with the rule or quintile that fired, the figures behind it
 * (each linked to its source), its grade and its contribution (grade − 3) / 2; then the
 * diagnostics, shown and never scored. An n/m criterion says why.
 */
export function RatingTable({ detail, compact = false, onPick }: { detail: ReportModel["ratingDetail"]; compact?: boolean; onPick?: (key: string) => void }) {
  const cell = compact ? "py-1 pr-2" : "py-2 pr-3";
  return (
    <div>
      <table className={`w-full border-collapse text-left ${compact ? "text-[11px]" : "text-[14px]"}`}>
        <thead>
          <tr className={`border-b border-ink/25 tracking-wide text-muted uppercase ${compact ? "text-[9px]" : "text-[11px]"}`}>
            <th scope="col" className={`${cell} font-medium`}>Criterion</th>
            <th scope="col" className={`${cell} font-medium`}>Rule or quintile hit</th>
            <th scope="col" className={`${cell} font-medium`}>Figures used</th>
            <th scope="col" className={`${cell} text-right font-medium`}>Grade</th>
            <th scope="col" className={`${cell} text-right font-medium`}>Contribution</th>
          </tr>
        </thead>
        <tbody>
          {detail.criteria.map((c) => (
            <tr key={c.key} className="report-row border-t border-line align-top">
              <th scope="row" className={`${cell} font-normal`}>
                {onPick ? (
                  <button type="button" onClick={() => onPick(c.key)} className={`text-left hover:underline ${compact ? "font-medium" : "font-serif text-[17px]"}`}>
                    {c.name}
                  </button>
                ) : (
                  <span className={compact ? "font-medium" : "font-serif text-[17px]"}>{c.name}</span>
                )}
                {!compact && <span className="block text-[12px] leading-snug text-muted">{c.what}</span>}
              </th>
              <td className={cell}>
                {c.hit ? (
                  <>
                    <span className="rounded-sm bg-ai/15 px-1 font-medium">{c.key === "quality" ? `Rule ${c.hit.id} · ${c.hit.label}` : c.hit.label}</span>
                    <span className={`block leading-snug text-muted ${compact ? "text-[10px]" : "text-[12px]"}`}>{c.hit.text}</span>
                  </>
                ) : (
                  <span className="text-muted">n/m — {c.nm}</span>
                )}
                {c.notes.map((n) => (
                  <span key={n} className={`block leading-snug text-muted ${compact ? "text-[10px]" : "text-[12px]"}`}>
                    {n}
                  </span>
                ))}
              </td>
              <td className={cell}>
                <ul className={`leading-snug ${compact ? "text-[10px]" : "text-[13px]"}`}>
                  {c.figures.map((g) => (
                    <li key={g.label} className="flex justify-between gap-3">
                      <span className="text-muted">{g.label}</span>
                      <F f={g.value} className="whitespace-nowrap" />
                    </li>
                  ))}
                </ul>
              </td>
              <td className={`${cell} num text-right ${compact ? "text-[13px]" : "text-[22px]"}`}>{c.grade ?? "n/m"}</td>
              <td className={`${cell} num text-right ${compact ? "text-[11px]" : "text-[15px]"}`}>{c.contribution === null ? "—" : signed(c.contribution)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className={`mt-3 border-t border-line pt-2 ${compact ? "text-[10.5px]" : "text-[13px]"}`}>
        <p className={`tracking-wide text-muted uppercase ${compact ? "text-[9px]" : "text-[11px]"}`}>Diagnostics · shown, not scored</p>
        <dl className={`mt-1 grid gap-x-6 gap-y-1 ${compact ? "grid-cols-5" : "grid-cols-[repeat(auto-fit,minmax(11rem,1fr))]"}`}>
          {detail.diagnostics.map((d) => (
            <div key={d.label} title={d.nm ?? d.formula}>
              <dt className="text-muted">{d.label}</dt>
              <dd className={compact ? "text-[12px]" : "text-[17px]"}>
                <F f={d.value} />
              </dd>
              {!compact && <dd className="text-[11px] leading-snug text-muted">{d.nm ?? d.formula}</dd>}
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
