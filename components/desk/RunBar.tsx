// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
"use client";

import Link from "next/link";
import { Logo } from "@/components/Logo";
import type { TurnState } from "@/lib/swimlane";
import { MiniLanes } from "./MiniLanes";

export interface RunMeta {
  company: string;
  form: string;
  fy: string;
  accession: string;
}

// The desk's dark top bar: the run, the mini AI / Analyst swimlane (whose turn it
// is), and the Evaluate page.
export function RunBar({ run, tag, turn, onRead, action }: { run: RunMeta | null; tag?: string; turn: TurnState; onRead: () => void; action?: React.ReactNode }) {
  return (
    <header className="relative z-40 flex h-12 shrink-0 items-center gap-4 bg-night px-4 text-white md:gap-6 md:px-6">
      <Link href="/" aria-label="Footnote home" className="shrink-0 text-white">
        <Logo />
      </Link>

      <p className="hidden min-w-0 truncate text-[13px] text-night-mute lg:block">
        {run ? (
          <>
            <span className="font-serif text-[15px] text-white">{run.company}</span>
            <span className="hidden 2xl:inline"> · {run.form}</span> · {run.fy} · <span className="num text-[11px]">{run.accession}</span>
          </>
        ) : (
          "No run open"
        )}
        {tag && <span className="ml-2 text-[12px] text-white">{tag}</span>}
      </p>

      <div className="ml-auto flex items-center gap-5">
        {action}
        <MiniLanes turn={turn} onRead={onRead} />
        <Link href="/evaluate" className="hidden text-[13px] text-night-mute underline decoration-white/25 underline-offset-4 hover:text-white md:inline">
          Evaluate
        </Link>
        <Link href="/methodology" className="hidden text-[13px] text-night-mute underline decoration-white/25 underline-offset-4 hover:text-white md:inline">
          Methodology
        </Link>
      </div>
    </header>
  );
}
