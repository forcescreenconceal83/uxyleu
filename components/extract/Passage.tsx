// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
import { splitHighlights } from "@/lib/highlight";

// A verbatim sentence from the filing, with the key words under the highlighter.
export function Passage({ text, highlights, lit = true }: { text: string; highlights: string[]; lit?: boolean }) {
  return (
    <p className="font-serif text-[17px] leading-relaxed text-ink md:text-lg">
      {splitHighlights(text, highlights).map((r, i) =>
        r.highlighted ? (
          <mark key={i} className={`hl bg-transparent text-inherit ${lit ? "is-on" : ""}`}>
            {r.text}
          </mark>
        ) : (
          <span key={i}>{r.text}</span>
        ),
      )}
    </p>
  );
}
