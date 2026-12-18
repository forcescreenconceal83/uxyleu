// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
"use client";

import { useInView } from "motion/react";
import { useEffect, useRef, useState } from "react";
import type { Treatment } from "@/lib/ai/prompts/classify";
import { findFact, type Period } from "@/lib/finance/facts";
import { contextBefore } from "@/lib/format";
import { assumptionBoxes } from "@/lib/reformulate/boxes";
import { UNUSUAL_TAX_BLOCK } from "@/lib/finance/reformulation";
import { balanceTable, capitalScene, earningsScene, earningsTable, type BalanceRow } from "@/lib/reformulate/scene";
import { proposalPill, proposalState } from "@/lib/reformulate/lineProposals";
import { explainChapter, shortName, type ExplainSection } from "@/lib/reformulate/story";
import type { FilingText as FilingTextData } from "@/lib/run";
import type { Extraction } from "../extract/useExtraction";
import { ReviewPanel } from "../review/ReviewPanel";
import type { Review } from "../review/useReview";
import { UndoToast } from "../UndoToast";
import { AssumptionBoxes, AssumptionDrawer } from "./AssumptionBoxes";
import { CapitalScene } from "./CapitalScene";
import { CapitalTable } from "./CapitalTable";
import { CodeExplainPanel } from "./CodeExplainPanel";
import { DetailPanel, type SourceTarget } from "./DetailPanel";
import { Drawer } from "./Drawer";
import { EarningsScene } from "./EarningsScene";
import { EarningsTable } from "./EarningsTable";
import { FilingSlideOver } from "./FilingSlideOver";
import { Headline } from "./Headline";
import { Dot, type Selection } from "./shared";
import { StepFooter } from "./StepFooter";
import { TaxReviewPanel, TaxWarningCard } from "./TaxReview";
import { Term } from "./Term";
import { useReformulation } from "./useReformulation";

const CHAPTERS = [
  { n: 1 as const, id: "ch-earnings", title: "Clean the earnings" },
  { n: 2 as const, id: "ch-capital", title: "What the business really uses" },
  { n: 3 as const, id: "ch-assumptions", title: "Assumptions" },
];
const MARK = ["①", "②", "③"];

/** One chapter: reports when it is the one being read (the stepper highlights it). */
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

const DRAWER_TITLE: Record<Selection["kind"], string> = {
  item: "Item",
  review: "Decide",
  line: "Balance-sheet line",
  step: "Calculation step",
  issue: "Mapping question",
  figure: "Figure",
  assumptions: "Assumptions",
  assumption: "Assumption",
  issues: "Mapping questions",
  tax: "Unusual tax rate",
};

/**
 * Step 4 on the desk: one full-width sheet with the conclusion first (the
 * headline), then ① the earnings cleaned, ② the capital the business uses, ③
 * the assumptions. Details open on demand in a drawer from the right; the
 * confirmation sits in a footer bar. The 10-K opens on demand.
 */
export function ReformulateView({
  ex,
  rv,
  filing,
  doc,
  docError,
  onBack,
  onNext,
}: {
  ex: Extraction;
  rv: Review;
  filing: { cik: string; accession: string; company: string; fiscalYear: string; ticker: string; doc: string };
  doc: FilingTextData | null;
  docError: string | null;
  onBack: () => void;
  /** Once confirmed: step 5. */
  onNext?: () => void;
}) {
  const rf = useReformulation(ex, rv, filing, doc);
  const [sel, setSel] = useState<Selection | null>(null);
  const [period, setPeriod] = useState<Period>("current");
  const [basic, setBasic] = useState(false);
  const [source, setSource] = useState<SourceTarget | null>(null);
  const [active, setActive] = useState(1);
  // A step hovered in the scene or its table (the two are linked).
  const [hoverId, setHoverId] = useState<string | null>(null);
  const mainRef = useRef<HTMLElement>(null);
  const r = rf.result;
  const story = rf.story;

  if (!r || !story) {
    return (
      <div className="flex flex-1 items-center justify-center bg-canvas">
        <div className="text-center">
          {rf.error ? <p className="text-[15px] text-bad">{rf.error}</p> : <p className="font-serif text-lg text-muted">Loading the XBRL statements from EDGAR…</p>}
          <button type="button" onClick={onBack} className="mt-4 text-[14px] underline decoration-human decoration-2 underline-offset-4">
            ← Back to the review
          </button>
        </div>
      </div>
    );
  }

  const h = story.headline;
  const company = shortName(filing.company, filing.ticker);
  const shown = basic ? (period === "prior" && r.basic.prior ? r.basic.prior : r.basic.current) : period === "prior" && r.prior ? r.prior : r.current;
  const live = !basic && period === "current";
  // An open item is settled in the review panel; a location question in the item's own drawer.
  const decide = (id: string) => setSel(h.open.find((o) => o.id === id)?.location ? { kind: "item", id } : { kind: "review", id });
  /** Settle from the scene or the table: a location question as inside / below operating income, else the item's treatment. */
  const settle = (id: string, t: Treatment, reason: string) => {
    const o = h.open.find((x) => x.id === id);
    return o?.location ? rf.setLocation(id, o.label, t === "no adjustment" ? "below" : "inside", reason) : rv.settleAs(id, t, reason);
  };
  // Scroll the sheet only (never the desk frame): the chapter's top under the sticky stepper.
  const go = (id: string) => {
    const main = mainRef.current;
    const el = document.getElementById(id);
    if (!main || !el) return;
    // The section's top padding goes under the stepper too, so the scene and its caption fit the screen.
    const top = el.getBoundingClientRect().top - main.getBoundingClientRect().top + main.scrollTop - 56 + 24;
    main.scrollTo({ top, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  // A card or a table row: its detail in the drawer.
  const onPick = (id: string) => {
    if (h.open.some((o) => o.id === id)) return decide(id);
    if (r.items.applied.some((a) => a.itemId === id) || r.items.notApplied.some((a) => a.itemId === id)) return setSel({ kind: "item", id });
    if (id === "lease") return setSel({ kind: "step", key: "leaseInterest" });
    if (id === "tax") return setSel({ kind: "step", key: "taxes" });
    if (id === "provisionalTax") return setSel({ kind: "tax" });
  };
  const openNow = live ? h.open : [];
  const openSources = rv.rows.filter((x) => openNow.some((o) => o.id === x.proposal.id)).map((x) => ({ ...x.item, id: x.proposal.id }));
  const eTable = earningsTable(shown, basic ? null : r.items, openNow, openSources);
  const eScene = earningsScene(shown, eTable, openNow, live ? h.range : null);
  const facts = rf.facts.status === "ready" ? rf.facts.facts : null;
  const assetsFiled = facts ? (findFact(facts, "Assets", shown.period, "instant")?.valueM ?? null) : null;
  const boxes = assumptionBoxes(r, rf.state.assumptions, rf.defaults, rf.state.edited, rf.reasons);
  // "Classify →" on an unclassified line: its mapping question.
  const classify = (lineKey: string) => {
    const residual = /^(ca|cl|nca|ncl)Residual$/.exec(lineKey);
    const issue = r.issues.find((i) => !i.settled && (residual ? i.key === `residual:${shown.period}:${residual[1]}` : i.key.endsWith(`:${lineKey}`)));
    setSel(issue ? { kind: "issue", key: issue.key } : { kind: "issues" });
  };

  // The footer: what is left, or that everything ties out.
  const firstIssue = r.issues.find((i) => i.period === "current" && !i.settled);
  const footer: { status: string; action?: { label: string; onClick: () => void } } = h.open.length
    ? { status: `${h.open.length} decision${h.open.length === 1 ? "" : "s"} left: ${h.open.map((o) => o.label).join("; ")}`, action: { label: "Decide →", onClick: () => decide(h.open[0].id) } }
    : r.blocking.includes(UNUSUAL_TAX_BLOCK)
      ? { status: "Needs review: unusual tax rate", action: { label: "Review →", onClick: () => setSel({ kind: "tax" }) } }
      : rf.pending.length
        ? {
            status: `${rf.pending.length} ${rf.pending.every((x) => x.by === "ai") ? "AI proposal" : "proposal"}${rf.pending.length === 1 ? "" : "s"} to confirm: ${rf.pending.map((x) => r.issues.find((i) => i.key === x.key)?.text.split(" (")[0] ?? x.key).join("; ")}`,
            action: { label: "Review →", onClick: () => setSel({ kind: "issue", key: rf.pending[0].key }) },
          }
        : rf.leaseRateNeeded
      ? { status: "Lease rate needed: no debt, no interest expense and no market rate to derive it from.", action: { label: "Enter →", onClick: () => setSel({ kind: "assumption", key: "leaseRate" }) } }
      : r.blocking.length
        ? { status: r.blocking[0], action: firstIssue ? { label: "Classify →", onClick: () => setSel({ kind: "issue", key: firstIssue.key }) } : undefined }
        : { status: "Every line is mapped, NOA ties out and both NOPAT methods agree." };
  const blocked = h.open.length > 0 || rf.leaseRateNeeded || r.blocking.length > 0 || rf.pending.length > 0;
  // A balance-sheet line code proposed a side for: blue while proposed, yellow once the analyst confirmed or changed it.
  const pillFor = (row: BalanceRow) => {
    if (!row.line || !row.section) return null;
    const key = row.line.key === `${row.section}Residual` ? `residual:${shown.period}:${row.section}` : `side:${shown.period}:${row.section}:${row.line.key}`;
    const prop = rf.proposals.find((x) => x.key === key);
    if (!prop) return null;
    const st = proposalState(prop, rf.state.choices);
    return st === "proposed" ? { text: proposalPill(prop), tone: "ai" as const } : { text: st === "confirmed" ? "confirmed by the analyst" : "changed by the analyst", tone: "human" as const };
  };

  // The latest decision of either kind can be undone for 10 s.
  const reviewAction = rv.lastAction ? { key: rv.lastAction.entryIds.join(","), word: rv.lastAction.word, label: rv.lastAction.label, at: rv.lastAction.at, undo: () => rv.undo(rv.lastAction!), clear: rv.clearLastAction } : null;
  const stepAction = rf.lastAction ? { key: rf.lastAction.entryId, word: rf.lastAction.word, label: rf.lastAction.label, at: rf.lastAction.at, undo: () => rf.undo(), clear: rf.clearLastAction } : null;
  const last = [reviewAction, stepAction].filter((x): x is NonNullable<typeof x> => !!x).sort((a, b) => b.at - a.at)[0] ?? null;

  const reviewRow = sel?.kind === "review" ? (rv.rows.find((x) => x.proposal.id === sel.id) ?? null) : null;
  const openSource = (blockIndex: number | null, sectionId: string | null, title: string, quote?: string, page?: string | null) => setSource({ title, sectionId, blockIndex, quote, page });
  const box = sel?.kind === "assumption" ? boxes.find((b) => b.key === sel.key) : undefined;

  let drawer: React.ReactNode = null;
  if (sel?.kind === "review" && reviewRow) {
    drawer = (
      <ReviewPanel
        key={reviewRow.proposal.id + reviewRow.state.status}
        row={reviewRow}
        rv={rv}
        ex={ex}
        wide={false}
        signContext={doc ? contextBefore(doc.blocks, reviewRow.item.blockIndex) : ""}
        isNew={ex.newSinceLastRun.has(reviewRow.proposal.id)}
        onJump={() => openSource(reviewRow.item.blockIndex, reviewRow.item.sectionId, reviewRow.item.label, reviewRow.item.quote, reviewRow.item.page)}
        onJumpTo={(blockIndex, sectionId) => openSource(blockIndex, sectionId, reviewRow.item.label)}
      />
    );
  } else if (sel?.kind === "assumption" && box) {
    drawer = <AssumptionDrawer key={box.key} k={box.key} box={box} rf={rf} r={r} rows={rv.rows} onClose={() => setSel(null)} />;
  } else if (sel?.kind === "tax") {
    drawer = <TaxReviewPanel p={r.current} rf={rf} rows={rv.rows} onOpenItem={(id) => setSel({ kind: "review", id })} />;
  } else if (sel?.kind === "issues") {
    drawer = (
      <ul className="space-y-2 px-5 py-4 text-[15px]">
        {r.issues.map((i) => (
          <li key={i.key}>
            <button type="button" onClick={() => setSel({ kind: "issue", key: i.key })} className="flex w-full gap-2 text-left hover:underline">
              <span className="mt-1.5">
                <Dot status={i.settled ? "confirmed" : "mapping"} />
              </span>
              <span className={i.period === "prior" ? "text-muted" : ""}>
                {i.period === "prior" ? "Prior year: " : ""}
                {i.text}
              </span>
            </button>
          </li>
        ))}
      </ul>
    );
  } else if (sel) {
    drawer = <DetailPanel sel={sel} rf={rf} r={r} period={period} check={null} journal={ex.journal} onOpen={setSource} />;
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col bg-canvas">
      <main ref={mainRef} className="scroll-light relative min-h-0 flex-1 overflow-y-auto bg-canvas">
        <div className="mx-auto w-full max-w-[1400px] px-6 pt-5 pb-10 md:px-10">
          <p className="flex flex-wrap items-baseline gap-x-4 text-[13px] text-muted">
            <button type="button" onClick={onBack} className="hover:text-ink">
              ← Review (steps 2–3)
            </button>
            <span>
              {filing.company} · {filing.fiscalYear} · AI proposes how to classify unmatched lines; code calculates; you confirm.
            </span>
            {r.issues.length > 0 && (
              <button type="button" onClick={() => setSel({ kind: "issues" })} className="underline underline-offset-4 hover:text-ink">
                {r.issues.filter((i) => !i.settled).length} mapping question{r.issues.filter((i) => !i.settled).length === 1 ? "" : "s"}
              </button>
            )}
          </p>
          <div className="mt-3">
            <Headline h={h} onDecide={decide} />
          </div>

          <nav aria-label="Chapters" className="sticky top-0 z-20 -mx-6 mt-6 flex flex-wrap items-center gap-x-1 gap-y-1 border-y border-line bg-canvas/95 px-6 py-2.5 backdrop-blur md:-mx-10 md:px-10">
            {CHAPTERS.map((c, i) => (
              <span key={c.id} className="flex items-center">
                {i > 0 && <span aria-hidden="true" className="mx-1 text-ink/25">—</span>}
                <button type="button" onClick={() => go(c.id)} aria-current={active === c.n ? "step" : undefined} className={`rounded-full px-3 py-0.5 text-[15px] ${active === c.n ? "bg-ink text-white" : "text-muted hover:text-ink"}`}>
                  {MARK[i]} {c.title}
                </button>
              </span>
            ))}
            <span className="ml-auto flex items-center gap-3 text-[13px]">
              {r.prior && (
                <span role="group" aria-label="Year" className="flex rounded-full border border-line p-0.5">
                  {(["current", "prior"] as const).map((p) => (
                    <button key={p} type="button" aria-pressed={period === p} onClick={() => setPeriod(p)} className={`num rounded-full px-2 py-0.5 ${period === p ? "bg-ink text-white" : "text-muted"}`}>
                      {p === "current" ? r.current.end.slice(0, 4) : r.prior!.end.slice(0, 4)}
                    </button>
                  ))}
                </span>
              )}
              <label className="flex items-center gap-1.5 text-muted">
                <input type="checkbox" checked={basic} onChange={(e) => setBasic(e.target.checked)} className="accent-[var(--color-ai)]" />
                basic
              </label>
            </span>
          </nav>
          {basic && <p className="mt-3 rounded-sm bg-surface px-3 py-2 text-[15px] text-muted">Basic reformulation (read-only): no footnote adjustments, no capitalised leases, no operating cash, other non-operating income kept. NOPAT = net income + after-tax net interest.</p>}
          {period === "prior" && !basic && <p className="mt-3 rounded-sm bg-surface px-3 py-2 text-[15px] text-muted">Prior year, for comparison: its footnote items are not extracted in this run; the same assumptions apply.</p>}

          <Chapter
            n={1}
            id={CHAPTERS[0].id}
            title={CHAPTERS[0].title}
            lead={
              <>
                From what {company} reported to <Term k="NOPAT" />: one-off items out, the hidden lease cost back, tax as if there were no debt.
              </>
            }
            explain={explainChapter(1, r, company)}
            onActive={setActive}
            onOpen={setSource}
          >
            {live && <TaxWarningCard p={r.current} onReview={() => setSel({ kind: "tax" })} />}
            <EarningsScene key={`es${period}${basic}`} scene={eScene} headline={live ? h : null} hoverId={hoverId} onHover={setHoverId} onPick={onPick} onSettle={settle} provisional={live && h.provisional} />
            <EarningsTable table={eTable} p={shown} hoverId={hoverId} onHover={setHoverId} onPick={onPick} onOpen={setSource} onSettle={settle} rangeText={live ? h.rangeText : null} />
          </Chapter>
          <Chapter
            n={2}
            id={CHAPTERS[1].id}
            title={CHAPTERS[1].title}
            lead={
              <>
                Which assets run the business and which are spare cash, down to <Term k="NOA" /> — and how that capital is financed.
              </>
            }
            explain={explainChapter(2, r, company)}
            onActive={setActive}
            onOpen={setSource}
          >
            <CapitalScene key={`cs${period}${basic}`} s={capitalScene(shown, assetsFiled)} onClassify={classify} />
            <CapitalTable t={balanceTable(shown)} period={period} onSelect={setSel} pillFor={live ? pillFor : undefined} />
          </Chapter>
          <Chapter n={3} id={CHAPTERS[2].id} title={CHAPTERS[2].title} lead="The few choices that are not in the filing. Click one to change it." explain={explainChapter(3, r, company)} onActive={setActive} onOpen={setSource}>
            <AssumptionBoxes boxes={boxes} onOpen={(key) => setSel({ kind: "assumption", key })} />
          </Chapter>
        </div>
      </main>

      <StepFooter
        status={footer.status}
        action={footer.action}
        blocked={blocked}
        confirmed={rf.state.confirmed}
        onConfirm={(note) => rf.confirm(note)}
        onReopen={(reason) => rf.reopen(reason)}
        onUndo={rf.lastAction ? () => rf.undo() : null}
        onReset={(reason) => rf.reset(reason)}
        aiPending={rf.pending.length}
        pendingAllAi={rf.pending.every((x) => x.by === "ai")}
        onConfirmAll={(reason) => rf.confirmAll(reason)}
        next={onNext ? { label: "Open step 5 →", onClick: onNext } : undefined}
      />
      {last && (
        <div className="pointer-events-none fixed right-4 bottom-16 z-30 w-[min(26rem,90vw)] [&>*]:pointer-events-auto">
          <UndoToast action={last} onUndo={() => last.undo()} onExpire={() => last.clear()} />
        </div>
      )}
      <Drawer open={!!sel && !!drawer} title={sel ? DRAWER_TITLE[sel.kind] : ""} onClose={() => setSel(null)}>
        {drawer}
      </Drawer>
      {source && <FilingSlideOver target={source} doc={doc} error={docError} onClose={() => setSource(null)} />}
    </div>
  );
}
