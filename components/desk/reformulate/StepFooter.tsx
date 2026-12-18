// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
"use client";

import { useState } from "react";

/**
 * The confirm bar at the bottom of the step-4 sheet: what is left (or that
 * everything ties out) on the left, "Undo last change", a menu with "Reset
 * step 4", "Confirm all AI proposals" when some wait, then the optional note
 * and "Confirm step 4" on the right. Disabled while anything is open. Every
 * action is a journal entry; a reset or a bulk confirmation needs a reason.
 */
export function StepFooter({
  status,
  action,
  blocked,
  confirmed,
  onConfirm,
  onReopen,
  onUndo,
  onReset,
  aiPending,
  pendingAllAi = true,
  onConfirmAll,
  step = 4,
  confirmedText = "✓ Step 4 confirmed · step 5 (ROIC vs cost of capital) is unlocked.",
  resetText = "Reset every step-4 assumption and line classification to code's proposals:",
  next,
  confirmLabel,
}: {
  status: string;
  /** "Decide →" for an open item, "Classify →" for a line. */
  action?: { label: string; onClick: () => void };
  blocked: boolean;
  confirmed: boolean;
  onConfirm: (note: string) => string | null;
  onReopen: (reason: string) => string | null;
  /** Undo the latest step-4 change (10 s); null when there is none to undo. */
  onUndo: (() => string | null) | null;
  onReset: (reason: string) => string | null;
  /** Proposals still to confirm (AI, or a section default for an unnamed remainder). */
  aiPending: number;
  pendingAllAi?: boolean;
  onConfirmAll: (reason: string) => string | null;
  /** The desk step this footer confirms (the bar is shared by steps 4 and 5). */
  step?: number;
  confirmedText?: string;
  resetText?: string;
  /** Once confirmed: the next step ("Open step 5 →"), or the steps that open next (step 5: 6 and 7). */
  next?: { label: string; onClick: () => void } | { label: string; onClick: () => void }[];
  /** The confirm button's words; default "Confirm step N". */
  confirmLabel?: string;
}) {
  const [note, setNote] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [reopening, setReopening] = useState(false);
  const [menu, setMenu] = useState(false);
  const [asking, setAsking] = useState<"reset" | "all" | null>(null);
  const [reason, setReason] = useState("");
  const run = (fn: () => string | null) => {
    const e = fn();
    setErr(e);
    if (!e) {
      setAsking(null);
      setReason("");
    }
  };
  return (
    <footer className="shrink-0 border-t border-line bg-canvas/95 backdrop-blur" aria-label={`Confirm step ${step}`}>
      <div className="mx-auto flex w-full max-w-[1400px] flex-wrap items-center gap-x-4 gap-y-2 px-6 py-2.5 md:px-10">
        <p className="flex min-w-0 flex-1 items-center text-[15px] leading-snug" aria-live="polite">
          <span title={confirmed ? undefined : status} className={`min-w-0 truncate ${confirmed ? "text-ok" : "text-ink"}`}>{confirmed ? confirmedText : status}</span>
          {confirmed &&
            (Array.isArray(next) ? next : next ? [next] : []).map((n) => (
              <button key={n.label} type="button" onClick={n.onClick} className="ml-2 shrink-0 rounded-full bg-human px-3 py-0.5 text-[14px] font-medium text-ink">
                {n.label}
              </button>
            ))}
          {action && !confirmed && (
            <button type="button" onClick={action.onClick} className="ml-2 shrink-0 rounded-full bg-human px-3 py-0.5 text-[14px] font-medium text-ink">
              {action.label}
            </button>
          )}
        </p>
        <span className="flex items-center gap-2">
          {aiPending > 0 && !confirmed && (
            <button type="button" onClick={() => (setAsking("all"), setMenu(false))} className="rounded-full border-2 border-ai px-3 py-0.5 text-[14px] text-ai hover:bg-ai/10">
              {pendingAllAi ? "Confirm all AI proposals" : "Confirm all proposals"} ({aiPending})
            </button>
          )}
          <button type="button" disabled={!onUndo} onClick={() => onUndo && setErr(onUndo())} className="rounded-full border border-line px-3 py-0.5 text-[14px] text-muted hover:text-ink disabled:opacity-40">
            Undo last change
          </button>
          <span className="relative">
            <button type="button" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((x) => !x)} className="rounded-full border border-line px-2.5 py-0.5 text-[14px] text-muted hover:text-ink" aria-label={`More step-${step} actions`}>
              ⋯
            </button>
            {menu && (
              <span role="menu" className="absolute right-0 bottom-full z-30 mb-1 w-56 rounded-md border border-line bg-canvas py-1 shadow-lg">
                <button type="button" role="menuitem" onClick={() => (setAsking("reset"), setMenu(false))} className="block w-full px-3 py-1.5 text-left text-[14px] hover:bg-ink/5">
                  Reset step {step}…
                </button>
              </span>
            )}
          </span>
        </span>
        {confirmed ? (
          reopening ? (
            <span className="flex items-center gap-2">
              <input autoFocus value={note} onChange={(e) => setNote(e.target.value)} placeholder="Why change it? (required)" className="w-64 rounded-md border border-line px-2.5 py-1 text-[14px]" />
              <button type="button" onClick={() => setErr(onReopen(note))} className="rounded-full border border-line px-3 py-1 text-[14px]">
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
            <button type="button" disabled={blocked} onClick={() => setErr(onConfirm(note))} className="rounded-full bg-human px-4 py-1 text-[15px] font-medium text-ink disabled:opacity-40">
              {confirmLabel ?? `Confirm step ${step}`}
            </button>
          </span>
        )}
        {asking && (
          <form
            className="flex w-full flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              run(() => (asking === "reset" ? onReset(reason) : onConfirmAll(reason)));
            }}
          >
            <span className="text-[14px]">{asking === "reset" ? resetText : `Confirm the ${aiPending} ${pendingAllAi ? "AI proposal" : "proposal"}${aiPending === 1 ? "" : "s"} as they stand:`}</span>
            <input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (required, kept in the journal)" className="min-w-64 flex-1 rounded-md border border-line px-2.5 py-1 text-[14px]" />
            <button type="submit" className="rounded-full bg-human px-3 py-0.5 text-[14px] font-medium">
              {asking === "reset" ? `Reset step ${step}` : "Confirm all"}
            </button>
            <button type="button" onClick={() => setAsking(null)} className="text-[14px] text-muted hover:text-ink">
              Cancel
            </button>
          </form>
        )}
        {err && <p className="w-full text-[13px] text-bad">{err}</p>}
      </div>
    </footer>
  );
}
