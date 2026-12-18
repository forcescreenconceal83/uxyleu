// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
"use client";

import { useState } from "react";
import type { Confidence } from "@/lib/report/confidence";
import { CONFIDENCE_SCALE } from "@/lib/report/confidence";
import { formatBand, formatThreshold } from "@/lib/report/decisions";
import type { ReportModel } from "@/lib/report/model";
import { universeLabel, type QuintileFile } from "@/lib/report/quintiles";
import { DEFAULT_NEUTRAL_BAND, NEUTRAL_BAND_MAX, PILL, unitText, type Rating } from "@/lib/report/rating";
import { F } from "@/components/report/FigLink";
import type { ReportData } from "@/components/report/useReportData";
import { History } from "../reformulate/DetailPanel";

const H = ({ children }: { children: React.ReactNode }) => <h3 className="mt-4 text-[12px] font-medium tracking-wide text-muted uppercase">{children}</h3>;
const Pill = ({ edited, children }: { edited?: boolean; children: React.ReactNode }) => <span className={`inline-block rounded-full px-2 py-0.5 text-[12px] ${edited ? "bg-human/45 text-ink" : "bg-ai/10 text-ai"}`}>{children}</span>;
const toInput = (u: number) => String(+(u * 100).toFixed(4));
const fromInput = (s: string) => (s.trim() && Number.isFinite(Number(s)) ? Number(s) / 100 : null);

/**
 * The neutral band u in the drawer: what it does, why this default, this run's figures, the
 * band to edit with a live preview of the rating (nothing saved), then Apply with a reason,
 * Revert to the default, and the history.
 */
export function BandDrawer({ data, onClose }: { data: ReportData; onClose: () => void }) {
  const current = data.state.neutralBand;
  const [draft, setDraft] = useState(() => toInput(current));
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const rating = data.rating!;
  const q = rating.criteria[0];
  const u = fromInput(draft);
  const preview = u !== null ? data.preview(u) : null;
  const pq = preview?.criteria[0];
  const edited = data.state.edited;
  const spread = q.figures.find((f) => f.label === "ROIC − WACC")?.display ?? "n/m";

  const apply = () => {
    if (u === null) return setErr("Enter a number of points.");
    const e = data.setBand(u, reason);
    if (e) return setErr(e);
    onClose();
  };
  const revert = () => {
    const e = data.revert(reason);
    if (e) return setErr(e);
    onClose();
  };

  return (
    <div className="px-5 pt-4 pb-6">
      <p className="text-[13px] text-muted">Quality of earnings · rule a</p>
      <p className="font-serif text-[22px] leading-tight">Neutral band u</p>
      <p className={`num mt-1 text-[32px] leading-none ${edited ? "w-fit rounded-sm bg-human/55 px-1" : "text-ai"}`}>{formatBand(current)}</p>
      <p className="mt-1 text-[13px] text-muted">
        this run: ROIC − WACC {spread} → {q.hit ? `rule ${q.hit.id}, ${q.hit.label}` : "n/m"}
      </p>
      <H>What it does</H>
      <p className="mt-1 text-[15px] leading-snug">When ROIC is within u of the WACC, economic earnings are read as neutral (grade 3), whatever their sign or trend. It is the first rule evaluated.</p>
      <H>Why this default</H>
      <p className="mt-1 text-[14px] leading-snug">A spread of about two points is within the error of the WACC estimate itself: a small positive or negative spread says little about whether the business creates value.</p>
      <p className="mt-1">
        <Pill edited={edited}>{edited ? `changed by analyst · ${data.state.reason ?? ""}` : PILL.practice}</Pill>
      </p>
      <H>Change the band</H>
      <p className="mt-1 text-[13px] text-muted">In points, from 0 to {unitText(NEUTRAL_BAND_MAX, "pts", false)}; |ROIC − WACC| at or within it fires rule a.</p>
      <label className="mt-2 block w-32 text-[12px] text-muted">
        u (points)
        <input value={draft} inputMode="decimal" onChange={(e) => setDraft(e.target.value)} className="num mt-0.5 w-full rounded-md border border-line px-2 py-1 text-[14px] text-ink focus:outline-2 focus:outline-ai" />
      </label>
      <div className="mt-3 rounded-md border border-line bg-canvas px-3 py-2 text-[14px]">
        <p className="text-[12px] text-muted">Preview, not saved</p>
        {preview && pq ? (
          <p className="num mt-0.5 leading-relaxed">
            Quality of earnings: {q.grade ?? "n/m"} → <span className="text-ai">{pq.grade ?? "n/m"}</span>
            {pq.hit ? ` (rule ${pq.hit.id})` : ""}
            <br />
            Rating: {rating.word} → <span className="text-ai">{preview.word}</span>
          </p>
        ) : (
          <p className="mt-0.5 text-muted">Enter a number of points to see the effect.</p>
        )}
      </div>
      <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} placeholder="Reason (required, kept in the journal)" className="mt-3 w-full rounded-md border border-line bg-canvas px-2.5 py-1.5 text-[14px] focus:outline-2 focus:outline-ai" />
      {err && <p className="mt-1 text-[13px] text-bad">{err}</p>}
      <div className="mt-2 flex gap-3">
        <button type="button" onClick={apply} className="rounded-full bg-human px-4 py-1 text-[14px] font-medium text-ink">
          Apply
        </button>
        <button type="button" onClick={onClose} className="rounded-full border border-line px-4 py-1 text-[14px] text-muted hover:text-ink">
          Cancel
        </button>
        {edited && (
          <button type="button" onClick={revert} className="rounded-full border border-line px-4 py-1 text-[14px] text-muted hover:text-ink">
            Revert to the default
          </button>
        )}
      </div>
      <History rows={data.history()} proposal={`Default → ${formatBand(DEFAULT_NEUTRAL_BAND)}`} format={formatThreshold} />
    </div>
  );
}

/** One criterion in the drawer: every rule or band in order with the one that fired, and the figures behind it, each with its source. */
export function CriterionPanel({ k, rating, detail, onBand }: { k: "quality" | "quintile"; rating: Rating; detail: ReportModel["ratingDetail"]; onBand: () => void }) {
  const c = rating.criteria.find((x) => x.key === k)!;
  const d = detail.criteria.find((x) => x.key === k)!;
  return (
    <div className="px-5 pt-4 pb-6">
      <p className="text-[13px] text-muted">Business strength rating · criterion {k === "quality" ? 1 : 2} of 2</p>
      <p className="font-serif text-[22px] leading-tight">{c.name}</p>
      <p className="num mt-1 text-[32px] leading-none text-ai">{c.grade ?? "n/m"}</p>
      <p className="mt-1 text-[13px] text-muted">{c.contribution === null ? "not graded" : `contribution (grade − 3) ÷ 2 = ${c.contribution > 0 ? "+" : ""}${c.contribution}`}</p>
      <p className="mt-2 text-[15px] leading-snug">{c.what}</p>
      <H>{k === "quality" ? "The rules, in the order they are evaluated" : "The bands"}</H>
      <ol className="mt-1 space-y-1">
        {c.ladder.map((r) => (
          <li key={r.id} className={`rounded-md border px-3 py-1.5 text-[13px] leading-snug ${r.hit ? "border-ai bg-ai/10" : "border-line text-muted"}`}>
            <span className="num font-medium text-ink">
              {k === "quality" ? `${r.id} · ` : ""}
              {r.grade} · {r.label}
            </span>
            <span className="block">{r.condition}</span>
          </li>
        ))}
      </ol>
      {c.nm && <p className="mt-2 text-[14px] text-bad">n/m — {c.nm}</p>}
      {c.notes.map((n) => (
        <p key={n} className="mt-2 text-[13px] leading-snug text-muted">
          {n}
        </p>
      ))}
      <H>Figures used</H>
      <dl className="mt-1 space-y-1 text-[14px]">
        {d.figures.map((g) => (
          <div key={g.label} className="flex justify-between gap-3">
            <dt className="text-muted">{g.label}</dt>
            <dd className="text-right">
              <F f={g.value} />
              <span className="block text-[11px] text-muted">{g.value.source.label}</span>
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-3">
        <Pill>{k === "quality" ? PILL.practice : PILL.frames}</Pill> <Pill>{PILL.tenK}</Pill>
      </p>
      {k === "quality" && (
        <button type="button" onClick={onBand} className="mt-3 text-[14px] underline decoration-human decoration-2 underline-offset-4">
          Change the neutral band u →
        </button>
      )}
    </div>
  );
}

/** The ROIC universe of the year: how it was built, what it excludes, its cut-offs. */
export function UniversePanel({ file }: { file: QuintileFile | null }) {
  if (!file) return <p className="px-5 pt-4 pb-6 text-[15px] text-muted">There is no universe snapshot for this run&apos;s calendar year: ROIC by quintile is not meaningful, so the company is not rated.</p>;
  const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
  const EX: Record<string, string> = { nonUS: "Not located in the US", missingData: "Equity or cash not reported", icNonPositive: "Invested capital zero or negative", icBelowFloor: "Invested capital under 10 M$", nonFinite: "ROIC not finite", financial: "Banks and insurers (SIC 6000–6499)", spac: "Blank checks (SIC 6770)", realEstate: "Real estate and REITs (SIC 6500–6799)", noSic: "No SIC in EDGAR" };
  return (
    <div className="px-5 pt-4 pb-6">
      <p className="text-[13px] text-muted">ROIC by quintile · universe</p>
      <p className="font-serif text-[22px] leading-tight">{universeLabel(file)}</p>
      <p className="mt-1">
        <Pill>{PILL.frames}</Pill> <span className="text-[12px] text-muted">retrieved {file.retrieved}</span>
      </p>
      <H>Cut-offs</H>
      <p className="num mt-1 text-[15px]">{file.cutoffs.map((c, i) => `p${(i + 1) * 20} ${pct(c)}`).join(" · ")}</p>
      <H>How it was built</H>
      <p className="mt-1 text-[14px] leading-snug">{file.method}</p>
      <p className="mt-2 rounded-md border border-line bg-surface px-3 py-2 text-[13px] leading-snug">
        Known approximation: the balances are taken at the calendar year-end ({file.frame}Q4I) while operating income is each company&apos;s own fiscal year. For a company whose fiscal year does not end in December, the two dates differ. The universe is on a reported basis; this run&apos;s ROIC is adjusted.
      </p>
      <H>Universe</H>
      <dl className="num mt-1 grid grid-cols-[1fr_auto] gap-x-4 gap-y-0.5 text-[13px]">
        <dt>Companies with operating income in the frame</dt>
        <dd className="text-right">{file.universe.candidates.toLocaleString("en-US")}</dd>
        {Object.entries(file.exclusions).map(([k, n]) => (
          <div key={k} className="contents text-muted">
            <dt>− {EX[k] ?? k}</dt>
            <dd className="text-right">{n.toLocaleString("en-US")}</dd>
          </div>
        ))}
        <dt className="font-medium">Kept</dt>
        <dd className="text-right font-medium">{file.universe.kept.toLocaleString("en-US")}</dd>
        <dt className="text-muted">of which |ROIC| above 100% (kept)</dt>
        <dd className="text-right text-muted">{file.extremeAbs100.toLocaleString("en-US")}</dd>
      </dl>
      <H>Tags</H>
      <ul className="num mt-1 space-y-0.5 text-[12px] text-muted">
        {Object.entries(file.tags).map(([role, tags]) => (
          <li key={role}>
            {role}: {tags.join(", ")}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The analysis-confidence rules, what each found and why, in the drawer. */
export function ConfidencePanel({ confidence }: { confidence: Confidence }) {
  return (
    <div className="px-5 pt-4 pb-6">
      <p className="font-serif text-[22px] leading-tight">Analysis confidence: {confidence.level}</p>
      <p className="mt-1 text-[14px] leading-snug text-muted">How much of this analysis rests on the analyst&apos;s own decisions. It is shown next to the rating and never changes it: the rating measures the company, this measures the analysis.</p>
      <p className="num mt-2 text-[13px]">{CONFIDENCE_SCALE}</p>
      <ol className="mt-3 space-y-3">
        {confidence.rules.map((r) => (
          <li key={r.key} className={`rounded-md border px-3 py-2 ${r.point ? "border-ink/40" : "border-line"}`}>
            <p className="flex items-baseline justify-between gap-2 text-[15px]">
              <span className="font-medium">{r.label}</span>
              <span className={`num shrink-0 text-[13px] ${r.point ? "text-bad" : "text-ok"}`}>{r.point ? "+1 point" : "0"}</span>
            </p>
            <p className="mt-0.5 text-[13px] text-muted">{r.rule}</p>
            <p className="mt-1 text-[14px]">{r.found}</p>
            {r.why.length > 0 && (
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[13px] text-ink/85">
                {r.why.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}
