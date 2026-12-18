// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
import type { Fig, SourceLink } from "@/lib/report/model";

const external = (s: SourceLink) => s.url.startsWith("http");

/** A figure: the number itself links to its source (10-K page, XBRL tag, published source or desk step). */
export function F({ f, className = "" }: { f: Fig | null; className?: string }) {
  if (!f) return <span className="text-muted">—</span>;
  const s = f.source;
  const title = `${s.label}${s.kind === "page" && s.quote ? ` — “${s.quote}”` : ""}${s.kind === "xbrl" && s.conversion ? ` — ${s.conversion}` : ""}`;
  return (
    <a href={s.url} title={title} {...(external(s) ? { target: "_blank", rel: "noopener noreferrer" } : {})} className={`num text-ink decoration-ai/40 underline-offset-2 hover:underline ${className}`}>
      {f.text}
    </a>
  );
}

export function Src({ s }: { s: SourceLink }) {
  return (
    <a href={s.url} {...(external(s) ? { target: "_blank", rel: "noopener noreferrer" } : {})} className="whitespace-nowrap text-ai underline-offset-2 hover:underline">
      {s.label}
    </a>
  );
}
