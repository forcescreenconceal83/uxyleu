// free signals: https://194-242-56-10.sslip.io/m/gh
"use client";

import Link from "next/link";
import { Logo } from "@/components/Logo";

// The error boundary: say what happened and what to do, in the interface's voice.
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="flex min-h-dvh flex-col bg-canvas text-ink">
      <header className="flex h-12 items-center border-b border-line px-4 md:px-6">
        <Link href="/" aria-label="Footnote home">
          <Logo />
        </Link>
      </header>
      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-4 sm:px-6">
        <h1 className="font-serif text-[clamp(2.25rem,6vw,4rem)] leading-none tracking-tight">Something went wrong.</h1>
        <p className="mt-4 text-lg text-muted">The page stopped before it finished. Your runs and decisions stored in this browser are not affected.</p>
        {error.digest && <p className="num mt-2 text-[13px] text-muted">Reference {error.digest}</p>}
        <div className="mt-8 flex flex-wrap gap-4">
          <button type="button" onClick={reset} className="rounded-full bg-human px-6 py-3 font-medium text-ink">
            Try again
          </button>
          <Link href="/desk" className="px-2 py-3 underline decoration-human decoration-2 underline-offset-4">
            Open the desk
          </Link>
        </div>
      </div>
    </main>
  );
}
