"use client";

import { useId, useState } from "react";
import { GLOSSARY, type GlossaryKey } from "@/lib/reformulate/story";

/** A term with its one-line meaning on hover or focus (dotted underline). */
export function Term({ k, children }: { k: GlossaryKey; children?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <span className="relative inline-block">
      <span
        tabIndex={0}
        aria-describedby={open ? id : undefined}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        className="cursor-help underline decoration-ink/40 decoration-dotted underline-offset-4"
      >
        {children ?? k}
      </span>
      {open && (
        <span role="tooltip" id={id} className="absolute top-full left-0 z-30 mt-1 w-64 rounded-md border border-line bg-canvas px-3 py-2 text-left font-sans text-[12px] leading-snug font-normal text-ink normal-case shadow-[0_8px_24px_rgb(15_23_42/0.12)]">
          {GLOSSARY[k]}
        </span>
      )}
    </span>
  );
}
