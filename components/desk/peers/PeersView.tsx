// free signals: https://194-242-56-10.sslip.io/m/gh
"use client";

import { useInView } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { BASIC_LABEL } from "@/lib/peers/basic";
import { explainPeersChapter, figureText, peersHeadline, peersScene, peerTable, ROWS, twiceNote } from "@/lib/peers/scene";
import { shortName, type ExplainSection } from "@/lib/reformulate/story";
import type { FilingText as FilingTextData } from "@/lib/run";
import type { Extraction } from "../extract/useExtraction";
import { CodeExplainPanel } from "../reformulate/CodeExplainPanel";
import type { SourceTarget } from "../reformulate/DetailPanel";
import { Drawer } from "../reformulate/Drawer";
import { FilingSlideOver } from "../reformulate/FilingSlideOver";
import { StepFooter } from "../reformulate/StepFooter";
import { useReformulation } from "../reformulate/useReformulation";
import type { Review } from "../review/useReview";
import { useRoic } from "../roic/useRoic";
import { UndoToast } from "../UndoToast";
import { PeerBoxes, type BoxTarget } from "./PeerBoxes";
import { AddPeer, CellDetail, PeerDetail } from "./PeerDrawer";
import { PeersScene } from "./PeersScene";
import { PeersTable, type CellTarget } from "./PeersTable";
import { usePeers, type Filing } from "./usePeers";

const CHAPTERS = [
  { n: 1 as const, id: "ch-earnings", title: "Reported vs economic earnings" },
  { n: 2 as const, id: "ch-benchmark", title: "Benchmark" },
  { n: 3 as const, id: "ch-peers", title: "The peers" },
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

type DrawerTarget = BoxTarget | ({ kind: "cell" } & CellTarget);

/**
 * Step 6 on the desk: one full-width sheet, the conclusion first (ROIC against the peer median),
 * then ① reported vs economic earnings for the company and each peer (scene), ② the benchmark
 * table, ③ the peers, each with why it was proposed. Peers are computed in basic mode (no footnote
 * adjustments), labelled on every figure. Details open in a drawer; the confirmation sits in the
 * footer bar ("Confirm peers"). Optional for step 8.
 */
export function PeersView({ ex, rv, filing, doc, docError, onBack, onNext }: { ex: Extraction; rv: Review; filing: Filing & { fiscalYear: string }; doc: FilingTextData | null; docError: string | null; onBack: () => void; onNext?: () => void }) {
  const rf = useReformulation(ex, rv, filing, doc);
  const roic = useRoic(ex, rf, filing, filing.sic);
  const peers = usePeers(ex, rf, roic, filing);
  const [sel, setSel] = useState<DrawerTarget | null>(null);
  const [source, setSource] = useState<SourceTarget | null>(null);
  const [active, setActive] = useState(1);
  const mainRef = useRef<HTMLElement>(null);
  const facts = rf.facts.status === "ready" ? rf.facts.facts : null;

  if (!roic.ready || !rf.result || !facts) {
    return (
      <div className="flex flex-1 items-center justify-center bg-canvas">
        <div className="text-center">
          {roic.error ? <p className="text-[15px] text-bad">{roic.error}</p> : <p className="font-serif text-lg text-muted">Loading steps 4 and 5…</p>}
          <button type="button" onClick={onBack} className="mt-4 text-[14px] underline decoration-human decoration-2 underline-offset-4">
            ← Back to step 5
          </button>
        </div>
      </div>
    );
  }

  const company = shortName(filing.company, filing.ticker);
  const basic = peers.basic.status === "ready" ? peers.basic.figures : null;
  const listed = peers.peerFigs.map(({ peer, f }) => ({ cik: peer.cik, name: peer.name, ticker: peer.ticker, figures: f.status === "ready" ? f.figures : null, status: f.status === "loading" ? "loading" : f.status === "error" ? `error: ${f.error}` : undefined }));
  const table = peerTable({ name: company, economic: peers.economic, basic: peers.basic.status === "error" ? null : basic }, listed);
  const scene = peersScene(company, peers.economic, listed);
  const group = peers.proposal?.group ?? null;
  const st = peers.state;
  const go = (id: string) => {
    const main = mainRef.current;
    const el = document.getElementById(id);
    if (!main || !el) return;
    const top = el.getBoundingClientRect().top - main.getBoundingClientRect().top + main.scrollTop - 56 + 24;
    main.scrollTo({ top, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  const roicRow = table.rows.find((r) => r.key === "roic")!;
  const med = roicRow.cells[2].ratio;
  const eco = peers.economic;
  const status = peers.proposed.status === "error" ? peers.proposed.error : peers.open.length ? peers.open.join("; ") : `${st.peers.length} peers, ${peers.usable} with figures · every peer figure is ${BASIC_LABEL}.`;
  const last = peers.lastAction ? { key: peers.lastAction.entryId, word: peers.lastAction.word, label: peers.lastAction.label, at: peers.lastAction.at } : null;

  const openScenePair = (id: string) => setSel(id === "company" ? { kind: "cell", column: "economic", row: "economicEarnings" } : { kind: "cell", column: id, row: "economicEarnings" });
  const drawerTitle = !sel ? "" : sel.kind === "cell" ? "Figure" : sel.kind === "add" ? "Add a peer" : "Peer";
  const cellBody = () => {
    if (!sel || sel.kind !== "cell") return null;
    const col = table.columns.find((c) => c.id === sel.column);
    if (!col) return null;
    if (col.kind === "median") {
      const row = table.rows.find((r) => r.key === sel.row)!;
      const kind = ROWS.find((r) => r.key === sel.row)!.kind;
      const values = table.columns.filter((c) => c.kind === "peer" && c.figures && !c.figures.nm && c.figures[sel.row].ok).map((c) => ({ name: c.figures!.name, text: figureText(c.figures![sel.row], kind) }));
      return <CellDetail f={null} row={sel.row} medianInfo={{ values, text: row.cells[2].text }} />;
    }
    return <CellDetail f={col.figures} row={sel.row} status={col.status} />;
  };
  const selPeer = sel && sel.kind === "peer" ? st.peers.find((p) => p.cik === sel.cik) : null;
  const selExcluded = sel && sel.kind === "excluded" ? st.excluded.find((x) => x.peer.cik === sel.cik) : null;

  return (
    <div className="relative flex min-h-0 flex-1 flex-col bg-canvas">
      <main ref={mainRef} className="scroll-light relative min-h-0 flex-1 overflow-y-auto bg-canvas">
        <div className="mx-auto w-full max-w-[1400px] px-6 pt-5 pb-10 md:px-10">
          <p className="flex flex-wrap items-baseline gap-x-4 text-[13px] text-muted">
            <button type="button" onClick={onBack} className="hover:text-ink">
              ← ROIC vs cost of capital (step 5)
            </button>
            <span>
              {filing.company} · {filing.fiscalYear} · peers proposed by code from SEC data; figures computed by code; you choose the peers.
            </span>
          </p>

          <header className="mt-3">
            <div className="flex flex-wrap items-end gap-x-10 gap-y-3">
              {[
                [`${company} ROIC`, eco && eco.roic.ok ? pct(eco.roic.value) : "n/m", "text-ai", "economic"],
                [`${company} ROIC`, basic && basic.roic.ok ? pct(basic.roic.value) : peers.basic.status === "loading" ? "…" : "n/m", "text-ink", "basic"],
                ["Peer median ROIC", med.ok ? pct(med.value) : peers.open.length ? "…" : "n/m", "text-ink", `${table.medianOf} peer${table.medianOf === 1 ? "" : "s"} · basic`],
                ["Rank on economic earnings", scene.rank ? `${scene.rank} of ${scene.ranked}` : "—", "text-ink", "company economic, peers basic"],
              ].map(([label, v, cls, sub]) => (
                <div key={`${label}${sub}`}>
                  <p className={`num text-[40px] leading-none ${cls}`}>{v}</p>
                  <p className="mt-1.5 text-[13px] text-muted">
                    {label} <span className="text-[12px]">· {sub}</span>
                  </p>
                </div>
              ))}
            </div>
            <p className="mt-4 max-w-[75ch] font-serif text-[21px] leading-snug text-ink">{peersHeadline(company, eco, basic, table)}</p>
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
            {peers.progress.loaded < peers.progress.total && (
              <span className="num ml-auto text-[13px] text-muted" aria-live="polite">
                Reading the peers&apos; 10-Ks from EDGAR · {peers.progress.loaded} of {peers.progress.total}
              </span>
            )}
          </nav>

          <Chapter n={1} id={CHAPTERS[0].id} title={CHAPTERS[0].title} lead={`Net income says who reports a profit; economic earnings say who earns more than its capital costs. ${company} against its peers.`} explain={explainPeersChapter(1, company, table, scene, group)} onActive={setActive} onOpen={setSource}>
            {scene.pairs.length > 1 ? <PeersScene scene={scene} onOpen={openScenePair} /> : <p className="mt-6 rounded-sm bg-surface px-3 py-2 text-[15px] text-muted">{peers.proposed.status === "error" ? peers.proposed.error : "The scene plays once the peers' figures are in."}</p>}
          </Chapter>
          <Chapter n={2} id={CHAPTERS[1].id} title={CHAPTERS[1].title} lead="The same six figures for the company and each peer. Click any figure for its calculation and source." explain={explainPeersChapter(2, company, table, scene, group)} onActive={setActive} onOpen={setSource}>
            <PeersTable t={table} onOpen={(c) => setSel({ kind: "cell", ...c })} note={twiceNote(company, eco, basic)} />
          </Chapter>
          <Chapter n={3} id={CHAPTERS[2].id} title={CHAPTERS[2].title} lead="Proposed by code from the SEC data: same SIC code (or industry group), closest in revenue, a 10-K for the same year. Exclude, replace or add a peer, with a reason." explain={explainPeersChapter(3, company, table, scene, group)} onActive={setActive} onOpen={setSource}>
            {peers.proposal && (
              <ul className="mt-3 space-y-0.5 text-[14px] text-muted">
                {peers.proposal.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            )}
            {peers.proposed.status === "loading" && (
              <p className="mt-4 text-[15px] text-muted" role="status" aria-live="polite">
                {peers.waitText}
              </p>
            )}
            {peers.proposed.status === "error" && (
              <div className="mt-4 flex flex-wrap items-baseline gap-x-4 gap-y-2" role="alert">
                <p className="text-[15px] text-bad">{peers.proposed.error}</p>
                {filing.sic && (
                  <button type="button" onClick={peers.retryProposal} className="rounded-full border border-line px-3 py-0.5 text-[14px] text-ink hover:bg-ink/5">
                    Retry
                  </button>
                )}
              </div>
            )}
            <PeerBoxes peers={peers.peerFigs} excluded={st.excluded} runRevenueM={rf.result.current.statements.revenue.valueM} onOpen={setSel} />
            {peers.proposal && peers.proposal.rejected.length > 0 && (
              <details className="mt-6 text-[14px]">
                <summary className="cursor-pointer text-muted hover:text-ink">Left out by the rules ({peers.proposal.rejected.length})</summary>
                <ul className="mt-2 space-y-0.5 text-muted">
                  {peers.proposal.rejected.map((x) => (
                    <li key={x.cik}>
                      <span className="text-ink">{x.name}</span>: {x.reason}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </Chapter>
        </div>
      </main>

      <StepFooter
        step={6}
        confirmLabel="Confirm peers"
        status={status}
        blocked={peers.open.length > 0}
        confirmed={st.confirmed}
        confirmedText="✓ Peers confirmed · the benchmark is ready for the report."
        resetText="Reset the peer list to the proposal:"
        next={onNext ? { label: "Open step 7 →", onClick: onNext } : undefined}
        onConfirm={(note) => peers.confirm(note)}
        onReopen={(reason) => peers.reopen(reason)}
        onUndo={peers.lastAction ? () => peers.undo() : null}
        onReset={(reason) => peers.reset(reason)}
        aiPending={0}
        onConfirmAll={() => null}
      />
      {last && (
        <div className="pointer-events-none fixed right-4 bottom-16 z-30 w-[min(26rem,90vw)] [&>*]:pointer-events-auto">
          <UndoToast action={last} onUndo={() => peers.undo()} onExpire={() => peers.clearLastAction()} />
        </div>
      )}
      <Drawer open={!!sel} title={drawerTitle} onClose={() => setSel(null)}>
        {sel?.kind === "cell" && cellBody()}
        {selPeer && <PeerDetail key={selPeer.cik} peers={peers} peer={selPeer} periodEnd={facts.periodEnd} onDone={() => setSel(null)} />}
        {sel?.kind === "add" && <AddPeer peers={peers} periodEnd={facts.periodEnd} onDone={() => setSel(null)} />}
        {selExcluded && <AddPeer key={selExcluded.peer.cik} peers={peers} periodEnd={facts.periodEnd} back={selExcluded} onDone={() => setSel(null)} />}
      </Drawer>
      {source && <FilingSlideOver target={source} doc={doc} error={docError} onClose={() => setSource(null)} />}
    </div>
  );
}
