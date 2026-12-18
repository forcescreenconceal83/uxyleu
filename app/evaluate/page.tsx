import type { Metadata } from "next";
import Link from "next/link";
import { EvaluateRuns } from "@/components/evaluate/EvaluateRuns";
import { Logo } from "@/components/Logo";

export const metadata: Metadata = { title: "Evaluate — Footnote" };

// Runs live in this browser's storage, so the list renders on the client.
export default function EvaluatePage() {
  return (
    <div className="min-h-dvh bg-canvas text-ink [color-scheme:light]">
      <header className="flex h-12 items-center justify-between border-b border-line px-4 md:px-6">
        <Link href="/" aria-label="Footnote home">
          <Logo />
        </Link>
        <Link href="/desk" className="text-[14px] text-muted hover:text-ink">
          Back to the desk
        </Link>
      </header>
      <EvaluateRuns />
    </div>
  );
}
