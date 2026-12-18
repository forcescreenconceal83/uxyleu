// free signals: https://194-242-56-10.sslip.io/m/gh
"use client";

import { useState } from "react";

/**
 * "Confirm all N" for the "Proposed by AI" group: the analyst ticks "I
 * reviewed these N items" first; each item then gets its own journal
 * entries (extraction and classification), marked as a bulk confirmation.
 */
export function ConfirmAll({ n, onConfirm }: { n: number; onConfirm: (reviewed: boolean) => string | null }) {
  const [reviewed, setReviewed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!n) return null;
  return (
    <div className="mx-6 mb-3 rounded-md border border-line bg-canvas px-4 py-3">
      <label className="flex items-start gap-2 text-[14px] text-ink">
        <input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} className="mt-1 accent-[var(--color-human)]" />I reviewed these {n} item{n === 1 ? "" : "s"}
      </label>
      <button
        type="button"
        disabled={!reviewed}
        onClick={() => {
          const err = onConfirm(reviewed);
          setError(err);
          if (!err) setReviewed(false);
        }}
        className="mt-2 rounded-full bg-human px-4 py-1.5 text-[14px] font-medium text-ink disabled:opacity-40"
      >
        Confirm all {n}
      </button>
      <p className="mt-1.5 text-[12px] leading-snug text-muted">Accepts the extraction and the classification of each item, recorded as a bulk confirmation. The Evaluate page counts these apart.</p>
      {error && <p className="mt-1 text-[13px] text-bad">{error}</p>}
    </div>
  );
}
