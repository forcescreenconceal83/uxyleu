// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
import Link from "next/link";
import { Logo } from "@/components/Logo";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col bg-canvas text-ink">
      <header className="flex h-12 items-center border-b border-line px-4 md:px-6">
        <Link href="/" aria-label="Footnote home">
          <Logo />
        </Link>
      </header>
      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-4 sm:px-6">
        <h1 className="font-serif text-[clamp(2.25rem,6vw,4rem)] leading-none tracking-tight">This page has no footnote.</h1>
        <p className="mt-4 text-lg text-muted">The address does not match a page of Footnote.</p>
        <div className="mt-8 flex flex-wrap gap-4">
          <Link href="/desk" className="rounded-full bg-human px-6 py-3 font-medium text-ink">
            Open the desk
          </Link>
          <Link href="/" className="px-2 py-3 underline decoration-human decoration-2 underline-offset-4">
            Back to the start
          </Link>
        </div>
      </div>
    </main>
  );
}
