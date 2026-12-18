// free signals: https://194-242-56-10.sslip.io/m/gh
"use client";

import { useEffect, useState } from "react";
import type { Extraction } from "./extract/useExtraction";
import type { Review } from "./review/useReview";

function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [active]);
  return now;
}

/** "MD&A, the cash flow statement and 13 notes": what a chunk covers, in words. */
export function coverage(sectionIds: string[]): string {
  const notes = sectionIds.filter((s) => s.startsWith("note-")).length;
  const parts = [
    sectionIds.includes("item-7") && "MD&A",
    sectionIds.includes("stmt-cash-flows") && "the cash flow statement",
    notes && `${notes} note${notes === 1 ? "" : "s"}`,
  ].filter(Boolean) as string[];
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : (parts[0] ?? "the filing");
}

// The one action at the top of the sheet. Everything technical about the
// run lives in "Run details" (children), collapsed.
export function ReadAction({
  ex,
  rv,
  title,
  subtitle,
  formerName,
  children,
}: {
  ex: Extraction;
  rv: Review;
  title: string;
  subtitle: string;
  /** Today's name when the company has changed it since this filing. */
  formerName: string | null;
  children: React.ReactNode;
}) {
  const [confirmAgain, setConfirmAgain] = useState(false);
  const waitingChunk = ex.chunks.find((c) => c.status === "waiting");
  const now = useNow(!!waitingChunk || !!rv.waitUntil);
  const classified = rv.rows.filter((r) => r.c).length;
  const toClassify = rv.rows.filter((r) => r.state.status !== "rejected" && r.state.classifiable).length;
  const live = ex.chunks.filter((c) => c.status !== "split");
  const done = live.filter((c) => c.status === "done" || c.status === "cached").length;
  const runningChunk = ex.chunks.find((c) => c.status === "running" || c.status === "waiting");
  const finished = live.length > 0 && done === live.length;
  const failed = ex.chunks.find((c) => c.status === "error");
  const configured = ex.plan?.configured ?? false;
  const allSections = [...new Set(live.flatMap((c) => c.sectionIds))];

  let action: React.ReactNode;
  if (ex.running) {
    action = (
      <div className="flex items-center gap-4">
        <span className="read-btn is-reading inline-flex items-center gap-3 rounded-full bg-ai px-6 py-3 font-serif text-lg text-white">
          <span aria-hidden="true" className="read-dot" />
          Reading{live.length > 1 ? ` · ${Math.min(done + 1, live.length)} of ${live.length}` : "…"}
        </span>
        <button type="button" onClick={ex.stop} className="text-sm text-muted underline decoration-ink/20 underline-offset-4 hover:text-ink">
          Stop
        </button>
      </div>
    );
  } else if (rv.running || rv.queued) {
    action = (
      <div className="flex items-center gap-4">
        <span className="read-btn is-reading inline-flex items-center gap-3 rounded-full bg-ai px-6 py-3 font-serif text-lg text-white">
          <span aria-hidden="true" className="read-dot" />
          Classifying · {Math.min(classified + 1, toClassify)} of {toClassify}
        </span>
        <button type="button" onClick={rv.stop} className="text-sm text-muted underline decoration-ink/20 underline-offset-4 hover:text-ink">
          Stop
        </button>
      </div>
    );
  } else if (finished && rv.pending > 0 && !confirmAgain) {
    // A run read before classification existed, or whose classification stopped: one click finishes it.
    action = (
      <button
        type="button"
        disabled={!configured}
        onClick={rv.classifyAll}
        className="read-btn rounded-full bg-human px-7 py-3 font-serif text-lg text-ink transition-transform hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-40"
      >
        Classify {rv.pending} item{rv.pending === 1 ? "" : "s"}
      </button>
    );
  } else if (finished && !confirmAgain) {
    action = (
      <button
        type="button"
        onClick={() => setConfirmAgain(true)}
        className="rounded-full border border-ink/25 px-5 py-2.5 font-serif text-base text-ink transition-colors hover:border-ink/60"
      >
        Read again
      </button>
    );
  } else if (finished && confirmAgain) {
    action = (
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className="text-ink">Ask the model to read this filing again? Your decisions stay on the items it finds again.</span>
        <button
          type="button"
          onClick={() => {
            setConfirmAgain(false);
            void ex.run({ fresh: true });
          }}
          className="rounded-full bg-human px-4 py-1.5 font-medium text-ink"
        >
          Read again
        </button>
        <button type="button" onClick={() => setConfirmAgain(false)} className="text-muted underline underline-offset-4">
          Cancel
        </button>
      </div>
    );
  } else if (ex.plan?.unrecognised && !ex.plan.full && done === 0) {
    // Never send a whole filing without asking: the click on the button is the confirmation.
    action = (
      <button
        type="button"
        disabled={!configured}
        onClick={ex.readWholeFiling}
        title={ex.plan.message ?? undefined}
        className="read-btn rounded-full border-2 border-human px-7 py-3 font-serif text-lg text-ink transition-transform hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-40"
      >
        Read all {ex.plan.pages} pages
      </button>
    );
  } else {
    action = (
      <button
        type="button"
        disabled={!configured}
        onClick={() => void ex.run()}
        title={ex.plan?.message ?? undefined}
        className="read-btn rounded-full bg-human px-7 py-3 font-serif text-lg text-ink transition-transform hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-40"
      >
        {done > 0 ? "Continue reading" : ex.plan ? "Read this filing" : "Preparing…"}
      </button>
    );
  }

  // One sentence that says what is happening, in the reader's words.
  let line: string | null = null;
  const busyRow = rv.busy?.part === "classification" ? rv.rows.find((r) => r.proposal.id === rv.busy!.id) : null;
  if (waitingChunk?.waitUntil) line = `The model asked us to wait · ${Math.max(0, Math.ceil((waitingChunk.waitUntil - now) / 1000))} s`;
  else if (runningChunk) line = `The AI is reading ${coverage(runningChunk.sectionIds)}.`;
  else if (rv.waitUntil) line = `The model asked us to wait · ${Math.max(0, Math.ceil((rv.waitUntil - now) / 1000))} s`;
  else if (rv.running || rv.queued) line = busyRow ? `The AI is classifying “${busyRow.item.label}”: operating or not, recurring or not, and how to treat it.` : "The AI is classifying the items.";
  else if (finished && rv.pending > 0) line = `${ex.items.length} item${ex.items.length === 1 ? "" : "s"} proposed by AI; ${rv.pending} not classified yet.`;
  else if (failed && !ex.running) line = `Reading stopped: ${failed.error?.slice(0, 160) ?? "error"}`;
  else if (finished) line = `${ex.items.length} item${ex.items.length === 1 ? "" : "s"} proposed and classified by AI in ${coverage(allSections)}. Every quote was checked against the filing; you decide on each item.`;
  else if (ex.staleRun) line = "This filing was read with an earlier prompt. Reading it again keeps your decisions on the items found again.";
  else if (ex.plan && !configured) line = ex.plan.message;
  else if (ex.plan?.unrecognised && done === 0)
    line = `This filing’s structure wasn’t recognised: no Item, statement or note headings were found. Read all ${ex.plan.pages} pages?`;
  else if (ex.planError) line = ex.planError;
  else if (ex.plan) line = `The AI reads ${coverage(allSections)}, proposes the items that distort earnings and how to treat each one. You decide on each item.`;

  return (
    <header className="pb-8">
      <h1 data-sheet-title tabIndex={-1} className="font-serif text-[clamp(2.25rem,4.5vw,3.25rem)] leading-[1.02] tracking-tight text-ink outline-none">
        {title}
      </h1>
      <p className="mt-2 font-serif text-lg text-muted">
        {subtitle}
        {formerName && <span className="text-base"> · now {formerName}</span>}
      </p>
      <div className="mt-7">{action}</div>
      {line && (
        <p aria-live="polite" className={`mt-3 max-w-xl text-[15px] leading-snug ${failed && !ex.running ? "text-bad" : "text-muted"}`}>
          {line}
        </p>
      )}
      <div className="mt-5">{children}</div>
    </header>
  );
}
