// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { formatM } from "@/lib/format";
import { exportJournal, type JournalEntry } from "@/lib/journal";
import { formatAssumption } from "@/lib/reformulate/decisions";
import { formatRoicAssumption } from "@/lib/roic/decisions";
import { formatThreshold } from "@/lib/report/decisions";
import { ACTION_WORD } from "../actionWords";

// Step 3 uses the same actions under the words the analyst saw.
const CLASSIFY_WORD: Partial<Record<JournalEntry["decision"], string>> = { accept: "Confirmed", modify: "Classification changed", regenerate: "Classification regenerated" };
const word = (e: JournalEntry) => (e.tool === "3-classify" ? (CLASSIFY_WORD[e.decision] ?? ACTION_WORD[e.decision]) : ACTION_WORD[e.decision]);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// The validation journal: every analyst decision, newest first, with JSON
// export. Append-only: changes and undos appear as their own entries.
export function JournalPanel({
  entries,
  run,
  onClose,
}: {
  entries: JournalEntry[];
  run: { company: string; accession: string; fiscalYear: string };
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const download = () => {
    const blob = new Blob([JSON.stringify(exportJournal(run, entries), null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `footnote-journal-${run.accession}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return createPortal(
    <div className="fixed inset-0 z-50 [color-scheme:light]">
      <button type="button" aria-label="Close" tabIndex={-1} onClick={onClose} className="absolute inset-0 bg-ink/30" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="journal-title"
        className="panel-in absolute inset-x-0 bottom-0 flex h-[85dvh] flex-col rounded-t-xl border-t border-line bg-canvas text-ink md:inset-y-0 md:right-0 md:left-auto md:h-auto md:w-[460px] md:rounded-none md:border-t-0 md:border-l"
      >
        <header className="flex items-center justify-between gap-3 px-5 pt-5">
          <h2 id="journal-title" className="font-serif text-2xl">
            Validation journal
          </h2>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={download}
              disabled={!entries.length}
              className="rounded-full border border-line px-3 py-1 text-[13px] disabled:opacity-40"
            >
              Export JSON
            </button>
            <button type="button" autoFocus onClick={onClose} aria-label="Close journal" className="num text-muted hover:text-ink">
              ✕
            </button>
          </div>
        </header>
        <p className="px-5 pt-2 text-[14px] text-muted">
          {entries.length} {entries.length === 1 ? "entry" : "entries"} for {run.company}, {run.fiscalYear}. Nothing is ever edited or removed: a changed decision is a new entry.
        </p>
        <ol className="scroll-light mt-3 min-h-0 flex-1 overflow-y-auto">
          {entries.length === 0 && <li className="px-5 text-[14px] text-muted">No decisions yet.</li>}
          {[...entries].reverse().map((e) => (
            <li key={e.id} className="border-t border-line px-5 py-3 text-[14px]">
              <p className="flex justify-between gap-3">
                <span className={e.explanation || e.decision === "regenerate" ? "text-muted" : "text-ink"}>
                  <span className="text-[12px] text-muted">{e.tool === "8-report" ? "8 · Report" : e.tool === "7-checks" ? "7 · Checks" : e.tool === "6-peers" ? "6 · Peers" : e.tool === "5-roic" ? "5 · ROIC" : e.tool === "4-reformulate" ? "4 · Reformulate" : e.tool === "3-classify" ? "3 · Classify" : "2 · Extract"} · </span>
                  {word(e)}
                  {e.bulk && <span className="text-muted"> (bulk)</span>}
                </span>
                <span className="num text-[11px] text-muted">{new Date(e.at).toLocaleString("en-GB")}</span>
              </p>
              <p className="mt-0.5 font-serif text-[16px] text-ink">{e.itemLabel}</p>
              {e.tool === "3-classify" && e.classification && (
                <p className="mt-0.5 text-[12px] text-muted">
                  AI proposed {cap(e.classification.proposed.operating)} · {cap(e.classification.proposed.recurring)} — {e.classification.proposed.treatment} ({Math.round(e.classification.proposed.confidence * 100)}%
                  {e.classification.proposed.rule ? `, code rule ${e.classification.proposed.rule}` : ""}) · <span className="num">{e.provider}/{e.model.replace(/^openai\//, "")}</span>
                  {e.classification.decided && (
                    <>
                      {" "}
                      → {cap(e.classification.decided.operating)} · {cap(e.classification.decided.recurring)} — {e.classification.decided.treatment}
                    </>
                  )}
                </p>
              )}
              {e.tool !== "3-classify" && e.aiProposal && (
                <p className="mt-0.5 text-[12px] text-muted">
                  AI proposed <span className="num">{e.aiProposal.amountM === null ? "—" : formatM(e.aiProposal.amountM)}</span> on p.{e.aiProposal.page ?? "—"} ·{" "}
                  <span className="num">{e.provider}/{e.model.replace(/^openai\//, "")}</span>
                  {e.newAmountM !== null && (
                    <>
                      {" "}
                      → <span className="num">{formatM(e.newAmountM)}</span>
                    </>
                  )}
                </p>
              )}
              {e.assumption && (
                <p className="mt-0.5 text-[12px] text-muted">
                  <span className="num">{(e.tool === "8-report" ? formatThreshold : e.tool === "5-roic" ? formatRoicAssumption : formatAssumption)(e.assumption.key, e.assumption.from)}</span> → <span className="num">{(e.tool === "8-report" ? formatThreshold : e.tool === "5-roic" ? formatRoicAssumption : formatAssumption)(e.assumption.key, e.assumption.to)}</span>
                </p>
              )}
              {e.snapshot && (
                <p className="num mt-0.5 text-[12px] text-muted">
                  {Object.entries(e.snapshot)
                    .map(([k, v]) => `${k} ${v.toFixed(1)}`)
                    .join(" · ")}
                </p>
              )}
              {e.carried && <p className="mt-0.5 text-[12px] text-muted">Kept from {e.carried.fromPromptVersion}</p>}
              {e.reason && !e.explanation && <p className="mt-1 text-[13px] text-muted">“{e.reason}”</p>}
              {e.explanation && (
                <p className="mt-0.5 text-[12px] text-muted">
                  {e.explanation.promptVersion} · {e.explanation.status} · {Math.round(e.explanation.verificationRate * 100)}% of quotes verified
                  {e.explanation.cached ? " · from cache" : ` · ${e.explanation.provider}/${e.explanation.model}`}
                </p>
              )}
            </li>
          ))}
        </ol>
      </div>
    </div>,
    document.body,
  );
}
