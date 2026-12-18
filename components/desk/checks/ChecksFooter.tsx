// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
"use client";

import { useState } from "react";

/**
 * Step 7's footer bar (the step-4 pattern): what is left on the left, "Undo
 * last change", the menu with "Reset step 7…", then the optional note and
 * "Confirm checks", blocked while a failure is open. A reset or a change of
 * decision needs a reason; everything is a journal entry.
 */
export function ChecksFooter({
  status,
  action,
  blocked,
  confirmed,
  onConfirm,
  onReopen,
  onUndo,
  onReset,
  next,
}: {
  status: string;
  action?: { label: string; onClick: () => void };
  blocked: boolean;
  confirmed: boolean;
  onConfirm: (note: string) => string | null;
  onReopen: (reason: string) => string | null;
  onUndo: (() => string | null) | null;
  onReset: (reason: string) => string | null;
  /** Once confirmed: the next step. */
  next?: { label: string; onClick: () => void };
}) {
  const [note, setNote] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [reopening, setReopening] = useState(false);
  const [menu, setMenu] = useState(false);
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  const done = (e: string | null) => {
    setErr(e);
    if (!e) {
      setNote("");
      setReason("");
      setAsking(false);
      setReopening(false);
    }
  };
  return (
    <footer className="shrink-0 border-t border-line bg-canvas/95 backdrop-blur" aria-label="Confirm checks">
      <div className="mx-auto flex w-full max-w-[1400px] flex-wrap items-center gap-x-4 gap-y-2 px-6 py-2.5 md:px-10">
        <p className="flex min-w-0 flex-1 items-center text-[15px] leading-snug" aria-live="polite">
          <span className={`min-w-0 ${confirmed ? "text-ok" : "text-ink"}`}>{confirmed ? "✓ Step 7 confirmed · the checks are signed off for the report." : status}</span>
          {confirmed && next && (
            <button type="button" onClick={next.onClick} className="ml-2 shrink-0 rounded-full bg-human px-3 py-0.5 text-[14px] font-medium text-ink">
              {next.label}
            </button>
          )}
          {action && !confirmed && (
            <button type="button" onClick={action.onClick} className="ml-2 shrink-0 rounded-full bg-human px-3 py-0.5 text-[14px] font-medium text-ink">
              {action.label}
            </button>
          )}
        </p>
        <span className="flex items-center gap-2">
          <button type="button" disabled={!onUndo} onClick={() => onUndo && setErr(onUndo())} className="rounded-full border border-line px-3 py-0.5 text-[14px] text-muted hover:text-ink disabled:opacity-40">
            Undo last change
          </button>
          <span className="relative">
            <button type="button" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((x) => !x)} className="rounded-full border border-line px-2.5 py-0.5 text-[14px] text-muted hover:text-ink" aria-label="More step-7 actions">
              ⋯
            </button>
            {menu && (
              <span role="menu" className="absolute right-0 bottom-full z-30 mb-1 w-56 rounded-md border border-line bg-canvas py-1 shadow-lg">
                <button type="button" role="menuitem" onClick={() => (setAsking(true), setMenu(false))} className="block w-full px-3 py-1.5 text-left text-[14px] hover:bg-ink/5">
                  Reset step 7…
                </button>
              </span>
            )}
          </span>
        </span>
        {confirmed ? (
          reopening ? (
            <span className="flex items-center gap-2">
              <input autoFocus value={note} onChange={(e) => setNote(e.target.value)} placeholder="Why change it? (required)" className="w-64 rounded-md border border-line px-2.5 py-1 text-[14px]" />
              <button type="button" onClick={() => done(onReopen(note))} className="rounded-full border border-line px-3 py-1 text-[14px]">
                Change decision
              </button>
            </span>
          ) : (
            <button type="button" onClick={() => setReopening(true)} className="text-[14px] text-muted underline underline-offset-4 hover:text-ink">
              Change decision
            </button>
          )
        ) : (
          <span className="flex items-center gap-2">
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional)" className="w-56 rounded-md border border-line px-2.5 py-1 text-[14px]" />
            <button type="button" disabled={blocked} onClick={() => done(onConfirm(note))} className="rounded-full bg-human px-4 py-1 text-[15px] font-medium text-ink disabled:opacity-40">
              Confirm checks
            </button>
          </span>
        )}
        {asking && (
          <form
            className="flex w-full flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              done(onReset(reason));
            }}
          >
            <span className="text-[14px]">Withdraw every step-7 decision and the confirmation:</span>
            <input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (required, kept in the journal)" className="min-w-64 flex-1 rounded-md border border-line px-2.5 py-1 text-[14px]" />
            <button type="submit" className="rounded-full bg-human px-3 py-0.5 text-[14px] font-medium">
              Reset step 7
            </button>
            <button type="button" onClick={() => setAsking(false)} className="text-[14px] text-muted hover:text-ink">
              Cancel
            </button>
          </form>
        )}
        {err && <p className="w-full text-[13px] text-bad">{err}</p>}
      </div>
    </footer>
  );
}
