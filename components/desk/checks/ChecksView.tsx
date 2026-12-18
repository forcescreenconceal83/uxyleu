// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
"use client";

import { useMemo, useState } from "react";
import type { CheckRow } from "@/lib/checks/decisions";
import { AREAS, AREA_LABEL, type CheckSource } from "@/lib/checks/types";
import type { FilingText as FilingTextData } from "@/lib/run";
import type { ToolId } from "@/lib/workflow";
import type { Extraction } from "../extract/useExtraction";
import { Drawer } from "../reformulate/Drawer";
import type { SourceTarget } from "../reformulate/DetailPanel";
import { FilingSlideOver } from "../reformulate/FilingSlideOver";
import { useReformulation } from "../reformulate/useReformulation";
import type { Review } from "../review/useReview";
import { UndoToast } from "../UndoToast";
import { CheckDrawer } from "./CheckDrawer";
import { ChecksFooter } from "./ChecksFooter";
import { ChecksScene, HATCH, STATUS_MARK, STATUS_TONE, STATUS_WORD } from "./ChecksScene";
import { useChecks } from "./useChecks";
import { useRoic } from "../roic/useRoic";
import { highRoicSentence } from "@/lib/roic/scene";
import { shortName } from "@/lib/reformulate/story";

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** The analyst's decision on a row, in words (yellow), or code's result (blue) when there is none. */
function DecisionCell({ row }: { row: CheckRow }) {
  if (row.check.status === "pass") return <span className="text-[13px] text-muted">{row.decision === "sent_back" ? `Fixed in step ${row.sentTo}` : "—"}</span>;
  if (row.decision === "none" || row.stale)
    return <span className="rounded-full bg-ai/10 px-2 py-0.5 text-[12px] text-ai">{row.stale ? "Changed since decided · to look at" : "Code · to look at"}</span>;
  return (
    <span className="block rounded-sm bg-human/30 px-2 py-1 text-[13px] leading-snug">
      {row.decision === "confirmed" ? "Acceptable" : `Sent to step ${row.sentTo}`}: “{row.entry?.reason}”
    </span>
  );
}

/**
 * Step 7 on the desk: code checks the run as step 4 left it (totals, tie-outs,
 * the income chain, units, signs, sources, year over year, tax, the method's
 * fit) and the analyst confirms each warning or failure, or sends it back to
 * the step that fixes it. A full-width sheet: the summary, the scene, the
 * checks by area; details in the drawer; "Confirm checks" in the footer.
 */
export function ChecksView({
  ex,
  rv,
  filing,
  doc,
  docError,
  sic,
  onBack,
  onOpenStep,
  onNext,
}: {
  ex: Extraction;
  rv: Review;
  filing: { cik: string; accession: string; company: string; fiscalYear: string; ticker: string; doc: string };
  doc: FilingTextData | null;
  docError: string | null;
  sic: string | null | undefined;
  onBack: () => void;
  onOpenStep: (step: ToolId) => void;
  /** Once confirmed: step 8 (rating & report). */
  onNext?: () => void;
}) {
  const rf = useReformulation(ex, rv, filing, doc);
  // Step 5's figures: the Return checks (ROE identity, ROIC plausibility, WACC inputs).
  const roic = useRoic(ex, rf, filing, sic);
  const result = rf.result;
  const figures = roic.figures;
  const open = roic.open;
  const company = shortName(filing.company, filing.ticker);
  const roicInput = useMemo(() => (figures && result ? { ratios: figures.ratios, wacc: figures.wacc, open, highRoic: highRoicSentence(company, result.current, figures.ratios.economic.current) } : null), [figures, open, result, company]);
  const ch = useChecks(ex, rv, rf, sic, roicInput);
  const [selId, setSelId] = useState<string | null>(null);
  const [source, setSource] = useState<SourceTarget | null>(null);

  if (!ch.ready) {
    return (
      <div className="flex flex-1 items-center justify-center bg-canvas">
        <div className="text-center">
          {rf.error ? <p className="text-[15px] text-bad">{rf.error}</p> : <p className="font-serif text-lg text-muted">Running the checks on the step-4 figures…</p>}
          <button type="button" onClick={onBack} className="mt-4 text-[14px] underline decoration-human decoration-2 underline-offset-4">
            ← Back to step 4
          </button>
        </div>
      </div>
    );
  }

  const st = ch.state;
  const s = ch.summary;
  const sel = st.rows.find((r) => r.check.id === selId) ?? null;
  const openSource = (x: CheckSource) => setSource({ title: x.label, sectionId: x.sectionId ?? null, blockIndex: x.blockIndex ?? null, quote: x.quote, page: x.page });
  const lead =
    st.openFails.length > 0
      ? `${plural(st.openFails.length, "failure")} to settle before the checks can be confirmed: ${st.openFails.map((r) => r.check.title.toLowerCase()).join("; ")}.`
      : st.openWarnings.length > 0
        ? `${plural(st.openWarnings.length, "warning")} to look at; nothing blocks the confirmation.`
        : s.warn + s.fail > 0
          ? "Every warning and failure has been looked at by the analyst."
          : "Every check passes.";
  const caption = `checks pass. Code ran ${s.total} checks on the figures of ${ch.checks.some((c) => c.area === "return") ? "steps 4 and 5" : "step 4"}${s.warn + s.fail ? `: ${[s.warn ? plural(s.warn, "warning") : "", s.fail ? plural(s.fail, "failure") : ""].filter(Boolean).join(" and ")} ${s.warn + s.fail === 1 ? " is" : " are"} marked for you` : ""}.`;
  const firstOpen = st.openFails[0] ?? st.openWarnings[0];
  const footerStatus = st.confirmationStale
    ? `The checks changed since they were confirmed: ${st.openFails.map((r) => r.check.title).join("; ")}.`
    : st.openFails.length
      ? `${plural(st.openFails.length, "failure")} open: ${st.openFails.map((r) => r.check.title).join("; ")}`
      : st.openWarnings.length
        ? `${plural(st.openWarnings.length, "warning")} not yet looked at (they do not block).`
        : `${s.text}. Ready to confirm.`;

  return (
    <div className="relative flex min-h-0 flex-1 flex-col bg-canvas">
      <main className="scroll-light relative min-h-0 flex-1 overflow-y-auto bg-canvas">
        <div className="mx-auto w-full max-w-[1400px] px-6 pt-5 pb-10 md:px-10">
          <p className="flex flex-wrap items-baseline gap-x-4 text-[13px] text-muted">
            <button type="button" onClick={onBack} className="hover:text-ink">
              ← Step 4 · NOPAT & net operating assets
            </button>
            <span>
              {filing.company} · {filing.fiscalYear} · Code checks every total, sign and source; you confirm or send back.
            </span>
          </p>
          <h1 className="mt-3 font-serif text-[34px] leading-tight">
            <span className="mr-2 text-ai">7</span>Consistency checks
          </h1>
          <p className="mt-1 flex flex-wrap items-baseline gap-x-3 text-[19px]">
            <span className="num">{s.text}</span>
          </p>
          <p className="mt-1 text-[17px] leading-snug text-muted">{lead}</p>

          <ChecksScene rows={st.rows} caption={caption} onPick={setSelId} />

          <table className="mt-6 w-full border-collapse text-left text-[15px]">
            <thead>
              <tr className="border-b border-ink/20 text-[12px] tracking-wide text-muted uppercase">
                <th scope="col" className="w-[7.5rem] py-2 font-medium">Result</th>
                <th scope="col" className="w-[17rem] py-2 font-medium">Check</th>
                <th scope="col" className="py-2 font-medium">What code found</th>
                <th scope="col" className="w-[15rem] py-2 font-medium">Decision</th>
                <th scope="col" className="w-[7rem] py-2 font-medium">
                  <span className="sr-only">Source</span>
                </th>
              </tr>
            </thead>
            {AREAS.map((a) => {
              const rows = st.rows.filter((r) => r.check.area === a);
              if (!rows.length) return null;
              return (
                <tbody key={a}>
                  <tr>
                    <th scope="rowgroup" colSpan={5} className="pt-5 pb-1.5 font-serif text-[19px] font-normal">
                      {AREA_LABEL[a]}
                      <span className="ml-2 font-sans text-[13px] text-muted">
                        {rows.filter((r) => r.check.status === "pass").length}/{rows.length} pass
                      </span>
                    </th>
                  </tr>
                  {rows.map((r) => (
                    <tr key={r.check.id} className={`border-t border-line align-top ${selId === r.check.id ? "bg-ai/5" : ""}`} style={r.open ? HATCH : undefined}>
                      <td className="py-2.5 pr-3">
                        <span className="inline-flex items-center gap-1.5 text-[14px]">
                          <span aria-hidden="true" className={`num inline-flex size-5 items-center justify-center rounded-full text-[12px] ${STATUS_TONE[r.check.status]}`}>
                            {STATUS_MARK[r.check.status]}
                          </span>
                          {STATUS_WORD[r.check.status]}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3">
                        <button type="button" onClick={() => setSelId(r.check.id)} className="text-left leading-snug hover:underline">
                          {r.check.title}
                        </button>
                      </td>
                      <td className="py-2.5 pr-4 leading-snug text-ink/85">{r.check.explanation}</td>
                      <td className="py-2.5 pr-3">
                        <DecisionCell row={r} />
                      </td>
                      <td className="py-2.5 text-right">
                        <button type="button" onClick={() => setSelId(r.check.id)} className="text-[13px] whitespace-nowrap underline underline-offset-4 hover:text-ai">
                          {r.open ? "Decide →" : "Show source"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              );
            })}
          </table>
          <p className="mt-6 text-[13px] text-muted">
            Tolerances: totals within 0.5 M$ (rounding in the filing); NOPAT methods within 0.05 M$; year-over-year moves above 50% on lines of at least 1% of total assets; data signals above 30% of total assets. No difference is ever plugged.
          </p>
        </div>
      </main>

      <ChecksFooter
        status={footerStatus}
        action={firstOpen ? { label: firstOpen.check.status === "fail" ? "Settle →" : "Look →", onClick: () => setSelId(firstOpen.check.id) } : undefined}
        blocked={st.openFails.length > 0 || !!sel}
        confirmed={st.confirmed}
        onConfirm={(note) => ch.confirm(note)}
        onReopen={(reason) => ch.reopen(reason)}
        onUndo={ch.lastAction ? () => ch.undo() : null}
        onReset={(reason) => ch.reset(reason)}
        next={onNext ? { label: "Open step 8 →", onClick: onNext } : undefined}
      />
      {ch.lastAction && (
        <div className="pointer-events-none fixed right-4 bottom-16 z-30 w-[min(26rem,90vw)] [&>*]:pointer-events-auto">
          <UndoToast action={{ key: ch.lastAction.entryId, word: ch.lastAction.word, label: ch.lastAction.label, at: ch.lastAction.at }} onUndo={() => ch.undo()} onExpire={ch.clearLastAction} />
        </div>
      )}
      <Drawer open={!!sel} title="Check" onClose={() => setSelId(null)}>
        {sel && (
          <CheckDrawer
            key={sel.check.id + sel.decision}
            row={sel}
            onSource={openSource}
            onConfirm={(reason) => ch.confirmCheck(sel.check, reason)}
            onSendBack={(step, reason) => {
              const e = ch.sendBack(sel.check, step, reason);
              if (!e) onOpenStep(step);
              return e;
            }}
            onRevert={(reason) => ch.revert(sel.check, reason)}
          />
        )}
      </Drawer>
      {source && <FilingSlideOver target={source} doc={doc} error={docError} onClose={() => setSource(null)} />}
    </div>
  );
}
