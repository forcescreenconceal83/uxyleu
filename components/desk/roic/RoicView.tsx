"use client";

import { useInView } from "motion/react";
import { useEffect, useRef, useState } from "react";
import type { Period } from "@/lib/finance/facts";
import { dupontTable, explainRoicChapter, roicBoxes, roicHeadline, roicScene, waccTable } from "@/lib/roic/scene";
import type { RoicAssumptionKey } from "@/lib/roic/wacc";
import { bigUnit, bigValue, shortName, type ExplainSection } from "@/lib/reformulate/story";
import type { FilingText as FilingTextData } from "@/lib/run";
import type { Extraction } from "../extract/useExtraction";
import { AssumptionBoxes } from "../reformulate/AssumptionBoxes";
import { CodeExplainPanel } from "../reformulate/CodeExplainPanel";
import type { SourceTarget } from "../reformulate/DetailPanel";
import { Drawer } from "../reformulate/Drawer";
import { FilingSlideOver } from "../reformulate/FilingSlideOver";
import { StepFooter } from "../reformulate/StepFooter";
import { useReformulation } from "../reformulate/useReformulation";
import type { Review } from "../review/useReview";
import { UndoToast } from "../UndoToast";
import { RoicAssumptionDrawer } from "./RoicAssumptionDrawer";
import { RoicScene } from "./RoicScene";
import { DupontTable, WaccTable } from "./RoicTables";
import { useRoic } from "./useRoic";

const CHAPTERS = [
  { n: 1 as const, id: "ch-return", title: "Return vs cost of capital" },
  { n: 2 as const, id: "ch-wacc", title: "Cost of capital" },
  { n: 3 as const, id: "ch-inputs", title: "Assumptions" },
];
const MARK = ["①", "②", "③"];
const pct = (x: number, d = 1) => `${x < 0 ? "−" : ""}${Math.abs(x * 100).toFixed(d)}%`;

function Chapter({ n, id, title, lead, explain, onActive, onOpen, children }: { n: 1 | 2 | 3; id: string; title: string; lead: React.ReactNode; explain: ExplainSection[]; onActive: (n: number) => void; onOpen: (t: SourceTarget) => void; children: React.ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const reading = useInView(ref, { amount: 0.35 });
  const [explaining, setExplaining] = useState(false);
  useEffect(() => {
    if (reading) onActive(n);
  }, [reading, n, onActive]);
  return (
    <section ref={ref} id={id} aria-labelledby={`${id}-title`} className="border-t border-line pt-8 pb-12 first-of-type:border-t-0">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id={`${id}-title`} className="font-serif text-[30px] leading-tight">
          <span className="mr-2 text-ai">{MARK[n - 1]}</span>
          {title}
        </h2>
        <button type="button" aria-expanded={explaining} onClick={() => setExplaining((x) => !x)} className="rounded-full border-2 border-ai px-3 py-0.5 text-[14px] text-ai hover:bg-ai/10">
          {explaining ? "Hide explanation" : "Explain"}
        </button>
      </div>
      <p className="mt-1 text-[17px] leading-snug text-muted">{lead}</p>
      {explaining && <CodeExplainPanel sections={explain} onOpen={onOpen} />}
      {children}
    </section>
  );
}

/**
 * Step 5 on the desk: one full-width sheet, the conclusion first (ROIC against the cost of
 * capital, the economic earnings), then ① the return vs the cost of capital (scene and the
 * alternative DuPont table), ② the WACC build-up with its sources, ③ the inputs. Details open
 * in a drawer from the right; the confirmation sits in the footer bar.
 */
export function RoicView({
  ex,
  rv,
  filing,
  doc,
  docError,
  onBack,
  onNext,
  onPeers,
}: {
  ex: Extraction;
  rv: Review;
  filing: { cik: string; accession: string; company: string; fiscalYear: string; ticker: string; doc: string; sic: string | null | undefined };
  doc: FilingTextData | null;
  docError: string | null;
  onBack: () => void;
  /** Once confirmed: the next step (step 7, consistency checks). */
  onNext?: () => void;
  /** Once confirmed: step 6 (peer benchmark, optional). */
  onPeers?: () => void;
}) {
  const rf = useReformulation(ex, rv, filing, doc);
  const roic = useRoic(ex, rf, filing, filing.sic);
  const [sel, setSel] = useState<RoicAssumptionKey | null>(null);
  const [period, setPeriod] = useState<Period>("current");
  const [source, setSource] = useState<SourceTarget | null>(null);
  const [active, setActive] = useState(1);
  const mainRef = useRef<HTMLElement>(null);

  if (!roic.ready || !rf.result) {
    return (
      <div className="flex flex-1 items-center justify-center bg-canvas">
        <div className="text-center">
          {roic.error ? <p className="text-[15px] text-bad">{roic.error}</p> : <p className="font-serif text-lg text-muted">Loading step 4 and the market data…</p>}
          <button type="button" onClick={onBack} className="mt-4 text-[14px] underline decoration-human decoration-2 underline-offset-4">
            ← Back to step 4
          </button>
        </div>
      </div>
    );
  }

  const r = rf.result;
  const d = roic.defaults!;
  const st = roic.state!;
  const { ratios, wacc, ee } = roic.figures!;
  const company = shortName(filing.company, filing.ticker);
  const eco = ratios.economic.current;
  const scene = roicScene(company, r.current, eco, ee);
  const prior = period === "prior" && ratios.economic.prior && ratios.reported.prior && r.prior && r.basic.prior;
  const table = prior ? dupontTable(ratios.reported.prior!, ratios.economic.prior!, r.basic.prior!, r.prior!) : dupontTable(ratios.reported.current, eco, r.basic.current, r.current);
  const boxes = roicBoxes(wacc, st.assumptions, d, st.edited, roic.reasons, eco);
  const box = sel ? boxes.find((b) => b.key === sel || (sel === "unleveredBeta" && b.key === "industry")) : undefined;
  const go = (id: string) => {
    const main = mainRef.current;
    const el = document.getElementById(id);
    if (!main || !el) return;
    const top = el.getBoundingClientRect().top - main.getBoundingClientRect().top + main.scrollTop - 56 + 24;
    main.scrollTo({ top, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  const firstOpen: RoicAssumptionKey | null = st.assumptions.riskFree === null ? "riskFree" : st.assumptions.erp === null ? "erp" : st.assumptions.industry === null && st.assumptions.unleveredBeta === null ? "industry" : st.assumptions.costOfDebt === null ? "costOfDebt" : null;
  const status = roic.open.length ? roic.open.join("; ") : "Every input has a source; ROIC, WACC and economic earnings are computed.";
  const last = roic.lastAction ? { key: roic.lastAction.entryId, word: roic.lastAction.word, label: roic.lastAction.label, at: roic.lastAction.at } : null;
  const money = (n: number) => `${bigValue(n)} ${bigUnit(n)}`;

  return (
    <div className="relative flex min-h-0 flex-1 flex-col bg-canvas">
      <main ref={mainRef} className="scroll-light relative min-h-0 flex-1 overflow-y-auto bg-canvas">
        <div className="mx-auto w-full max-w-[1400px] px-6 pt-5 pb-10 md:px-10">
          <p className="flex flex-wrap items-baseline gap-x-4 text-[13px] text-muted">
            <button type="button" onClick={onBack} className="hover:text-ink">
              ← NOPAT &amp; net operating assets (step 4)
            </button>
            <span>
              {filing.company} · {filing.fiscalYear} · market data from dated snapshots and the 10-K; code calculates; you validate the inputs.
            </span>
          </p>

          <header className="mt-3">
            <div className="flex flex-wrap items-end gap-x-10 gap-y-3">
              {[
                ["ROIC", ee.roic.ok ? pct(ee.roic.value) : "n/m", "text-ai"],
                ["WACC", ee.wacc.ok ? pct(ee.wacc.value, 2) : "needed", "text-ink"],
                ["Economic earnings", ee.value.ok ? money(ee.value.value) : "n/m", ee.value.ok && ee.value.value < 0 ? "text-bad" : "text-ok"],
              ].map(([label, v, cls]) => (
                <div key={label}>
                  <p className={`num text-[40px] leading-none ${cls}`}>{v}</p>
                  <p className="mt-1.5 text-[13px] text-muted">{label}</p>
                </div>
              ))}
            </div>
            <p className="mt-4 max-w-[70ch] font-serif text-[21px] leading-snug text-ink">{roicHeadline(company, eco)}</p>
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
            {r.prior && (
              <span role="group" aria-label="Year of the table" className="ml-auto flex rounded-full border border-line p-0.5 text-[13px]">
                {(["current", "prior"] as const).map((p) => (
                  <button key={p} type="button" aria-pressed={period === p} onClick={() => setPeriod(p)} className={`num rounded-full px-2 py-0.5 ${period === p ? "bg-ink text-white" : "text-muted"}`}>
                    {p === "current" ? r.current.end.slice(0, 4) : r.prior!.end.slice(0, 4)}
                  </button>
                ))}
              </span>
            )}
          </nav>

          <Chapter n={1} id={CHAPTERS[0].id} title={CHAPTERS[0].title} lead={`Does ${company} earn more on its operating capital than investors require? The difference, on NOA, is the economic earnings.`} explain={explainRoicChapter(1, company, ratios, wacc, ee, d.meta)} onActive={setActive} onOpen={setSource}>
            <RoicScene scene={scene} onOpenWacc={() => setSel(firstOpen ?? "riskFree")} />
            {period === "prior" && <p className="mt-6 rounded-sm bg-surface px-3 py-2 text-[15px] text-muted">Prior year, for comparison: its footnote items are not extracted in this run; ending balances (no year-end before it).</p>}
            <DupontTable t={table} year={prior ? r.prior!.end.slice(0, 4) : r.current.end.slice(0, 4)} />
          </Chapter>
          <Chapter n={2} id={CHAPTERS[1].id} title={CHAPTERS[1].title} lead="What investors require: the cost of equity from market data, the cost of debt from the 10-K, weighted. Click an input to change it." explain={explainRoicChapter(2, company, ratios, wacc, ee, d.meta)} onActive={setActive} onOpen={setSource}>
            <WaccTable rows={waccTable(wacc, st.assumptions, d, st.edited, roic.reasons)} onOpen={setSel} />
          </Chapter>
          <Chapter n={3} id={CHAPTERS[2].id} title={CHAPTERS[2].title} lead="The inputs that are not in the filing, each with its source and date. Click one to change it." explain={explainRoicChapter(3, company, ratios, wacc, ee, d.meta)} onActive={setActive} onOpen={setSource}>
            <AssumptionBoxes boxes={boxes} onOpen={setSel} />
          </Chapter>
        </div>
      </main>

      <StepFooter
        step={5}
        status={status}
        action={firstOpen ? { label: firstOpen === "industry" ? "Choose →" : "Enter →", onClick: () => setSel(firstOpen) } : undefined}
        blocked={roic.open.length > 0}
        confirmed={st.confirmed}
        confirmedText={onPeers ? "✓ Step 5 confirmed · steps 6 (peers, optional) and 7 (checks) are unlocked." : "✓ Step 5 confirmed · step 7 (consistency checks) is unlocked."}
        resetText="Reset every step-5 input to its sourced default:"
        next={[...(onPeers ? [{ label: "Open step 6 →", onClick: onPeers }] : []), ...(onNext ? [{ label: "Open step 7 →", onClick: onNext }] : [])]}
        onConfirm={(note) => roic.confirm(note)}
        onReopen={(reason) => roic.reopen(reason)}
        onUndo={roic.lastAction ? () => roic.undo() : null}
        onReset={(reason) => roic.reset(reason)}
        aiPending={0}
        onConfirmAll={() => null}
      />
      {last && (
        <div className="pointer-events-none fixed right-4 bottom-16 z-30 w-[min(26rem,90vw)] [&>*]:pointer-events-auto">
          <UndoToast action={last} onUndo={() => roic.undo()} onExpire={() => roic.clearLastAction()} />
        </div>
      )}
      <Drawer open={!!box} title="Input" onClose={() => setSel(null)}>
        {box && <RoicAssumptionDrawer key={box.key} k={box.key} box={box} roic={roic} onClose={() => setSel(null)} />}
      </Drawer>
      {source && <FilingSlideOver target={source} doc={doc} error={docError} onClose={() => setSource(null)} />}
    </div>
  );
}
