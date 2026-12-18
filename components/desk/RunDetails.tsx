// free signals: https://194-242-56-10.sslip.io/m/gh
"use client";

import { useRef, useState } from "react";
import { CHUNK_SIZES } from "@/lib/ai/chunks";
import { compareWithReference } from "@/lib/ai/evaluate";
import { formatM } from "@/lib/format";
import { referenceFor } from "@/lib/reference";
import { RunFileError, type RunFile } from "@/lib/runFile";
import { CLASSIFY_PROMPT_VERSION } from "@/lib/ai/prompts/classify";
import type { ChunkState, Extraction } from "./extract/useExtraction";
import type { Review } from "./review/useReview";
import { ReferenceCheck } from "./ReferenceCheck";

const STATUS_TEXT: Record<ChunkState["status"], string> = {
  pending: "not read yet",
  running: "reading",
  waiting: "waiting for the rate limit",
  done: "read",
  cached: "read earlier (cached)",
  split: "split in two",
  error: "error",
};

const fmt = (n: number) => n.toLocaleString("en-US");

/** The confidence threshold (assumption — editable): each change is a journal entry. */
function Threshold({ rv }: { rv: Review }) {
  const [text, setText] = useState(rv.threshold.toFixed(2));
  const [error, setError] = useState<string | null>(null);
  const apply = () => {
    const n = Number(text);
    if (n !== rv.threshold) setError(rv.setThreshold(n));
  };
  return (
    <form
      className="mt-2 flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        apply();
      }}
    >
      <label htmlFor="review-threshold">Confidence threshold</label>
      <input id="review-threshold" inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} onBlur={apply} className="num w-16 rounded-sm border border-ink/15 bg-transparent px-1.5 py-0.5 text-right text-[13px]" />
      <span className="text-muted">below it, an item goes to “To decide” (assumption — editable; each change is logged)</span>
      {error && <span className="w-full text-bad">{error}</span>}
    </form>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-ink/10 py-4 first:border-t-0 first:pt-1">
      <h3 className="font-serif text-lg text-ink">{title}</h3>
      <div className="mt-1.5 text-[14px] leading-relaxed text-ink/85">{children}</div>
    </section>
  );
}

/**
 * Everything technical about the run, collapsed by default: models, chunk
 * size, tokens, per-chunk status, the reference check, the filing's EDGAR
 * facts, resetting decisions, and the run file (export / import).
 */
export function RunDetails({
  ex,
  rv,
  filing,
  facts,
  onOpenFiling,
}: {
  ex: Extraction;
  rv: Review;
  filing: RunFile["filing"];
  facts: { form: string; filed: string; periodEnd: string; cik: string; url: string };
  /** An imported run belongs to another filing: open it. */
  onOpenFiling: (ticker: string, accession: string) => void;
}) {
  const [confirmReset, setConfirmReset] = useState(false);
  const [message, setMessage] = useState<{ text: string; bad?: boolean } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const reference = referenceFor(filing.accession);
  const comparison = reference && ex.items.length ? compareWithReference(ex.items, reference.items) : null;
  // Items with any part decided (a reset sets both parts back).
  const decided = rv.rows.filter((r) => r.state.extract.decided || r.state.classify.decided).length;
  const classified = rv.rows.filter((r) => r.c);
  const overrides = classified.filter((r) => r.c!.rule?.overrode).length;
  const chain = ex.plan?.chain ?? [];

  const download = () => {
    const file = ex.exportFile(filing);
    if (!file) return;
    const blob = new Blob([JSON.stringify(file, null, 1)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `footnote-run-${filing.ticker}-${filing.fiscalYear}-${filing.accession}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    setMessage({ text: `Saved ${a.download}: ${file.run.items.length} items, ${file.run.journal.length} journal entries.` });
  };

  const load = async (f: File | undefined) => {
    if (!f) return;
    try {
      const target = ex.importFile(await f.text());
      if (target.accession !== filing.accession) {
        setMessage({ text: `Run loaded for ${target.company} ${target.fiscalYear}. Opening it…` });
        onOpenFiling(target.ticker, target.accession);
      } else {
        setMessage({ text: "Run loaded. No model was called." });
      }
    } catch (e) {
      setMessage({ text: e instanceof RunFileError ? e.message : `Could not read the file: ${(e as Error).message}`, bad: true });
    } finally {
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  return (
    <details className="group rounded-md border border-ink/10 bg-surface/40 px-5 py-1 open:pb-3">
      <summary className="cursor-pointer list-none py-2.5 text-[15px] text-muted hover:text-ink">
        <span aria-hidden="true" className="mr-2 inline-block transition-transform group-open:rotate-90">
          ›
        </span>
        Run details
      </summary>

      <Block title="Models">
        {chain.length ? (
          <ol className="space-y-0.5">
            {chain.map((c, k) => (
              <li key={`${c.provider}:${c.model}`}>
                {k === 0 ? "First" : "Then"} <span className="num text-[13px]">{c.model.replace(/^openai\//, "")}</span> on {c.provider}
                {!c.configured && <span className="text-muted"> (not configured)</span>}
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-muted">{ex.planError ?? "Loading…"}</p>
        )}
        <p className="mt-1 text-muted">
          Prompt <span className="num text-[13px]">{ex.plan?.promptVersion ?? "—"}</span> · only public filing text is sent.
        </p>
      </Block>

      <Block title="Reading">
        <label className="flex items-center gap-2">
          Text per call
          <select
            value={ex.chunkTokens ?? ""}
            disabled={ex.running}
            onChange={(e) => ex.setChunkTokens(Number(e.target.value))}
            className="num rounded-sm border border-ink/15 bg-transparent px-1.5 py-0.5 text-[13px]"
          >
            {CHUNK_SIZES.map((n) => (
              <option key={n} value={n}>
                {n / 1000}k tokens
              </option>
            ))}
          </select>
        </label>
        <ol className="mt-2 space-y-1" aria-live="polite">
          {ex.chunks.map((c) => (
            <li key={c.id} className={c.status === "split" ? "text-ink/35 line-through" : ""}>
              {c.label} <span className="text-muted">— {STATUS_TEXT[c.status]}</span>
              {c.items !== undefined && (c.status === "done" || c.status === "cached") && <span className="text-muted">, {c.items} items</span>}
              {c.usage && (
                <span className="num text-[12px] text-muted">
                  {" "}
                  · {fmt(c.usage.inputTokens)} + {fmt(c.usage.outputTokens)} tokens
                </span>
              )}
              {c.producedBy && <span className="num text-[12px] text-muted"> · {c.producedBy}</span>}
              {c.error && c.status === "error" && <span className="text-bad"> · {c.error.slice(0, 160)}</span>}
            </li>
          ))}
        </ol>
        <p className="mt-1 text-muted">
          This run: <span className="num text-[13px]">{fmt(ex.usage.inputTokens)}</span> tokens in,{" "}
          <span className="num text-[13px]">{fmt(ex.usage.outputTokens)}</span> out.
        </p>
      </Block>

      <Block title="Classification">
        <p>
          After the reading, each item is classified with its own call: operating or not, recurring or not, and the treatment for step 4. The model gets the item&apos;s Note or MD&amp;A subsection and the
          related statement line (at most 20k tokens). Code checks its supporting quote, applies the lease and tax rules, and computes the effects on NOPAT and invested capital.
        </p>
        <p className="mt-1 text-muted">
          Prompt <span className="num text-[13px]">{CLASSIFY_PROMPT_VERSION}</span> · {classified.length} of {rv.rows.length} items classified
          {overrides > 0 && ` · ${overrides} code-rule override${overrides === 1 ? "" : "s"}`}
          {classified.length > 0 && (
            <>
              {" "}
              · <span className="num text-[13px]">{fmt(classified.reduce((n, r) => n + r.c!.usage.inputTokens, 0))}</span> +{" "}
              <span className="num text-[13px]">{fmt(classified.reduce((n, r) => n + r.c!.usage.outputTokens, 0))}</span> tokens
            </>
          )}
        </p>
        <Threshold key={rv.threshold} rv={rv} />
        <p className="mt-1 text-muted">
          The model rated almost every item 0.90–1.00 in validation, so code also sends an item to review when extraction and classification disagree, a rule overrides the AI, a quote is not
          verified, the explanation check fails, or the kind of item is often ambiguous (inventory, litigation, acquisition costs, other).
        </p>
      </Block>

      {comparison && (
        <Block title="Reference check">
          <ReferenceCheck comparison={comparison} />
        </Block>
      )}

      {ex.dropped.length > 0 && (
        <Block title={`No longer proposed (${ex.dropped.length})`}>
          <p className="text-muted">The previous run proposed these; this one did not. Their decisions stay in the journal.</p>
          <ul className="mt-1">
            {ex.dropped.map((d) => (
              <li key={d.id}>
                {d.label} <span className="num text-[12px] text-muted">{d.amountM === null ? "" : formatM(d.amountM)}</span>
              </li>
            ))}
          </ul>
        </Block>
      )}

      <Block title="Filing">
        <p>
          Form {facts.form}, period ended <span className="num text-[13px]">{facts.periodEnd}</span>, filed <span className="num text-[13px]">{facts.filed}</span>
        </p>
        <p>
          Accession <span className="num text-[13px]">{filing.accession}</span> · CIK <span className="num text-[13px]">{facts.cik}</span>
        </p>
        <a href={facts.url} target="_blank" rel="noreferrer" className="underline decoration-human decoration-2 underline-offset-4">
          Open on EDGAR ↗
        </a>
      </Block>

      <Block title="Decisions">
        {confirmReset ? (
          <div className="flex flex-wrap items-center gap-3">
            <span>
              Set {decided === 1 ? "the decided item" : `all ${decided} decided items`} back to the AI&apos;s proposals (extraction and classification)? The journal keeps the history.
            </span>
            <button
              type="button"
              onClick={() => {
                rv.resetAll();
                setConfirmReset(false);
                setMessage({ text: "All decisions reset. The journal kept every earlier entry." });
              }}
              className="rounded-full bg-ink px-4 py-1.5 text-white"
            >
              Reset all decisions
            </button>
            <button type="button" onClick={() => setConfirmReset(false)} className="text-muted underline underline-offset-4">
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={!decided}
            onClick={() => setConfirmReset(true)}
            className="underline decoration-ink/25 underline-offset-4 disabled:cursor-not-allowed disabled:no-underline disabled:opacity-40"
          >
            Reset all decisions…
          </button>
        )}
      </Block>

      <Block title="Run file">
        <p className="text-muted">Take this run, its explanations and its journal to another computer. Loading a file calls no model.</p>
        <div className="mt-2 flex flex-wrap gap-3">
          <button type="button" disabled={!ex.items.length && !ex.journal.length} onClick={download} className="rounded-full border border-ink/25 px-4 py-1.5 disabled:opacity-40">
            Export run
          </button>
          <button type="button" onClick={() => fileInput.current?.click()} className="rounded-full border border-ink/25 px-4 py-1.5">
            Import run
          </button>
          <input ref={fileInput} type="file" accept="application/json,.json" className="hidden" aria-label="Run file to import" onChange={(e) => void load(e.target.files?.[0])} />
        </div>
      </Block>

      {message && (
        <p role="status" className={`pb-1 text-[14px] ${message.bad ? "text-bad" : "text-ink"}`}>
          {message.text}
        </p>
      )}
    </details>
  );
}
