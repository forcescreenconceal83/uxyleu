// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
"use client";

import { useState } from "react";
import type { CheckRow } from "@/lib/checks/decisions";
import type { CheckSource } from "@/lib/checks/types";
import { WORKFLOW, type ToolId } from "@/lib/workflow";
import { ACTION_WORD } from "../actionWords";
import { fmt } from "../reformulate/shared";
import { STATUS_MARK, STATUS_TONE, STATUS_WORD } from "./ChecksScene";

const H = ({ children }: { children: React.ReactNode }) => <h3 className="mt-5 mb-1.5 text-[12px] font-medium tracking-wide text-muted uppercase">{children}</h3>;
const stepName = (s: ToolId) => WORKFLOW.find((w) => w.id === s)?.name ?? `step ${s}`;
const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/**
 * One check in the drawer: what code found (blue), its figures with their
 * conversions, where they come from, how to fix it; then the analyst's
 * decision (yellow): "checked, acceptable because …" or back to the step that
 * fixes it, each with a reason; its history and Revert.
 */
export function CheckDrawer({
  row,
  onSource,
  onConfirm,
  onSendBack,
  onRevert,
}: {
  row: CheckRow;
  onSource: (s: CheckSource) => void;
  onConfirm: (reason: string) => string | null;
  onSendBack: (step: ToolId, reason: string) => string | null;
  onRevert: (reason: string) => string | null;
}) {
  const c = row.check;
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [reverting, setReverting] = useState(false);
  const act = (fn: () => string | null) => {
    const e = fn();
    setErr(e);
    if (!e) {
      setReason("");
      setReverting(false);
    }
  };
  const fixStep = c.fix.step;
  return (
    <div className="px-5 py-4 text-[15px] leading-snug">
      <p className="flex items-center gap-2">
        <span className={`num inline-flex size-5 items-center justify-center rounded-full text-[12px] ${STATUS_TONE[c.status]}`} aria-hidden="true">
          {STATUS_MARK[c.status]}
        </span>
        <span className="rounded-full bg-ai/10 px-2 py-0.5 text-[12px] text-ai">Code · {STATUS_WORD[c.status].toLowerCase()}</span>
      </p>
      <h2 className="mt-2 font-serif text-[22px] leading-tight">{c.title}</h2>
      <p className="mt-2 rounded-sm border-l-2 border-ai bg-ai/5 px-3 py-2">{c.explanation}</p>

      {c.figures.length > 0 && (
        <>
          <H>Figures</H>
          <ul className="space-y-1.5">
            {c.figures.map((f, i) => (
              <li key={i} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3">
                <span>{f.label}</span>
                <span className="num text-right">{f.valueM !== null ? `${fmt(f.valueM)} M$` : f.text}</span>
                {f.conversion && <span className="num col-span-2 text-[12px] text-muted">{f.conversion}</span>}
                {f.valueM !== null && f.text && <span className="num col-span-2 text-[12px] text-muted">{f.text}</span>}
              </li>
            ))}
          </ul>
        </>
      )}

      <H>Source</H>
      <ul className="space-y-1.5">
        {c.sources.map((s, i) => (
          <li key={i} className="flex items-baseline justify-between gap-3">
            <span className={s.kind === "xbrl" ? "num text-[13px]" : ""}>
              {s.label}
              {s.kind === "xbrl" && s.accession && <span className="block text-[12px] text-muted">accession {s.accession}</span>}
            </span>
            {s.kind === "page" && s.blockIndex !== undefined && s.blockIndex !== null && (
              <button type="button" onClick={() => onSource(s)} className="shrink-0 text-[13px] underline underline-offset-4 hover:text-ai">
                Show in the 10-K
              </button>
            )}
          </li>
        ))}
      </ul>

      <H>How to fix</H>
      <p>
        {c.fix.text}
        {fixStep && <span className="text-muted"> ({stepName(fixStep)})</span>}
      </p>

      <H>Your decision</H>
      {c.status === "pass" ? (
        <p className="text-muted">Nothing to decide: the check passes.{row.decision === "sent_back" ? ` It was sent back to step ${row.sentTo} and now passes.` : ""}</p>
      ) : (
        <>
          {row.decision !== "none" && row.entry && (
            <div className="mb-3 rounded-sm border-l-2 border-human bg-human/20 px-3 py-2">
              <p>
                {row.decision === "confirmed" ? "Checked, acceptable" : `Sent back to step ${row.sentTo}`} — “{row.entry.reason}”
              </p>
              <p className="text-[12px] text-muted">{when(row.entry.at)}</p>
              {row.stale && <p className="mt-1 text-[13px] text-bad">The check changed since: this decision no longer applies.</p>}
            </div>
          )}
          {(row.decision !== "confirmed" || row.stale) && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                act(() => onConfirm(reason));
              }}
              className="space-y-2"
            >
              <label className="block text-[13px] text-muted" htmlFor={`reason-${c.id}`}>
                Checked, acceptable because… / what to fix (required, kept in the journal)
              </label>
              <textarea id={`reason-${c.id}`} value={reason} onChange={(e) => setReason(e.target.value)} rows={2} className="w-full rounded-md border border-line bg-canvas px-2.5 py-1.5 text-[14px]" />
              <div className="flex flex-wrap gap-2">
                <button type="submit" className="rounded-full bg-human px-3 py-1 text-[14px] font-medium text-ink">
                  Confirm — acceptable
                </button>
                {fixStep && (
                  <button type="button" onClick={() => act(() => onSendBack(fixStep, reason))} className="rounded-full border border-ink/30 px-3 py-1 text-[14px] hover:bg-ink/5">
                    Open in step {fixStep} →
                  </button>
                )}
              </div>
            </form>
          )}
          {row.decision !== "none" &&
            (reverting ? (
              <form
                className="mt-3 flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  act(() => onRevert(reason));
                }}
              >
                <input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why withdraw it? (required)" className="min-w-0 flex-1 rounded-md border border-line px-2.5 py-1 text-[14px]" />
                <button type="submit" className="rounded-full border border-line px-3 py-0.5 text-[14px]">
                  Withdraw
                </button>
              </form>
            ) : (
              <button type="button" onClick={() => setReverting(true)} className="mt-3 text-[13px] text-muted underline underline-offset-4 hover:text-ink">
                Revert to code&rsquo;s result
              </button>
            ))}
        </>
      )}
      {err && <p className="mt-2 text-[13px] text-bad">{err}</p>}

      {row.history.length > 0 && (
        <>
          <H>History</H>
          <ol className="space-y-1 text-[13px]">
            {row.history.map(({ entry, undone }) => (
              <li key={entry.id} className={undone ? "text-muted line-through" : ""}>
                <span className="num text-muted">{when(entry.at)}</span> · {ACTION_WORD[entry.decision]}
                {entry.check?.sendTo ? ` (step ${entry.check.sendTo})` : ""}
                {entry.reason ? ` — “${entry.reason}”` : ""}
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
}
