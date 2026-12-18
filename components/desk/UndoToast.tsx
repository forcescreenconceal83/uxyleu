// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
"use client";

import { useEffect, useState } from "react";
import { UNDO_WINDOW_MS } from "@/lib/decisions";

/** The latest decision: what it did ("Accepted"), on what, and when. */
export interface UndoAction {
  key: string;
  word: string;
  label: string;
  at: number;
}

// "Undo" for 10 s after a decision; a thin bar drains with the time left.
export function UndoToast({ action, onUndo, onExpire }: { action: UndoAction | null; onUndo: () => void; onExpire: () => void }) {
  if (!action) return null;
  return <Toast key={`${action.key}:${action.at}`} action={action} onUndo={onUndo} onExpire={onExpire} />;
}

function Toast({ action, onUndo, onExpire }: { action: UndoAction; onUndo: () => void; onExpire: () => void }) {
  // Time already gone when this toast appeared (read once, at mount).
  const [elapsed] = useState(() => Math.max(0, Date.now() - action.at));
  useEffect(() => {
    const id = setTimeout(onExpire, Math.max(0, UNDO_WINDOW_MS - elapsed));
    return () => clearTimeout(id);
  }, [elapsed, onExpire]);

  return (
    <div role="status" className="toast-in relative mx-4 mb-4 overflow-hidden rounded-md border border-line bg-canvas text-ink shadow-[0_8px_24px_rgb(15_23_42/0.12)]">
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <p className="min-w-0 text-[14px] leading-snug">
          {action.word} · <span className="font-serif">{action.label}</span>
        </p>
        <button type="button" onClick={onUndo} className="shrink-0 font-medium underline decoration-human decoration-2 underline-offset-4">
          Undo
        </button>
      </div>
      <span
        aria-hidden="true"
        className="undo-drain absolute bottom-0 left-0 h-0.5 w-full bg-human"
        style={{ animationDuration: `${UNDO_WINDOW_MS}ms`, animationDelay: `-${elapsed}ms` }}
      />
    </div>
  );
}
