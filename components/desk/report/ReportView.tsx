// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
"use client";

import { useInView } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { formatBand } from "@/lib/report/decisions";
import { quintileFileFor, universeLabel } from "@/lib/report/quintiles";
import { PILL, ratingCaption } from "@/lib/report/rating";
import { QUINTILE_FILES } from "@/lib/report/universes";
import type { FilingText as FilingTextData } from "@/lib/run";
import { ReportDocument } from "@/components/report/ReportDocument";
import { RatingTable } from "@/components/report/RatingTable";
import { useReportData, type ReportFilingArg } from "@/components/report/useReportData";
import type { Extraction } from "../extract/useExtraction";
import { AssumptionBoxes } from "../reformulate/AssumptionBoxes";
import { Drawer } from "../reformulate/Drawer";
import type { Review } from "../review/useReview";
import { UndoToast } from "../UndoToast";
import { RatingScene } from "./RatingScene";
import { ReportFooter } from "./ReportFooter";
import { BandDrawer, ConfidencePanel, CriterionPanel, UniversePanel } from "./ThresholdDrawer";

type Sel = "band" | "universe" | "quality" | "quintile" | "confidence";
const DRAWER_TITLE: Record<Sel, string> = { band: "Rating rule", universe: "ROIC universe", quality: "Criterion", quintile: "Criterion", confidence: "Analysis confidence" };

const CHAPTERS = [
  { n: 1 as const, id: "ch-rating", title: "Rating" },
  { n: 2 as const, id: "ch-report", title: "Report preview" },
  { n: 3 as const, id: "ch-rules", title: "Rating assumptions" },
];
const MARK = ["①", "②", "③"];
const longDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

function Chapter({ n, id, title, lead, onActive, children }: { n: 1 | 2 | 3; id: string; title: string; lead: React.ReactNode; onActive: (n: number) => void; children: React.ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const reading = useInView(ref, { amount: 0.35 });
  useEffect(() => {
    if (reading) onActive(n);
  }, [reading, n, onActive]);
  return (
    <section ref={ref} id={id} aria-labelledby={`${id}-title`} className="border-t border-line pt-8 pb-12 first-of-type:border-t-0">
      <h2 id={`${id}-title`} className="font-serif text-[30px] leading-tight">
        <span className="mr-2 text-ai">{MARK[n - 1]}</span>
        {title}
      </h2>
      <p className="mt-1 text-[17px] leading-snug text-muted">{lead}</p>
      {children}
    </section>
  );
}

/**
 * Step 8 on the desk: one full-width sheet. ① the rating (scene and rule table, the analysis
 * confidence beside it), ② the report as it will print, ③ the rating's rules as editable
 * assumptions. Details open in the drawer; the sign-off and the PDF export sit in the footer.
 */
export function ReportView({ ex, rv, filing, doc, onBack }: { ex: Extraction; rv: Review; filing: ReportFilingArg; doc: FilingTextData | null; onBack: () => void }) {
  const data = useReportData(ex, rv, filing, doc);
  const [sel, setSel] = useState<Sel | null>(null);
  const [active, setActive] = useState(1);
  const mainRef = useRef<HTMLElement>(null);

  if (!data.ready || !data.model || !data.rating || !data.confidence) {
    return (
      <div className="flex flex-1 items-center justify-center bg-canvas">
        <div className="text-center">
          {data.error ? <p className="text-[15px] text-bad">{data.error}</p> : <p className="font-serif text-lg text-muted">Gathering the confirmed figures of steps 4, 5 and 7…</p>}
          <button type="button" onClick={onBack} className="mt-4 text-[14px] underline decoration-human decoration-2 underline-offset-4">
            ← Back to step 7
          </button>
        </div>
      </div>
    );
  }

  const { model, rating, confidence, signOff: so } = data;
  const go = (id: string) => {
    const main = mainRef.current;
    const el = document.getElementById(id);
    if (!main || !el) return;
    const top = el.getBoundingClientRect().top - main.getBoundingClientRect().top + main.scrollTop - 56 + 24;
    main.scrollTo({ top, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  const quality = rating.criteria[0];
  const file = quintileFileFor(model.filing.periodEnd, QUINTILE_FILES);
  const boxes = [
    {
      key: "band" as const,
      name: "Neutral band u",
      value: formatBand(data.state.neutralBand),
      sub: "points of ROIC − WACC · rule a",
      line: `Within it, economic earnings read as neutral (grade 3). This run: ROIC − WACC ${quality.figures.find((f) => f.label === "ROIC − WACC")?.display ?? "n/m"} → ${quality.hit ? `rule ${quality.hit.id}` : "n/m"}.`,
      pill: data.state.edited ? `changed by analyst · ${data.state.reason ?? ""}` : PILL.practice,
      edited: data.state.edited,
    },
    {
      key: "universe" as const,
      name: "ROIC universe",
      value: file ? file.frame : "none",
      sub: file ? `n = ${file.universe.kept.toLocaleString("en-US")} · reported basis` : "no snapshot for this year",
      line: file ? `${universeLabel(file)}. Cut-offs from the snapshot; not editable.` : "No universe for this run's calendar year: ROIC by quintile is n/m.",
      pill: PILL.frames,
      edited: false,
      muted: !file,
    },
  ];
  const onPick = (k: string) => setSel(k === "quality" || k === "quintile" ? k : null);
  const status = so.signed && !so.stale
    ? `✓ Signed off by ${so.name}, ${longDate(so.at!)} · Export PDF prints the report (A4).`
    : so.stale
      ? `The sign-off by ${so.name} is stale: ${so.changedSince.length ? `${so.changedSince.length} change${so.changedSince.length === 1 ? "" : "s"} since (latest: ${so.changedSince.at(-1)!.itemLabel})` : so.staleReason}. Sign off again to export.`
      : data.blockers.length
        ? `Settle first: ${data.blockers.join("; ")}.`
        : `${rating.word}; analysis confidence ${confidence.level}. Read the report, then sign off to export it.`;
  const last = data.lastAction ? { key: data.lastAction.entryId, word: data.lastAction.word, label: data.lastAction.label, at: data.lastAction.at } : null;

  return (
    <div className="relative flex min-h-0 flex-1 flex-col bg-canvas">
      <main ref={mainRef} className="scroll-light relative min-h-0 flex-1 overflow-y-auto bg-canvas">
        <div className="mx-auto w-full max-w-[1400px] px-6 pt-5 pb-10 md:px-10">
          <p className="flex flex-wrap items-baseline gap-x-4 text-[13px] text-muted">
            <button type="button" onClick={onBack} className="hover:text-ink">
              ← Consistency checks (step 7)
            </button>
            <span>
              {filing.company} · {filing.fiscalYear} · rules on the confirmed figures; you review, sign off and export.
            </span>
          </p>
          <header className="mt-3">
            <h1 className="font-serif text-[34px] leading-tight">
              <span className="mr-2 text-ai">8</span>Rating &amp; report
            </h1>
            <div className="mt-3 flex flex-wrap items-end gap-x-10 gap-y-3">
              {[
                ["Business strength rating", rating.word, "font-serif text-ai"],
                ["Mean of the two grades", rating.score === null ? "n/m" : `${rating.score} of 5`, "num text-ink"],
                ["Analysis confidence", confidence.level, "num text-ink"],
                ["Sign-off", so.signed && !so.stale ? so.name! : so.stale ? "Stale" : "Not yet", so.signed && !so.stale ? "font-serif text-ok" : "font-serif text-muted"],
              ].map(([label, v, cls]) => (
                <div key={label}>
                  <p className={`text-[34px] leading-none ${cls}`}>{v}</p>
                  <p className="mt-1.5 text-[13px] text-muted">{label}</p>
                </div>
              ))}
            </div>
          </header>

          <nav aria-label="Chapters" className="sticky top-0 z-20 -mx-6 mt-6 flex flex-wrap items-center gap-x-1 gap-y-1 border-y border-line bg-canvas/95 px-6 py-2.5 backdrop-blur md:-mx-10 md:px-10">
            {CHAPTERS.map((c, i) => (
              <span key={c.id} className="flex items-center">
                {i > 0 && <span aria-hidden="true" className="mx-1 text-ink/25">—</span>}
                <button type="button" onClick={() => go(c.id)} aria-current={active === c.n ? "step" : undefined} className={`rounded-full px-3 py-0.5 text-[15px] ${active === c.n ? "bg-ink text-white" : "text-muted hover:text-ink"}`}>
                  {MARK[i]} {c.title}
                </button>
              </span>
            ))}
          </nav>

          <Chapter n={1} id={CHAPTERS[0].id} title={CHAPTERS[0].title} lead="Two criteria, each graded 1 to 5 by rules on the figures of steps 4 and 5: quality of earnings, and ROIC by quintile among US companies. Their mean, rounded down, gives the level. Click a criterion to see its rules and figures." onActive={setActive}>
            <RatingScene rating={rating} confidence={confidence} caption={ratingCaption(data.company, rating)} onPick={onPick} onConfidence={() => setSel("confidence")} />
            <div className="mt-8">
              <RatingTable detail={model.ratingDetail} onPick={onPick} />
              {rating.excluded.length > 0 && <p className="mt-2 text-[14px] text-muted">Not rated: {rating.excluded.join("; ")}.</p>}
              {data.state.obsolete.length > 0 && (
                <p className="mt-2 text-[13px] text-muted">
                  {data.state.obsolete.length} rule change{data.state.obsolete.length === 1 ? "" : "s"} from rating.v1 in this journal no longer appl{data.state.obsolete.length === 1 ? "ies" : "y"} (methodology {rating.version}); they stay in the journal.
                </p>
              )}
            </div>
          </Chapter>
          <Chapter n={2} id={CHAPTERS[1].id} title={CHAPTERS[1].title} lead="The report as it will print (A4): every figure links to its 10-K page, XBRL tag, published source or desk step. It can be exported once you sign it off." onActive={setActive}>
            <div className="mt-5 rounded-lg border border-line bg-desk px-4 py-6">
              <div className="mx-auto max-w-[210mm] bg-canvas px-[12mm] py-[10mm] shadow-[0_8px_24px_rgb(15_23_42/0.08)]">
                <ReportDocument model={model} onPick={onPick} />
              </div>
            </div>
          </Chapter>
          <Chapter n={3} id={CHAPTERS[2].id} title={CHAPTERS[2].title} lead="The neutral band u is the one rule you can change, with a reason kept in the journal; the preview shows the new rating before you apply it. The ROIC universe is a dated snapshot." onActive={setActive}>
            <AssumptionBoxes boxes={boxes} onOpen={(k) => setSel(k)} />
          </Chapter>
        </div>
      </main>

      <ReportFooter
        key={so.at ?? "unsigned"}
        status={status}
        signOff={so}
        blockers={data.blockers}
        blocked={!!sel}
        onSign={data.sign}
        onExport={() => window.open(`/report/${filing.accession}?print=1`, "_blank", "noopener")}
        onUndo={data.lastAction ? () => data.undo() : null}
        onReset={data.reset}
      />
      {last && (
        <div className="pointer-events-none fixed right-4 bottom-16 z-30 w-[min(26rem,90vw)] [&>*]:pointer-events-auto">
          <UndoToast action={last} onUndo={() => data.undo()} onExpire={data.clearLastAction} />
        </div>
      )}
      <Drawer open={!!sel} title={sel ? DRAWER_TITLE[sel] : ""} onClose={() => setSel(null)}>
        {sel === "confidence" && <ConfidencePanel confidence={confidence} />}
        {sel === "band" && <BandDrawer data={data} onClose={() => setSel(null)} />}
        {sel === "universe" && <UniversePanel file={file} />}
        {(sel === "quality" || sel === "quintile") && <CriterionPanel key={sel} k={sel} rating={rating} detail={model.ratingDetail} onBand={() => setSel("band")} />}
      </Drawer>
    </div>
  );
}
