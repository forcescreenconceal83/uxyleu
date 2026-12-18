// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
"use client";

import Link from "next/link";
import { useRef, useState, useSyncExternalStore } from "react";
import { ReferenceCheck } from "@/components/desk/ReferenceCheck";
import { compareWithReference } from "@/lib/ai/evaluate";
import { currentItem } from "@/lib/decisions";
import { referenceFor } from "@/lib/reference";
import type { EvalRun } from "@/lib/classify/evaluate";
import { ClassifierEvaluation, RunClassification } from "./ClassifierEvaluation";
import { StepFourReference } from "./StepFourReference";
import { RUN_STORAGE_PREFIX, RunFileError, parseRunFile, runStorageKey, type StoredRun } from "@/lib/runFile";

interface Listed {
  accession: string;
  run: StoredRun;
}

/** Every run stored in this browser (the desk saves one per filing). */
function readRuns(): Listed[] {
  const out: Listed[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(RUN_STORAGE_PREFIX)) continue;
      const run = JSON.parse(localStorage.getItem(key) ?? "null") as StoredRun | null;
      if (run?.items) out.push({ accession: key.slice(RUN_STORAGE_PREFIX.length), run });
    }
  } catch {
    // storage blocked: nothing to list
  }
  return out.sort((a, b) => (a.run.filing?.company ?? a.accession).localeCompare(b.run.filing?.company ?? b.accession));
}

// Re-read storage when another tab (or an import here) changes it.
const subscribe = (cb: () => void) => {
  window.addEventListener("storage", cb);
  window.addEventListener("footnote-runs", cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener("footnote-runs", cb);
  };
};
let cache: { key: string; runs: Listed[] } = { key: "", runs: [] };
function snapshot(): Listed[] {
  let key = "";
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith(RUN_STORAGE_PREFIX)) key += `${k}:${localStorage.getItem(k)?.length ?? 0};`;
    }
  } catch {}
  if (key !== cache.key) cache = { key, runs: readRuns() };
  return cache.runs;
}
const EMPTY: Listed[] = [];

const fmt = (n: number) => n.toLocaleString("en-US");

/** A stored run as the classifier evaluation reads it (items with their step-2 status folded). */
const evalRun = ({ accession, run }: Listed): EvalRun => ({
  accession,
  company: run.filing?.company ?? accession,
  items: run.items,
  classifications: run.classifications ?? {},
  journal: run.journal,
});

/**
 * What used to sit on the desk's technical panel, per stored run: models,
 * tokens and chunks, the reference check, and how the analyst decided.
 */
export function EvaluateRuns() {
  const runs = useSyncExternalStore(subscribe, snapshot, () => EMPTY);
  const [message, setMessage] = useState<{ text: string; bad?: boolean } | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const load = async (files: FileList | null) => {
    const loaded: string[] = [];
    for (const f of Array.from(files ?? [])) {
      try {
        const file = parseRunFile(await f.text());
        localStorage.setItem(runStorageKey(file.filing.accession), JSON.stringify({ ...file.run, filing: file.filing }));
        loaded.push(`${file.filing.company} ${file.filing.fiscalYear}`);
      } catch (e) {
        setMessage({ text: `${f.name}: ${e instanceof RunFileError ? e.message : (e as Error).message}`, bad: true });
        return;
      } finally {
        if (input.current) input.current.value = "";
      }
    }
    window.dispatchEvent(new Event("footnote-runs"));
    if (loaded.length) setMessage({ text: `Loaded ${loaded.join(", ")}. No model was called.` });
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
      <h1 className="font-serif text-[clamp(2.25rem,5vw,3.5rem)] leading-tight">Evaluate</h1>
      <p className="mt-3 max-w-2xl text-lg text-muted">
        Every run stored in this browser: what the AI proposed, how it compares with the hand-checked reference sets, and what the analyst decided.
      </p>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => input.current?.click()} className="rounded-full bg-human px-5 py-2 font-medium text-ink">
          Import runs
        </button>
        <input ref={input} type="file" multiple accept="application/json,.json" className="hidden" aria-label="Run files to import" onChange={(e) => void load(e.target.files)} />
        <span className="text-[14px] text-muted">Run files saved with “Export run” on the desk.</span>
      </div>
      {message && (
        <p role="status" className={`mt-3 text-[15px] ${message.bad ? "text-bad" : "text-ink"}`}>
          {message.text}
        </p>
      )}

      {runs.length === 0 && <p className="mt-12 font-serif text-xl text-muted">No run yet. Read a filing on the desk, or import a run file.</p>}

      <ClassifierEvaluation runs={runs.map(evalRun)} />

      {runs.map(({ accession, run }) => {
        const items = run.items.map((i) => currentItem(i, run.journal));
        const count = (s: string) => items.filter((i) => i.status === s).length;
        const edited = new Set(run.journal.filter((e) => e.decision === "modify").map((e) => e.itemId)).size;
        const reopened = run.journal.filter((e) => e.decision === "reopen").length;
        const reference = referenceFor(accession);
        const comparison = reference && items.length ? compareWithReference(items, reference.items) : null;
        const producers = [...new Set(run.chunks.map((c) => c.producedBy).filter(Boolean))];
        return (
          <section key={accession} aria-label={run.filing?.company ?? accession} className="mt-12 border-t border-line pt-8">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <h2 className="font-serif text-[28px]">
                {run.filing?.company ?? reference?.company ?? "Filing"} <span className="text-muted">{run.filing?.fiscalYear ?? ""}</span>
              </h2>
              {run.filing && (
                <Link href={`/desk?ticker=${run.filing.ticker}&accession=${accession}`} className="text-[15px] underline decoration-human decoration-2 underline-offset-4">
                  Open on the desk
                </Link>
              )}
            </div>
            <p className="num mt-1 text-[12px] text-muted">{accession}</p>

            <div className="mt-5 grid gap-8 md:grid-cols-2">
              <div>
                <h3 className="font-serif text-lg">Extraction decisions</h3>
                <p className="mt-1 text-[15px] leading-relaxed text-ink/85">
                  {items.length} items proposed by AI: {count("validated")} validated ({edited} with an edited amount), {count("rejected")} rejected,{" "}
                  {count("ai") + count("unverified")} still to decide. {reopened > 0 && `${reopened} decision${reopened === 1 ? " was" : "s were"} changed. `}
                  {run.journal.length} journal entries.
                </p>
              </div>
              <div>
                <h3 className="font-serif text-lg">Run</h3>
                <p className="mt-1 text-[15px] leading-relaxed text-ink/85">
                  Prompt <span className="num text-[13px]">{run.promptVersion ?? "—"}</span>, {run.chunkTokens / 1000}k tokens per call, {run.chunks.filter((c) => c.status !== "split").length} call
                  {run.chunks.length === 1 ? "" : "s"}. <span className="num text-[13px]">{fmt(run.usage.inputTokens)}</span> tokens in,{" "}
                  <span className="num text-[13px]">{fmt(run.usage.outputTokens)}</span> out.
                </p>
                {producers.length > 0 && <p className="num mt-1 text-[12px] text-muted">{producers.join(", ")}</p>}
              </div>
              <div className="md:col-span-2">
                <h3 className="font-serif text-lg">Review (extraction + classification)</h3>
                <RunClassification run={evalRun({ accession, run })} />
              </div>
            </div>

            {comparison ? (
              <div className="mt-6">
                <h3 className="font-serif text-lg">Reference check · {reference!.company}</h3>
                <div className="mt-2">
                  <ReferenceCheck comparison={comparison} />
                </div>
              </div>
            ) : (
              <p className="mt-6 text-[14px] text-muted">No hand-checked reference set for this filing yet.</p>
            )}
            <StepFourReference accession={accession} run={run} />
          </section>
        );
      })}
    </div>
  );
}
