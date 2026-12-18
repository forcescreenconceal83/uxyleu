import Link from "next/link";
import { Reveal } from "@/components/motion/Reveal";
import { TenKPage } from "./TenKPage";

const MARK_ROWS = [2, 5, 11, 16, 22];

export function Hero() {
  return (
    <section className="relative h-full overflow-hidden">
      <div className="mx-auto grid h-full max-w-6xl items-center gap-10 px-4 pt-14 pb-14 sm:px-6 lg:grid-cols-[1.15fr_1fr]">
        <Reveal className="relative z-10">
          <h1
            data-scene-heading
            tabIndex={-1}
            className="font-serif outline-none text-[clamp(3.25rem,9vw,7.5rem)] leading-[0.95] font-normal tracking-tight">
            Reported isn&rsquo;t <em className="text-human">earned.</em>
          </h1>
          <p className="mt-7 max-w-md text-lg text-night-mute">
            Footnote reads the 10-K so the footnotes count.
          </p>
          {/* The attribution hangs below the button, out of the flow: the centred column does not move. */}
          <div className="relative mt-10">
            <Link
              href="/desk"
              className="inline-flex items-center gap-2 rounded-full bg-human px-6 py-3 font-medium text-ink transition-transform hover:-translate-y-0.5"
            >
              Open the desk <span aria-hidden="true">→</span>
            </Link>
            <p className="absolute top-full left-0 mt-4 w-[min(36rem,calc(100vw-2rem))] text-[13px] leading-snug text-night-mute">
              Student project · HEC Lausanne, University of Lausanne · Group 10 · Autumn&nbsp;2026
            </p>
          </div>
        </Reveal>

        <Reveal
          delay={0.2}
          className="pointer-events-none absolute inset-y-0 right-[-30%] flex w-[90%] items-center opacity-35 lg:static lg:w-auto lg:opacity-100"
        >
          <TenKPage tone="ink" marks={MARK_ROWS} className="mx-auto h-auto w-full max-w-[min(420px,calc((100dvh-9rem)*0.77))] rotate-[-2deg]" />
        </Reveal>
      </div>
    </section>
  );
}
