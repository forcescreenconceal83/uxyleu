// free signals: https://194-242-56-10.sslip.io/m/gh
"use client";

import { sourceLabel } from "@/lib/ai/evaluate";
import type { CheckedEvidence, CheckedExplanation } from "@/lib/ai/explain";
import { EFFECTS_OF } from "@/lib/ai/verify";
import type { ExplainField } from "@/lib/ai/prompts/explain";
import type { Effect } from "@/lib/ai/prompts/current";

const HEADINGS: { field: ExplainField; title: string }[] = [
  { field: "whatHappened", title: "What happened" },
  { field: "howReported", title: "How it's reported" },
  { field: "whyItDistorts", title: "Why it doesn't reflect economic reality" },
  { field: "proposedAdjustment", title: "Proposed adjustment" },
  { field: "analystChecks", title: "What to check" },
];

const ARROW: Record<Effect, { sign: string; word: string }> = {
  increase: { sign: "▲", word: "increase" },
  decrease: { sign: "▼", word: "decrease" },
  none: { sign: "—", word: "no change" },
  unclear: { sign: "?", word: "unclear" },
};

export function EffectArrow({ label, effect }: { label: string; effect: Effect | undefined }) {
  if (!effect) return null;
  const a = ARROW[effect];
  return (
    <span className="num whitespace-nowrap" title={`${label}: ${a.word}`}>
      {label} <span className={effect === "increase" || effect === "decrease" ? "text-ink" : "text-muted"}>{a.sign}</span>
      <span className="sr-only"> {a.word}</span>
    </span>
  );
}

function Evidence({ e, onJumpTo }: { e: CheckedEvidence; onJumpTo: (blockIndex: number, sectionId: string | null) => void }) {
  return (
    <figure className="mt-2 border-l-2 border-line pl-3">
      <blockquote className="font-serif text-[14px] leading-snug text-ink/85">“{e.quote}”</blockquote>
      <figcaption className="mt-0.5">
        {e.verified && e.blockIndex !== null ? (
          <button
            type="button"
            onClick={() => onJumpTo(e.blockIndex!, e.sectionId)}
            className="num text-[12px] text-ink underline decoration-human decoration-2 underline-offset-4 hover:bg-human/30"
          >
            ✓ {sourceLabel(e.sectionId, e.page)} ↗
          </button>
        ) : (
          <span className="flag text-[13px]">Not found in the filing text</span>
        )}
      </figcaption>
    </figure>
  );
}

/**
 * The on-demand explanation of one item: five headings, each with the quotes
 * that support it (checked by code against the filing text sent to the model).
 */
export function ExplainPanel({
  explanation,
  busy,
  error,
  onExplain,
  onJumpTo,
}: {
  explanation: CheckedExplanation | undefined;
  busy: boolean;
  error: string | null;
  onExplain: (regenerate: boolean) => void;
  onJumpTo: (blockIndex: number, sectionId: string | null) => void;
}) {
  if (!explanation) {
    return (
      <div className="mt-7">
        <button
          type="button"
          disabled={busy}
          onClick={() => onExplain(false)}
          className={`rounded-full border-2 border-ai px-4 py-1.5 text-[14px] text-ai hover:bg-ai/10 disabled:opacity-80 ${busy ? "read-btn is-reading bg-ai/10" : ""}`}
        >
          {busy ? "Writing the explanation…" : "Explain"}
        </button>
        <p className="mt-1.5 text-[13px] text-muted">
          {busy ? "The AI reads this item's Note or MD&A section. About a minute." : "What happened, how it is reported, why it distorts, what to check: written by AI from this filing only."}
        </p>
        {error && <p className="mt-1 text-[13px] text-bad">{error}</p>}
      </div>
    );
  }

  const x = explanation;
  const body = (field: ExplainField) => {
    if (field === "analystChecks") {
      return (
        <ul className="list-disc space-y-1 pl-4">
          {x.analystChecks.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      );
    }
    if (field === "proposedAdjustment") {
      return (
        <>
          <p className="font-medium">{x.proposedAdjustment}</p>
          <p className="mt-1 flex flex-wrap gap-x-4 text-[13px]">
            {/* Directions follow from the adjustment (computed by code, as on the item). */}
            <EffectArrow label="NOPAT" effect={EFFECTS_OF[x.proposedAdjustment].nopat} />
            <EffectArrow label="Invested capital" effect={EFFECTS_OF[x.proposedAdjustment].investedCapital} />
          </p>
          <p className="mt-1">{x.adjustmentReason}</p>
        </>
      );
    }
    return <p>{x[field]}</p>;
  };

  return (
    <section aria-label="Explanation" className="mt-9 rounded-md border border-line border-l-4 border-l-ai bg-canvas px-4 py-3">
      <h4 className="font-serif text-[20px] leading-tight font-semibold text-ink">Explanation</h4>
      <p className="mt-0.5 flex flex-wrap items-center justify-between gap-2 text-[13px] text-muted">
        <span>
          <span className="text-ai">Written by AI</span> from the filing · <span className="num text-[12px]">{x.model}</span>
        </span>
        <span className={x.status === "verified" ? "text-ink" : "flag"}>
          {x.status === "verified" ? "Quotes verified" : "Partly unverified"} · {x.evidence.filter((e) => e.verified).length} of {x.evidence.length}
        </span>
      </p>
      {x.unsupported.length > 0 && (
        <p className="mt-1 text-[13px]">
          <span className="flag">
            No verified quote for: {x.unsupported.map((f) => HEADINGS.find((h) => h.field === f)!.title).join(", ")}. Check these statements in the filing.
          </span>
        </p>
      )}
      {(x.ungrounded ?? []).length > 0 && (
        <p className="mt-1 text-[13px]">
          <span className="flag">
            Not in the filing text: {x.ungrounded.map((n) => `“${n}”`).join(", ")}. Possibly outside knowledge; check before relying on it.
          </span>
        </p>
      )}
      {HEADINGS.map(({ field, title }) => {
        const quotes = x.evidence.filter((e) => e.supports === field);
        return (
          <details key={field} open className="group border-t border-line py-2 first-of-type:border-t-0">
            <summary className="cursor-pointer list-none font-serif text-[16px] text-ink">
              <span aria-hidden="true" className="mr-1.5 inline-block text-muted transition-transform group-open:rotate-90">›</span>
              {title}
            </summary>
            <div className="mt-1 text-[15px] leading-snug text-ink/90">{body(field)}</div>
            {quotes.map((e, k) => (
              <Evidence key={k} e={e} onJumpTo={onJumpTo} />
            ))}
            {!quotes.length && x.uncited.includes(field) && <p className="mt-1 text-[12px] text-muted">No quote cited</p>}
          </details>
        );
      })}
      <div className="mt-1 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2">
        <p className="text-[12px] text-muted">
          <span className="num">{x.provider}/{x.model}</span> · {x.promptVersion} · <span className="num">{x.usage.inputTokens.toLocaleString("en-US")}</span> +{" "}
          <span className="num">{x.usage.outputTokens.toLocaleString("en-US")}</span> tokens
        </p>
        <button
          type="button"
          disabled={busy}
          onClick={() => onExplain(true)}
          className="rounded-full border border-line px-3 py-1 text-[13px] disabled:opacity-60"
        >
          {busy ? "Regenerating…" : "Regenerate explanation"}
        </button>
      </div>
      {error && <p className="mt-1 text-[13px] text-bad">{error}</p>}
    </section>
  );
}
