import type { Comparison } from "@/lib/ai/evaluate";
import { formatM } from "@/lib/format";

// Found / missed / extra against a hand-checked reference set. Items outside
// the set are "extra – to review", not errors (the set is not exhaustive).
export function ReferenceCheck({ comparison, tone = "paper" }: { comparison: Comparison; tone?: "paper" | "ink" }) {
  const mute = tone === "paper" ? "text-muted" : "text-night-mute";
  const rule = tone === "paper" ? "border-ink/8" : "border-white/8";
  const s = comparison.summary;
  return (
    <div>
      <p className="text-[15px]">
        {s.amountAgreement} of {s.references} found · {s.missed} missed · {s.extra} extra to review · same source for {s.sourceAgreement} of {s.references}
      </p>
      <table className="mt-2 w-full text-[13px]">
        <tbody>
          {comparison.found.map((f) => (
            <tr key={f.reference.id} className={`border-b ${rule}`}>
              <td className="py-1.5 pr-3"><span aria-hidden="true" className="mr-1.5 inline-block size-2 rounded-full bg-ok" />Found</td>
              <td className="py-1.5 pr-3">{f.reference.short}</td>
              <td className="num py-1.5 pr-3 text-right">{formatM(f.reference.amount)}</td>
              <td className={`py-1.5 ${f.sourceAgree ? mute : ""}`}>{f.sourceAgree ? `same source, p.${f.reference.page}` : f.verdict.replace("found · ", "")}</td>
            </tr>
          ))}
          {comparison.missed.map((m) => (
            <tr key={m.id} className={`border-b ${rule}`}>
              <td className="py-1.5 pr-3"><span aria-hidden="true" className="mr-1.5 inline-block size-2 rounded-full bg-bad" />Missed</td>
              <td className="py-1.5 pr-3">{m.short}</td>
              <td className="num py-1.5 pr-3 text-right">{formatM(m.amount)}</td>
              <td className={`py-1.5 ${mute}`}>reference p.{m.page}</td>
            </tr>
          ))}
          {comparison.extra.map((e) => (
            <tr key={e.id} className={`border-b ${rule}`}>
              <td className={`py-1.5 pr-3 ${mute}`}>To review</td>
              <td className="py-1.5 pr-3">{e.label}</td>
              <td className="num py-1.5 pr-3 text-right">{e.amountM === null ? "—" : formatM(e.amountM)}</td>
              <td className={`py-1.5 ${mute}`}>p.{e.page ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
