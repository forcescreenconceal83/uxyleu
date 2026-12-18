// free signals: https://194-242-56-10.sslip.io/m/gh
import Link from "next/link";
import { Reveal } from "@/components/motion/Reveal";

export function Closing() {
  return (
    <section className="flex h-full flex-col">
      <div className="flex flex-1 items-center">
      <Reveal className="mx-auto flex w-full max-w-6xl flex-col items-start gap-10 px-4 sm:px-6 md:flex-row md:items-end md:justify-between">
        <h2
          data-scene-heading
          tabIndex={-1}
          className="font-serif outline-none text-[clamp(2.5rem,6vw,4.75rem)] leading-none tracking-tight">
          Every number, <em className="text-human">sourced.</em>
        </h2>
        <Link
          href="/desk"
          className="inline-flex items-center gap-2 rounded-full bg-human px-6 py-3 font-medium text-ink transition-transform hover:-translate-y-0.5"
        >
          Open the desk <span aria-hidden="true">→</span>
        </Link>
      </Reveal>
      </div>
      <footer className="border-t border-white/10">
        <p className="mx-auto max-w-6xl px-4 py-6 text-xs text-night-mute sm:px-6">
          Data: SEC EDGAR · FRED. Student prototype, HEC Lausanne. Not investment advice.
        </p>
      </footer>
    </section>
  );
}
