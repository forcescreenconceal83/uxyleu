"use client";

import { useState } from "react";
import { sourceLabel } from "@/lib/ai/evaluate";
import { TREATMENTS, type Treatment } from "@/lib/ai/prompts/classify";
import { CATEGORY_LABELS } from "@/lib/ai/prompts/current";
import { FLAG_TEXT } from "@/lib/ai/verify";
import { CLASSIFY_STATUS_LABEL } from "@/lib/classify/decisions";
import type { ClassValue } from "@/lib/classify/rules";
import { CLASSIFY_FLAG_TEXT, treatmentEffects } from "@/lib/classify/verify";
import { asPrinted, formatM, formatSigned } from "@/lib/format";
import type { JournalEntry } from "@/lib/journal";
import { REVIEW_REASON_TEXT, REVIEW_STATUS_LABEL, type ReviewStatus } from "@/lib/review";
import { STATUS_LABEL } from "@/components/StatusDot";
import { ACTION_WORD } from "../actionWords";
import { EffectArrow, ExplainPanel } from "../extract/ExplainPanel";
import type { Extraction } from "../extract/useExtraction";
import type { Review, ReviewRow } from "./useReview";

export const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** "Operating · Recurring — no adjustment". */
export const classSummary = (v: { operating: string; recurring: string; treatment: string }) => `${capital(v.operating)} · ${capital(v.recurring)} — ${v.treatment}`;

const DOT: Record<ReviewStatus, string> = {
  classifying: "border border-dashed border-current",
  to_decide: "bg-human",
  ai: "bg-ai",
  accepted: "bg-ok",
  rejected: "bg-bad",
};

/** The item's review status: blue while it is the AI's proposal, yellow while it waits for the analyst. */
export function ReviewDot({ status }: { status: ReviewStatus }) {
  return (
    <span data-status={status} className={`inline-flex items-center gap-1.5 text-[13px] ${status === "ai" ? "text-ai" : "text-muted"}`}>
      <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${DOT[status]}`} />
      {REVIEW_STATUS_LABEL[status]}
    </span>
  );
}

type Author = "ai" | "analyst";
const BAR: Record<Author, string> = { ai: "border-ai", analyst: "border-human" };

/** A block of the item page under its author's bar: blue for the AI's work, yellow for the analyst's decision. */
function Block({ title, by, children }: { title: string; by: Author; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="min-w-0">
      <h4 className={`border-l-[3px] pl-3 font-serif text-[21px] leading-tight font-semibold text-ink ${BAR[by]}`}>{title}</h4>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Sub({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mt-5">
      <h5 className="text-[14px] font-semibold text-ink">{title}</h5>
      <div className="mt-1">{children}</div>
    </div>
  );
}

const pill = "rounded-full px-4 py-1.5 text-[14px] transition-colors disabled:opacity-50";
const small = "rounded-full border border-line px-3 py-1 text-[13px] text-ink transition-colors hover:border-ink/40 disabled:opacity-50";
const RULE_NAME = { "lease-asc840": "Lease rule (pre-ASC 842)", "lease-asc842": "Lease rule (ASC 842)", "tax-item": "Tax rule", "below-operating-income": "Below-operating-income rule" } as const;
const CLASSIFY_WORD: Partial<Record<JournalEntry["decision"], string>> = { accept: "Classification confirmed", modify: "Classification changed", regenerate: "Classification regenerated", reopen: "Classification reopened", undo: "Undone", reset: "Classifications reset", set_threshold: "Threshold set" };

type Mode = null | "amount" | "classification" | "accept-note" | "reject" | "reopen";

// One item, reviewed once: what the AI found (extraction) and how it
// proposes to treat it (classification), then one decision. Stacked by
// default; side by side when the notebook column is wide (≥ 1440 px).
export function ReviewPanel({
  row,
  rv,
  ex,
  signContext,
  isNew,
  wide,
  onJump,
  onJumpTo,
}: {
  row: ReviewRow;
  rv: Review;
  ex: Extraction;
  /** Caption above the source row ("gains (losses)" tables decide the sign). */
  signContext: string;
  isNew: boolean;
  wide: boolean;
  onJump: () => void;
  onJumpTo: (blockIndex: number, sectionId: string | null) => void;
}) {
  const { item, c, state } = row;
  const [mode, setMode] = useState<Mode>(null);
  const [reason, setReason] = useState("");
  const [amount, setAmount] = useState(item.amountM?.toString() ?? "");
  const [value, setValue] = useState<ClassValue | null>(state.classify.value);
  const [error, setError] = useState<{ where: "extraction" | "classification" | "decision"; text: string } | null>(null);
  const [explainError, setExplainError] = useState<string | null>(null);
  const signed = formatSigned(item, signContext);
  const rejected = state.status === "rejected";
  const extractOpen = !state.extract.decided;
  const classOpen = !!c && !state.classify.decided && !rejected;
  const busyEx = rv.busy?.id === item.id && rv.busy.part === "extraction";
  const busyCl = rv.busy?.id === item.id && rv.busy.part === "classification";
  const v = state.classify.value;
  const effects = !v || !c ? null : state.classify.changed ? treatmentEffects(v.treatment, item, signContext) : { nopat: c.effectOnNopat, investedCapital: c.effectOnInvestedCapital };

  const done = (where: "extraction" | "classification" | "decision") => (err: string | null) => {
    setError(err ? { where, text: err } : null);
    if (!err) {
      setMode(null);
      setReason("");
    }
  };
  const errorAt = (where: "extraction" | "classification" | "decision") => (error?.where === where ? <p className="mt-2 text-[14px] text-bad">{error.text}</p> : null);
  const reasonBox = (label: string) => (
    <label className="block text-[14px] text-muted">
      {label}
      <textarea autoFocus={mode !== "amount"} value={reason} onChange={(e) => setReason(e.target.value)} rows={2} className="mt-1 block w-full rounded-sm border border-line bg-transparent px-2 py-1 text-[14px] text-ink" />
    </label>
  );
  const cancel = (
    <button type="button" onClick={() => (setMode(null), setError(null))} className="text-[14px] text-muted">
      Cancel
    </button>
  );
  const needsNote = item.blockIndex === null || (!!c && !c.quoteVerified && !state.classify.decided);

  // What code checked about the extraction, as plain sentences.
  const facts: React.ReactNode[] = [
    item.blockIndex === null ? <span className="flag">The quote was not found in the filing: accepting needs a note.</span> : "The quote was found in the filing.",
    item.conversion && item.unit !== "millions" ? `Unit converted: ${item.conversion}.` : null,
    `${asPrinted(item).replace("as printed", "As printed")}.`,
    item.alsoFound.length ? `Also on ${item.alsoFound.map((a) => sourceLabel(a.sectionId, a.page)).join(", ")}.` : null,
    item.sourceNote ? `${item.sourceNote}${item.modelSource ? ` (the AI cited ${sourceLabel(item.modelSource.sectionId, item.modelSource.page)})` : ""}.` : null,
    item.modelLabel !== undefined ? `Named from the filing: the AI's label was “${item.modelLabel || "empty"}”.` : null,
    ...item.flags.filter((f) => f !== "quote_not_found" && f !== "label_missing").map((f) => `${FLAG_TEXT[f]}.`),
  ].filter(Boolean);

  // Both parts' journal rows, in order.
  const history = [...state.extract.history.map((h) => ({ ...h, part: "extraction" as const })), ...state.classify.history.map((h) => ({ ...h, part: "classification" as const }))].sort((a, b) =>
    a.entry.at.localeCompare(b.entry.at),
  );

  const found = (
    <Block title="What was found" by="ai">
      <p className="text-[14px] text-muted">
        {CATEGORY_LABELS[item.category]} · <span className="num text-ink">{signed.amount}</span> {signed.natureLabel} · {STATUS_LABEL[state.extract.status]}
      </p>
      <figure className="mt-3 border-l-2 border-human/70 pl-3">
        <blockquote className="font-serif text-[16px] leading-snug text-ink/90">“{item.quote}”</blockquote>
        <figcaption className="mt-1">
          {item.blockIndex !== null ? (
            <button type="button" onClick={onJump} className="num text-[12px] text-ink underline decoration-human decoration-2 underline-offset-4 hover:bg-human/30">
              {sourceLabel(item.sectionId, item.page)} ↗
            </button>
          ) : (
            <span className="text-[13px] text-muted">Not located in the filing</span>
          )}
        </figcaption>
      </figure>
      <ul aria-label="Verification" className="mt-3 space-y-1 text-[14px] leading-snug text-ink/75">
        {facts.map((f, k) => (
          <li key={k}>{f}</li>
        ))}
      </ul>

      {item.rationale && (
        <Sub title="Why it was flagged">
          <p className="text-[15px] leading-snug text-ink/85">{item.rationale}</p>
        </Sub>
      )}

      {item.blockIndex !== null && (
        <ExplainPanel
          explanation={ex.explanations[item.id]}
          busy={ex.explaining === item.id}
          error={explainError}
          onExplain={async (regenerate) => setExplainError(await ex.explain(item.id, regenerate))}
          onJumpTo={onJumpTo}
        />
      )}

      {extractOpen && !rejected && mode !== "amount" && (
        <div className="mt-5 flex flex-wrap gap-2">
          <button type="button" onClick={() => (setAmount(item.amountM?.toString() ?? ""), setMode("amount"))} className={small}>
            Edit amount
          </button>
          <button type="button" disabled={busyEx} onClick={async () => done("extraction")(await rv.regenerateExtraction(item.id))} className={small}>
            {busyEx ? "Regenerating…" : "Regenerate extraction"}
          </button>
        </div>
      )}
      {mode === "amount" && (
        <form
          className="mt-4 space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            done("extraction")(rv.editAmount(item.id, Number(amount), reason));
          }}
        >
          <label className="flex items-center gap-2 text-[14px] text-muted">
            New amount
            <input autoFocus inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className="num w-28 rounded-sm border border-line bg-transparent px-2 py-1 text-right text-ink" />
            M$
          </label>
          {reasonBox("Reason (required)")}
          <div className="flex gap-3">
            <button type="submit" className={`${pill} bg-canvas font-medium text-ink`}>
              Save amount
            </button>
            {cancel}
          </div>
        </form>
      )}
      {errorAt("extraction")}
    </Block>
  );

  const treat = (
    <Block title="How to treat it" by="ai">
      {!c ? (
        item.blockIndex === null ? (
          <p className="text-[15px] text-muted">No classification: the item’s quote is not in the filing, so there is no text to classify it from.</p>
        ) : (
          <div className="text-[15px] text-muted">
            {row.error ? <p className="text-bad">{row.error}</p> : <p>{busyCl || rv.running ? "AI is classifying…" : "Not classified yet."}</p>}
            {!rv.running && (
              <button type="button" onClick={() => void rv.classifyAll()} className={`${small} mt-3`}>
                Classify
              </button>
            )}
          </div>
        )
      ) : (
        <>
          {v && effects && (
            <>
              <p className="text-[17px] text-ink">
                {capital(v.operating)} · {capital(v.recurring)}
              </p>
              <p className="mt-0.5 text-[15px] text-ink">{capital(v.treatment)}</p>
              <p className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-[14px] text-ink/80">
                <EffectArrow label="NOPAT" effect={effects.nopat} />
                <EffectArrow label="Invested capital" effect={effects.investedCapital} />
              </p>
              <p className="mt-1 text-[12px] text-muted">
                {CLASSIFY_STATUS_LABEL[state.classify.status]} · effects computed by code from the treatment
                {row.stale && " · the amount was edited after classification"}
              </p>
              {state.classify.changed && <p className="mt-2 text-[13px] text-muted">Analyst’s classification. The AI proposed {classSummary(c)}.</p>}
            </>
          )}
          <Sub title="Why">
            <p className="text-[15px] leading-snug text-ink/85">{c.rationale || "The AI gave no rationale."}</p>
            {c.rule && (
              <p className="mt-2 text-[14px] leading-snug text-ink/80">
                <span className="font-medium">{RULE_NAME[c.rule.id]}</span>: {c.rule.reason.replace(/^(?:Tax|Lease|Below-operating-income) rule:\s*/, "")}
                {c.rule.overrode ? ` The AI's own answer was ${classSummary(c.ai)}; the code's rule is shown instead.` : " The AI's answer agrees with it."}
              </p>
            )}
            {c.recurrence && (
              <p className="mt-2 text-[14px] leading-snug text-ink/80">
                <span className="font-medium">Recurrence rule</span>: the quote reports this item for several years (“{c.recurrence.text}”): check whether it recurs. The AI proposed non-recurring at {Math.round(c.confidence * 100)}%; code caps its confidence below the {Math.round(rv.threshold * 100)}% threshold, so it is reviewed. Nothing else is changed.
              </p>
            )}
            <figure className="mt-3 border-l-2 border-muted/45 pl-3">
              <blockquote className="font-serif text-[15px] leading-snug text-ink/85">“{c.supportingQuote}”</blockquote>
              <figcaption className="mt-1">
                {c.quoteVerified && c.blockIndex !== null ? (
                  <button type="button" onClick={() => onJumpTo(c.blockIndex!, c.sectionId)} className="num text-[12px] text-ink underline decoration-human decoration-2 underline-offset-4 hover:bg-human/30">
                    {sourceLabel(c.sectionId, c.page)} ↗
                  </button>
                ) : (
                  <span className="flag text-[13px]">Not found in the filing text sent: accepting needs a note.</span>
                )}
              </figcaption>
            </figure>
            {c.flags.filter((f) => f !== "supporting_quote_not_found" && f !== "rule_override").length > 0 && (
              <ul className="mt-2 space-y-0.5 text-[13px] text-ink/70">
                {c.flags
                  .filter((f) => f !== "supporting_quote_not_found" && f !== "rule_override")
                  .map((f) => (
                    <li key={f}>{CLASSIFY_FLAG_TEXT[f]}.</li>
                  ))}
              </ul>
            )}
          </Sub>

          {classOpen && mode !== "classification" && (
            <div className="mt-5 flex flex-wrap gap-2">
              <button type="button" onClick={() => (setValue(state.classify.value), setMode("classification"))} className={small}>
                Change classification
              </button>
              <button type="button" disabled={busyCl} onClick={async () => done("classification")(await rv.regenerateClassification(item.id))} className={small}>
                {busyCl ? "Regenerating…" : "Regenerate classification"}
              </button>
            </div>
          )}
          {mode === "classification" && value && (
            <form
              className="mt-4 space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                done("classification")(rv.changeClassification(item.id, value, reason));
              }}
            >
              <div className="grid gap-2 text-[14px] text-muted">
                <label className="flex items-center justify-between gap-2">
                  Operating
                  <select value={value.operating} onChange={(e) => setValue({ ...value, operating: e.target.value as ClassValue["operating"] })} className="rounded-sm border border-line bg-canvas px-2 py-1 text-ink">
                    <option value="operating">Operating</option>
                    <option value="non-operating">Non-operating</option>
                  </select>
                </label>
                <label className="flex items-center justify-between gap-2">
                  Recurring
                  <select value={value.recurring} onChange={(e) => setValue({ ...value, recurring: e.target.value as ClassValue["recurring"] })} className="rounded-sm border border-line bg-canvas px-2 py-1 text-ink">
                    <option value="recurring">Recurring</option>
                    <option value="non-recurring">Non-recurring</option>
                  </select>
                </label>
                <label className="grid gap-1">
                  Treatment
                  <select value={value.treatment} onChange={(e) => setValue({ ...value, treatment: e.target.value as Treatment })} className="rounded-sm border border-line bg-canvas px-2 py-1 text-ink">
                    {TREATMENTS.map((t) => (
                      <option key={t} value={t}>
                        {capital(t)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {reasonBox("Reason (required)")}
              <div className="flex gap-3">
                <button type="submit" className={`${pill} bg-canvas font-medium text-ink`}>
                  Save classification
                </button>
                {cancel}
              </div>
            </form>
          )}
        </>
      )}
      {errorAt("classification")}
    </Block>
  );

  const deciding = mode === "accept-note" || mode === "reject" || mode === "reopen";
  const acceptLabel = extractOpen && (classOpen || !c) ? "Accept both" : extractOpen ? "Accept extraction" : "Confirm classification";

  return (
    <article className="px-6 pb-10">
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted">
        <ReviewDot status={state.status} />
        {isNew && <span className="flag">New since last run</span>}
      </p>
      <h3 className="mt-2 font-serif text-[24px] leading-tight text-ink">{item.label}</h3>
      <p className="mt-2 flex flex-wrap items-baseline gap-x-3">
        <span className="num text-[30px] leading-none text-ink">{signed.amount}</span>
        <span className="text-[15px] text-ink/70">{signed.natureLabel}</span>
      </p>
      {item.summary && <p className="mt-4 max-w-2xl text-base leading-snug text-ink">{item.summary}</p>}

      {state.status === "to_decide" && (
        <p className="mt-4 max-w-2xl text-[14px] leading-snug text-ink">
          <span className="flag font-medium">Sent to review because</span>: {state.reasons.map((r) => REVIEW_REASON_TEXT[r]).join("; ")}.
        </p>
      )}
      {state.disagreement && !rejected && (
        <div role="note" className="mt-4 max-w-2xl rounded-md border border-human bg-human/10 px-4 py-3 text-[14px] leading-snug">
          <p className="font-medium text-ink">Extraction and classification disagree</p>
          <p className="mt-1 text-ink/85">
            Extraction proposes: <span className="text-ink">{capital(state.disagreement.extraction)}</span>
          </p>
          <p className="text-ink/85">
            Classification says: <span className="text-ink">{c ? classSummary(c) : "—"}</span>
          </p>
        </div>
      )}

      <div className={wide ? "mt-8 grid grid-cols-2 items-start gap-10" : "mt-8 space-y-10"}>
        {found}
        {treat}
      </div>

      <div className="mt-10">
        <Block title="Decision" by="analyst">
          {!state.decided && !deciding && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!c && item.blockIndex !== null}
                onClick={() => (needsNote ? setMode("accept-note") : done("decision")(rv.acceptBoth(item.id)))}
                className={`${pill} bg-human font-medium text-ink`}
              >
                {acceptLabel}
              </button>
              {extractOpen && (
                <button type="button" onClick={() => setMode("reject")} className={`${pill} border border-ink/30 text-ink`}>
                  Reject item
                </button>
              )}
              {(state.extract.decided || state.classify.decided) && (
                <button type="button" onClick={() => setMode("reopen")} className={`${pill} border border-line text-ink`}>
                  Change decision
                </button>
              )}
            </div>
          )}
          {state.decided && !deciding && (
            <button type="button" onClick={() => setMode("reopen")} className={`${pill} border border-line text-ink`}>
              Change decision
            </button>
          )}
          {deciding && (
            <form
              className="space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                const d = done("decision");
                if (mode === "reject") d(rv.reject(item.id, reason));
                else if (mode === "reopen") d(rv.reopen(item.id, reason));
                else d(rv.acceptBoth(item.id, reason));
              }}
            >
              {reasonBox(
                mode === "reject"
                  ? "Reason (optional)"
                  : mode === "reopen"
                    ? "Why change this decision? (required; the earlier decisions stay in the journal)"
                    : "Note (required: a quote was not found in the filing)",
              )}
              <div className="flex gap-3">
                <button type="submit" className={`${pill} bg-canvas font-medium text-ink`}>
                  {mode === "reject" ? "Reject item" : mode === "reopen" ? "Reopen to decide again" : `${acceptLabel} with note`}
                </button>
                {cancel}
              </div>
            </form>
          )}
          {errorAt("decision")}

          <div className="mt-5">
            {history.length === 0 ? (
              <p className="text-[14px] text-muted">No decision yet.</p>
            ) : (
              <ol aria-label="Decision history" className="relative space-y-3 border-l border-line pl-4">
                {history.map(({ entry: e, from, to, undone, part }) => {
                  const quiet = e.decision === "explain" || e.decision === "explain_regenerate" || e.decision === "regenerate";
                  const word = part === "classification" ? (CLASSIFY_WORD[e.decision] ?? ACTION_WORD[e.decision]) : e.decision === "accept" ? "Extraction accepted" : ACTION_WORD[e.decision];
                  const label = (s: string) => (part === "classification" ? CLASSIFY_STATUS_LABEL[s as keyof typeof CLASSIFY_STATUS_LABEL] : STATUS_LABEL[s as keyof typeof STATUS_LABEL]);
                  return (
                    <li key={e.id} className={`relative ${quiet ? "text-muted" : "text-ink/90"} ${undone ? "opacity-50" : ""}`}>
                      <span aria-hidden="true" className={`absolute top-1.5 -left-[21px] size-2 rounded-full ${quiet ? "bg-ink/20" : "bg-human"}`} />
                      <p className="text-[14px]">
                        <span className={undone ? "line-through" : ""}>{word}</span>
                        {e.bulk && <span className="text-muted"> · bulk</span>}
                        {e.decision === "modify" && e.newAmountM !== null && <span className="num text-[13px]"> to {formatM(e.newAmountM)}</span>}
                        {e.classification?.decided && <span className="text-muted"> to {classSummary(e.classification.decided)}</span>}
                        {from !== to && (
                          <span className="text-muted">
                            {" "}
                            · {label(from)} → {label(to)}
                          </span>
                        )}
                        {undone && <span className="text-muted"> · undone</span>}
                      </p>
                      {e.reason && !quiet && <p className="text-[13px] text-muted">“{e.reason}”</p>}
                      <p className="num text-[11px] text-muted">{new Date(e.at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit" })}</p>
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
        </Block>
      </div>

      <p className="mt-8 border-t border-line pt-3 text-[12px] leading-relaxed text-muted">
        Extraction proposed by AI · <span className="num">{item.provider}/{item.model.replace(/^openai\//, "")}</span> · {item.promptVersion} · confidence {Math.round(item.confidence * 100)}%
        {c && (
          <>
            <br />
            Classification proposed by AI · <span className="num">{c.provider}/{c.model.replace(/^openai\//, "")}</span> · {c.promptVersion} · confidence {Math.round(c.confidence * 100)}%{c.recurrence ? ` (capped below the threshold by the recurrence rule)` : ""} ·{" "}
            {c.contextTokens.toLocaleString("en-US")} tokens of filing text
          </>
        )}
      </p>
    </article>
  );
}
