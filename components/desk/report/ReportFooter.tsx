// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
"use client";

import { useState } from "react";
import type { SignOffStatus } from "@/lib/report/decisions";

/**
 * Step 8's footer bar (the step-4 pattern): the status, "Undo last change", the menu with
 * "Reset step 8…", then the sign-off: the analyst's name, "I have reviewed this report" and an
 * optional comment → "Sign off". Once signed (and nothing changed since), "Export PDF". Both
 * are blocked while the drawer is open; a reset needs a reason; everything is a journal entry.
 */
export function ReportFooter({
  status,
  signOff,
  blockers,
  blocked,
  onSign,
  onExport,
  onUndo,
  onReset,
}: {
  status: string;
  signOff: SignOffStatus;
  blockers: string[];
  blocked: boolean;
  onSign: (name: string, reviewed: boolean, comment: string) => string | null;
  onExport: () => void;
  onUndo: (() => string | null) | null;
  onReset: (reason: string) => string | null;
}) {
  const [name, setName] = useState(signOff.name ?? "");
  const [reviewed, setReviewed] = useState(false);
  const [comment, setComment] = useState("");
  const [signing, setSigning] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  const valid = signOff.signed && !signOff.stale;
  const done = (e: string | null) => {
    setErr(e);
    if (!e) {
      setReason("");
      setAsking(false);
      setSigning(false);
      setReviewed(false);
      setComment("");
    }
  };
  return (
    <footer className="shrink-0 border-t border-line bg-canvas/95 backdrop-blur" aria-label="Sign off">
      <div className="mx-auto flex w-full max-w-[1400px] flex-wrap items-center gap-x-4 gap-y-2 px-6 py-2.5 md:px-10">
        <p className="min-w-0 flex-1 text-[15px] leading-snug" aria-live="polite">
          <span className={valid ? "text-ok" : signOff.stale ? "text-bad" : "text-ink"}>{status}</span>
        </p>
        <span className="flex items-center gap-2">
          <button type="button" disabled={!onUndo} onClick={() => onUndo && setErr(onUndo())} className="rounded-full border border-line px-3 py-0.5 text-[14px] text-muted hover:text-ink disabled:opacity-40">
            Undo last change
          </button>
          <span className="relative">
            <button type="button" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((x) => !x)} className="rounded-full border border-line px-2.5 py-0.5 text-[14px] text-muted hover:text-ink" aria-label="More step-8 actions">
              ⋯
            </button>
            {menu && (
              <span role="menu" className="absolute right-0 bottom-full z-30 mb-1 w-56 rounded-md border border-line bg-canvas py-1 shadow-lg">
                <button type="button" role="menuitem" onClick={() => (setAsking(true), setMenu(false))} className="block w-full px-3 py-1.5 text-left text-[14px] hover:bg-ink/5">
                  Reset step 8…
                </button>
              </span>
            )}
          </span>
        </span>
        {valid ? (
          <button type="button" disabled={blocked} onClick={onExport} className="rounded-full bg-human px-4 py-1 text-[15px] font-medium text-ink disabled:opacity-40">
            Export PDF
          </button>
        ) : (
          <button type="button" disabled={blocked || blockers.length > 0} onClick={() => setSigning((x) => !x)} aria-expanded={signing} className="rounded-full bg-human px-4 py-1 text-[15px] font-medium text-ink disabled:opacity-40">
            {signOff.stale ? "Sign off again…" : "Sign off…"}
          </button>
        )}
        {signing && !valid && (
          <form
            className="flex w-full flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              done(onSign(name, reviewed, comment));
            }}
          >
            <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name (required)" aria-label="Analyst name" className="w-52 rounded-md border border-line px-2.5 py-1 text-[14px]" />
            <label className="flex items-center gap-1.5 text-[14px]">
              <input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} className="size-4 accent-[var(--color-ai)]" />I have reviewed this report
            </label>
            <input value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Comment (optional)" className="min-w-48 flex-1 rounded-md border border-line px-2.5 py-1 text-[14px]" />
            <button type="submit" className="rounded-full bg-human px-3 py-0.5 text-[14px] font-medium">
              Sign off
            </button>
            <button type="button" onClick={() => setSigning(false)} className="text-[14px] text-muted hover:text-ink">
              Cancel
            </button>
          </form>
        )}
        {asking && (
          <form
            className="flex w-full flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              done(onReset(reason));
            }}
          >
            <span className="text-[14px]">The neutral band u back to its default, and the sign-off withdrawn:</span>
            <input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (required, kept in the journal)" className="min-w-64 flex-1 rounded-md border border-line px-2.5 py-1 text-[14px]" />
            <button type="submit" className="rounded-full bg-human px-3 py-0.5 text-[14px] font-medium">
              Reset step 8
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
