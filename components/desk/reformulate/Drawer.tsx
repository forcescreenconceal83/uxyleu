// free signals: https://194-242-56-10.sslip.io/m/gh
"use client";

import { AnimatePresence, useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";

/**
 * Step 4's details on demand: slides in from the right over the sheet (light
 * scrim behind). Closes with ×, Esc or a click on the scrim; focus moves into
 * the drawer and back to the element that opened it.
 */
export function Drawer({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: React.ReactNode }) {
  const reduced = useReducedMotion();
  const panel = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const id = requestAnimationFrame(() => panel.current?.querySelector<HTMLElement>("[data-drawer-close]")?.focus());
    const onKey = (e: KeyboardEvent) => {
      // The 10-K slide-over (above the drawer) handles its own Escape first.
      if (e.key === "Escape" && !document.querySelector("[data-slideover]")) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener("keydown", onKey);
      opener.current?.focus?.();
    };
  }, [open, onClose]);

  if (typeof document === "undefined") return null;
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-40 [color-scheme:light]">
          <m.button
            type="button"
            aria-label="Close the details"
            tabIndex={-1}
            onClick={onClose}
            className="absolute inset-0 bg-ink/15"
            initial={reduced ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
          />
          <m.div
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className="absolute inset-y-0 right-0 flex w-[min(440px,100vw)] flex-col border-l border-line bg-surface shadow-[-12px_0_32px_rgb(15_23_42/0.10)]"
            initial={reduced ? false : { x: 460 }}
            animate={{ x: 0 }}
            exit={{ x: 460 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
              <p className="text-[13px] font-medium tracking-wide text-muted uppercase">{title}</p>
              <button type="button" data-drawer-close onClick={onClose} aria-label="Close" className="rounded-full px-2 py-0.5 text-[18px] leading-none text-muted hover:bg-ink/5 hover:text-ink">
                ×
              </button>
            </div>
            <div className="scroll-light relative min-h-0 flex-1 overflow-y-auto">{children}</div>
          </m.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
