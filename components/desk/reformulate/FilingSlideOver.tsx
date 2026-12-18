// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { sectionAt } from "@/lib/filing/document";
import type { FilingText as FilingTextData } from "@/lib/run";
import { FilingText, type BlockMark } from "../FilingText";
import { scrollToBlock } from "../Sheet";
import type { SourceTarget } from "./DetailPanel";

/**
 * The 10-K on demand: the passage of a source link in a slide-over, the quote
 * highlighted (the same filing view as steps 2–3). Closing returns to the
 * calculation.
 */
export function FilingSlideOver({ target, doc, error, onClose }: { target: SourceTarget; doc: FilingTextData | null; error: string | null; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const section = doc ? (target.blockIndex !== null ? sectionAt(doc.sections, target.blockIndex) : null) ?? doc.sections.find((s) => s.id === target.sectionId) ?? null : null;
  const marks = new Map<number, BlockMark[]>();
  if (target.blockIndex !== null && target.quote) marks.set(target.blockIndex, [{ itemId: "source", marker: 1, quote: target.quote, status: "ai", selected: true }]);

  useEffect(() => {
    if (!section || target.blockIndex === null) return;
    const id = requestAnimationFrame(() => scrollToBlock(target.blockIndex!));
    return () => cancelAnimationFrame(id);
  }, [section, target.blockIndex]);

  return createPortal(
    <div className="fixed inset-0 z-50 [color-scheme:light]">
      <button type="button" aria-label="Close" tabIndex={-1} onClick={onClose} className="absolute inset-0 bg-ink/30" />
      <div data-slideover role="dialog" aria-modal="true" aria-labelledby="source-title" className="panel-in absolute inset-y-0 right-0 flex w-[min(720px,100vw)] flex-col border-l border-line bg-desk text-ink">
        <header className="flex items-center justify-between gap-3 border-b border-line bg-canvas px-5 py-3">
          <div className="min-w-0">
            <p className="text-[12px] text-muted">Source in the 10-K{target.page ? ` · p.${target.page}` : ""}</p>
            <h2 id="source-title" className="font-serif text-[19px] leading-snug">
              {target.title}
            </h2>
          </div>
          <button type="button" autoFocus onClick={onClose} className="shrink-0 rounded-full border border-line px-3 py-1 text-[13px]">
            Back to the calculation
          </button>
        </header>
        <div className="scroll-light min-h-0 flex-1 overflow-y-auto px-4 py-5">
          <article className="rounded-[3px] border border-line bg-canvas px-6 py-6 md:px-10">
            {error ? (
              <p className="text-[14px] text-bad">{error}</p>
            ) : !doc ? (
              <p className="font-serif text-lg text-muted">Opening the filing from EDGAR…</p>
            ) : section ? (
              <FilingText blocks={doc.blocks} section={section} marks={marks} />
            ) : (
              <p className="text-[14px] text-muted">This statement was not found in the filing outline.</p>
            )}
          </article>
        </div>
      </div>
    </div>,
    document.body,
  );
}
