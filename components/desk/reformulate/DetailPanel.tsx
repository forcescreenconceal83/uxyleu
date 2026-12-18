// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
"use client";

import { useState } from "react";
import { pageRef } from "@/lib/filing/exhibits";
import type { Period } from "@/lib/finance/facts";
import type { Issue, MappedLine, MappingChoice, Statements } from "@/lib/finance/mapping";
import { FIGURE_LABEL, type FigureKey, type ReferenceCheck } from "@/lib/finance/referenceCheck";
import type { PeriodResult, Reformulation } from "@/lib/finance/reformulation";
import type { IsLineKey, SectionKey } from "@/lib/finance/tags";
import type { JournalEntry } from "@/lib/journal";
import { rowConversion } from "@/lib/filing/statementRows";
import { choiceKey } from "@/lib/finance/mapping";
import { EXCLUDED_TREATMENT } from "@/lib/finance/adjustments";
import { proposalPill, proposalState, type LineProposal } from "@/lib/reformulate/lineProposals";
import { formatAssumption, type ReformulateHistoryRow } from "@/lib/reformulate/decisions";
import { ACTION_WORD } from "../actionWords";
import type { Reformulate } from "./useReformulation";
import { fmt, pct, rateBasis, signed, TaxRates, type Selection } from "./shared";

/** Where a source link points: a block of the 10-K (an item's quote) or a statement section (an XBRL line). */
export interface SourceTarget {
  title: string;
  sectionId: string | null;
  blockIndex: number | null;
  quote?: string;
  page?: string | null;
}

const H = ({ children }: { children: React.ReactNode }) => <h3 className="mt-5 mb-1.5 text-[12px] font-medium tracking-wide text-muted uppercase">{children}</h3>;
const KV = ({ k, v }: { k: string; v: React.ReactNode }) => (
  <div className="flex justify-between gap-3 py-0.5 text-[13px]">
    <span className="text-muted">{k}</span>
    <span className="num text-right text-ink">{v}</span>
  </div>
);

function Reason({ value, onChange }: { value: string; onChange: (s: string) => void }) {
  return <textarea value={value} onChange={(e) => onChange(e.target.value)} rows={2} placeholder="Reason (required, kept in the journal)" className="mt-2 w-full rounded-md border border-line bg-canvas px-2.5 py-1.5 text-[13px] focus:outline-2 focus:outline-ai" />;
}

const Save = ({ onClick, disabled, children = "Save" }: { onClick: () => void; disabled?: boolean; children?: React.ReactNode }) => (
  <button type="button" onClick={onClick} disabled={disabled} className="mt-2 rounded-full bg-human px-3.5 py-1 text-[13px] font-medium text-ink disabled:opacity-40">
    {children}
  </button>
);

/** One period's line by selection. */
export function findLine(st: Statements, section: SectionKey | "is" | "equity", key: string): MappedLine | null {
  if (section === "equity") return st.equity;
  if (section === "is") return ([st.revenue, st.operatingIncome, st.pretax, st.tax, st.netIncome, ...st.nonop, ...st.afterTax] as MappedLine[]).find((l) => l.key === key) ?? null;
  const s = st.sections.find((x) => x.key === section);
  return s?.lines.find((l) => l.key === key) ?? (s?.residual?.key === key ? s.residual : null);
}

/** The journal rows of one target, with the code proposal first (time, decision, reason; undone entries struck). */
export function History({ rows, proposal, format = formatAssumption }: { rows: ReformulateHistoryRow[]; proposal: string; format?: (key: string, v: unknown) => string }) {
  return (
    <>
      <H>History</H>
      <ol className="space-y-1 text-[12px]">
        <li>
          <span className="text-muted">Proposed · </span>
          {proposal}
        </li>
        {rows.map(({ entry: e, undone }) => (
          <li key={e.id} className={undone ? "text-muted line-through" : ""}>
            <span className="num text-muted">{e.at.slice(0, 16).replace("T", " ")} · </span>
            {e.decision === "map_line" && e.confirms ? "Confirmed" : ACTION_WORD[e.decision]}
            {e.decision === "map_line" && !e.confirms && e.mapping && "side" in e.mapping ? ` → ${e.mapping.side === "operating" ? "operating" : "financing"}` : ""}
            {e.decision === "map_line" && e.mapping?.kind === "location" ? ` → ${e.mapping.where} operating income` : ""}
            {e.decision === "set_assumption" && e.assumption ? ` → ${format(e.assumption.key, e.assumption.to)}` : ""}
            {e.reason && <span className="text-muted"> — “{e.reason}”</span>}
          </li>
        ))}
      </ol>
    </>
  );
}

const sideWord = (side: "operating" | "financial") => (side === "operating" ? "Operating (in NOA)" : "Financing (in net debt)");

/**
 * A line code proposed a side for: the proposal (rule or AI, with its quote),
 * then Confirm or Change (reason required, journaled), its history, and
 * "Revert to AI proposal" at any time once the analyst decided.
 */
function LineDecision({ choiceKeyStr, label, proposal, rf, onOpen }: { choiceKeyStr: string; label: string; proposal: LineProposal | null; rf: Reformulate; onOpen: (t: SourceTarget) => void }) {
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const mine = rf.state.choices.find((c) => choiceKey(c) === choiceKeyStr);
  const state = proposal ? proposalState(proposal, rf.state.choices) : mine ? "changed" : "proposed";
  const inForce = rf.allChoices.find((c) => choiceKey(c) === choiceKeyStr);
  const side = inForce && "side" in inForce ? inForce.side : null;
  const other = side === "operating" ? "financial" : "operating";
  const target = `mapping:${choiceKeyStr}`;
  return (
    <>
      <H>Classification</H>
      {proposal ? (
        <div className={`rounded-md px-3 py-2 text-[13px] ${state === "proposed" ? "bg-ai/10" : "bg-human/35"}`}>
          <p>
            <span className={`mr-2 rounded-full px-2 py-0.5 text-[12px] ${state === "proposed" ? "bg-ai text-white" : "bg-human text-ink"}`}>{state === "proposed" ? proposalPill(proposal) : state === "confirmed" ? "Confirmed by the analyst" : "Changed by the analyst"}</span>
            {sideWord(side ?? proposal.side)}
          </p>
          <p className="mt-1">{proposal.by === "ai" ? proposal.reason : `Code rule: ${proposal.reason}.`}</p>
          {proposal.by === "ai" && proposal.quote && (
            <blockquote className="mt-1 border-l-2 border-human pl-2 font-serif text-[14px]">
              “{proposal.quote}”
              {proposal.quoteVerified && proposal.blockIndex !== null && proposal.blockIndex !== undefined ? (
                <button type="button" onClick={() => onOpen({ title: label, sectionId: null, blockIndex: proposal.blockIndex!, quote: proposal.quote, page: proposal.page })} className="ml-2 font-sans text-[12px] underline underline-offset-4">
                  {pageRef(proposal.page ?? null)} ↗
                </button>
              ) : (
                <span className="ml-2 font-sans text-[12px] text-bad">unverified: quote not found in the filing text sent — confirm with a note</span>
              )}
            </blockquote>
          )}
          {proposal.by === "ai" && <p className="mt-1 text-[12px] text-muted">AI-generated ({proposal.model ?? "model"}); code checked the quote; you confirm.</p>}
        </div>
      ) : (
        <p className="text-[13px] text-muted">{rf.aiBusy === choiceKeyStr ? "AI is proposing a side…" : rf.aiError ?? "No proposal: choose the side below."}</p>
      )}
      <Reason value={reason} onChange={setReason} />
      {err && <p className="mt-1 text-[13px] text-bad">{err}</p>}
      <div className="flex flex-wrap gap-2">
        {proposal && state === "proposed" && <Save onClick={() => setErr(rf.confirmProposal(proposal, label, reason))}>Confirm {proposal.side === "operating" ? "operating" : "financing"}</Save>}
        {side ? (
          <Save onClick={() => setErr(rf.map({ ...(inForce as Extract<MappingChoice, { side: string }>), side: other } as MappingChoice, label, reason))}>Change to {other === "operating" ? "operating" : "financing"}</Save>
        ) : (
          (["operating", "financial"] as const).map((sd) => {
            const [kind, period, section, line] = choiceKeyStr.split(":") as [string, Period, SectionKey, string];
            const choice: MappingChoice = kind === "residual" ? { kind: "residual", period, section, side: sd } : { kind: "side", period, section, line, side: sd };
            return (
              <Save key={sd} onClick={() => setErr(rf.map(choice, label, reason))}>
                {sideWord(sd)}
              </Save>
            );
          })
        )}
        {mine && proposal && (
          <button type="button" onClick={() => setErr(rf.revert(target, label, reason))} className="mt-2 rounded-full border border-line px-3.5 py-1 text-[13px] text-muted hover:text-ink">
            Revert to {proposal.by === "ai" ? "AI proposal" : "rule proposal"}
          </button>
        )}
      </div>
      <History rows={rf.history(target)} proposal={proposal ? `${proposalPill(proposal)}${proposal.by === "ai" ? ` → ${proposal.side === "operating" ? "operating" : "financing"}` : ""}` : "none (no rule applied; the AI was not available)"} />
    </>
  );
}

function LineDetail({ line, period, section, statementId, rf, onOpen }: { line: MappedLine; period: Period; section: SectionKey | "is" | "equity"; statementId: string; rf: Reformulate; onOpen: (t: SourceTarget) => void }) {
  const s = line.source;
  const pr = line.printed;
  const residual = section !== "is" && section !== "equity" && line.key === `${section}Residual`;
  const key = section === "is" || section === "equity" ? null : residual ? `residual:${period}:${section}` : `side:${period}:${section}:${line.key}`;
  const proposal = key ? (rf.proposals.find((x) => x.key === key) ?? null) : null;
  const decidable = !!key && (proposal || rf.state.choices.some((c) => choiceKey(c) === key) || line.status === "needs_mapping");
  return (
    <div>
      <p className="font-serif text-[20px] leading-snug">{line.label}</p>
      <p className="num mt-1 text-[22px]">{fmt(line.valueM)} M$</p>
      <p className="mt-1 text-[13px] text-muted">
        {line.side ? `${line.side === "operating" ? "Operating" : "Financing"} side` : "Not classified yet"} · {line.status === "carved" ? "carved out" : line.status === "derived" ? "derived by code" : line.status === "needs_mapping" ? "needs mapping" : "mapped from XBRL"} · {period === "current" ? "this year" : "prior year"}
      </p>
      {line.note && <p className="mt-2 rounded-sm bg-human/20 px-2 py-1 text-[13px]">{line.note}</p>}
      {line.face && (
        <>
          <H>In the filing&apos;s own statement</H>
          <KV k="Read from" v={<span className="font-sans">{line.face.source}</span>} />
          <KV k="Element" v={<span className="break-all">{line.face.tag}</span>} />
          <KV k="Adds into" v={<span className="font-sans">{line.face.parentLabel ?? "no calculation parent given"}</span>} />
        </>
      )}
      {pr && (
        <>
          <H>As printed in the 10-K</H>
          <KV k="Label" v={<span className="font-sans">{pr.label}</span>} />
          <KV k="Page" v={pageRef(pr.page)} />
          {pr.raw && <KV k="Conversion" v={rowConversion(pr.raw, pr.scale)} />}
          <KV k="Company XBRL element" v={<span className="break-all">{pr.extensionTag ?? "not found in the filing's XBRL instance"}</span>} />
          <button type="button" onClick={() => onOpen({ title: pr.label, sectionId: pr.sectionId, blockIndex: pr.blockIndex, page: pr.page })} className="mt-2 text-[13px] underline decoration-human decoration-2 underline-offset-4">
            Open {pageRef(pr.page)} in the 10-K
          </button>
        </>
      )}
      <H>{pr && !s ? "XBRL" : "Source"}</H>
      {s ? (
        <>
          <KV k="XBRL tag" v={<span className="break-all">us-gaap:{s.tag}</span>} />
          <KV k="Period" v={s.start ? `${s.start} → ${s.end}` : `at ${s.end}`} />
          <KV k="Unit" v={s.unit} />
          <KV k="Accession" v={s.accession} />
          <KV k="Conversion" v={s.conversion} />
          {s.fromPriorFiling && <p className="mt-1 text-[12px] text-muted">The run&apos;s 10-K does not repeat this fact: taken from the prior year&apos;s own 10-K.</p>}
          <button type="button" onClick={() => onOpen({ title: line.label, sectionId: statementId, blockIndex: null })} className="mt-2 text-[13px] underline decoration-human decoration-2 underline-offset-4">
            Open the statement in the 10-K
          </button>
        </>
      ) : (
        <p className="text-[13px] text-muted">{line.face ? `No standard us-gaap tag: EDGAR's company facts do not carry this line; its value is the company's own element ${line.face.tag}, read from the filing (${line.face.source}).` : pr ? "No standard us-gaap tag: EDGAR's company facts do not carry this line; its value is read from the printed statement." : `No single tag: ${line.status === "derived" ? "computed from the lines around it" : "choose one below"}.`}</p>
      )}
      {line.candidates && line.candidates.length > 0 && (
        <>
          <H>Other tags present</H>
          {line.candidates.map((c) => (
            <KV key={c.tag} k={c.tag} v={fmt(c.valueM)} />
          ))}
        </>
      )}
      {decidable && key && <LineDecision choiceKeyStr={key} label={line.label} proposal={proposal} rf={rf} onOpen={onOpen} />}
    </div>
  );
}

/** The analyst's options for a mapping question. */
function issueOptions(issue: Issue, r: Reformulation): { label: string; choice: MappingChoice }[] {
  const [kind, period, a, b] = issue.key.split(":") as [string, Period, string, string];
  const st = period === "current" ? r.current.statements : r.prior?.statements;
  if (!st) return [];
  if (kind === "tag") {
    const l = findLine(st, "is", a);
    return (l?.candidates ?? []).map((c) => ({ label: `${c.tag} · ${fmt(c.valueM)} M$`, choice: { kind: "tag", period, line: a as IsLineKey, tag: c.tag } }));
  }
  if (kind === "fit") {
    const fit = a === "nonop" ? st.nonopFit : st.sections.find((s) => s.key === a)?.fit;
    return (fit?.fits ?? []).map((f) => ({ label: f.map((o) => `${o.tag} ${fmt(o.valueM)}`).join(" + "), choice: { kind: "fit", period, section: a as SectionKey | "nonop", tags: f.map((o) => o.tag) } }));
  }
  if (kind === "residual") {
    return (["operating", "financial"] as const).map((side) => ({ label: side === "operating" ? "Operating (in NOA)" : "Financial (in net debt)", choice: { kind: "residual", period, section: a as SectionKey, side } }));
  }
  if (kind === "side") {
    return (["operating", "financial"] as const).map((side) => ({ label: side === "operating" ? "Operating (in NOA): its income is inside operating income" : "Financial (out of NOA): its income is below operating income", choice: { kind: "side", period, section: a as SectionKey, line: b, side } }));
  }
  if (kind === "container") {
    const s = st.sections.find((x) => x.key === a);
    const nested = s?.lines.find((l) => l.key === b);
    const homes = (nested?.candidates ?? []).map((c) => s!.lines.find((l) => l.source?.tag === c.tag)).filter((l): l is MappedLine => !!l);
    return [
      ...homes.map((h) => ({ label: `Inside ${h.label} (carve it out)`, choice: { kind: "container", period, section: a as SectionKey, line: b, container: h.key } as MappingChoice })),
      { label: "Already inside a debt line (no carve-out)", choice: { kind: "container", period, section: a as SectionKey, line: b, container: null } },
    ];
  }
  return [];
}

function IssueDetail({ issue, r, rf, onOpen }: { issue: Issue; r: Reformulation; rf: Reformulate; onOpen: (t: SourceTarget) => void }) {
  const [kind, period, a, b] = issue.key.split(":") as [string, Period, string, string];
  if (kind === "side" || kind === "residual") {
    const st = period === "current" ? r.current.statements : r.prior?.statements;
    const line = st ? findLine(st, a as SectionKey, kind === "residual" ? `${a}Residual` : b) : null;
    if (line) return <LineDetail line={line} period={period} section={a as SectionKey} statementId="stmt-balance-sheet" rf={rf} onOpen={onOpen} />;
  }
  return <ChoiceDetail issue={issue} r={r} rf={rf} />;
}

function ChoiceDetail({ issue, r, rf }: { issue: Issue; r: Reformulation; rf: Reformulate }) {
  const options = issueOptions(issue, r);
  const [pick, setPick] = useState<number | null>(null);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string | null>(null);
  return (
    <div>
      <p className="text-[12px] font-medium text-muted uppercase">{issue.settled ? "Mapped by the analyst" : "Needs mapping"} · {issue.period === "current" ? "this year" : "prior year"}</p>
      <p className="mt-1 font-serif text-[19px] leading-snug">{issue.text}</p>
      <p className="mt-2 text-[13px] text-muted">Code does not guess: pick the reading that matches the face of the statement in the 10-K.</p>
      <fieldset className="mt-3 space-y-1.5">
        {options.map((o, i) => (
          <label key={i} className="flex items-start gap-2 text-[13px]">
            <input type="radio" name="map" checked={pick === i} onChange={() => setPick(i)} className="mt-0.5 accent-[var(--color-ai)]" />
            <span className="num break-all">{o.label}</span>
          </label>
        ))}
        {!options.length && <p className="text-[13px] text-muted">No candidate tag: add it to lib/finance/tags.ts or check the filing.</p>}
      </fieldset>
      <Reason value={reason} onChange={setReason} />
      {err && <p className="mt-1 text-[13px] text-bad">{err}</p>}
      <Save disabled={pick === null} onClick={() => setErr(rf.map(options[pick!].choice, issue.text, reason))} />
    </div>
  );
}

/**
 * Where the company reports an item added back or removed: the filing's evidence (blue), the analyst's
 * decision (yellow), or "to decide" (hatched) with both options and their effect. Journaled, reversible.
 */
function WhereReported({ id, label, r, rf, onOpen, effectM }: { id: string; label: string; r: Reformulation; rf: Reformulate; onOpen: (t: SourceTarget) => void; effectM: number | null }) {
  const a = r.items.applied.find((x) => x.itemId === id);
  const open = r.items.notApplied.find((x) => x.itemId === id && x.reason === "location unclear");
  const loc = a?.location;
  const [pick, setPick] = useState<"inside" | "below" | null>(null);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string | null>(null);
  if (!loc && !open) return null;
  const target = `mapping:location:current:${id}`;
  const byAnalyst = loc?.evidence.via === "analyst";
  const tone = open ? "bg-[repeating-linear-gradient(135deg,rgb(15_23_42/0.06)_0_4px,transparent_4px_8px)]" : byAnalyst ? "bg-human/30" : "bg-ai/10";
  const ev = loc?.evidence;
  return (
    <>
      <H>Where it is reported</H>
      <div className={`rounded-md px-3 py-2 text-[13px] leading-snug ${tone}`}>
        <p className="font-medium">{open ? "To decide: inside or below operating income?" : loc!.where === "inside" ? `Inside operating income${ev?.line ? ` · “${ev.line}”` : ""}` : `Below operating income${ev?.line ? ` · in “${ev.line}”` : ""}: already excluded`}</p>
        <p className="mt-0.5">{open ? open.locationText : ev!.text}</p>
        {ev?.tag && <p className="num mt-0.5 text-[12px] break-all text-muted">{ev.tag}</p>}
        {ev?.quote && (
          <button type="button" onClick={() => onOpen({ title: label, sectionId: null, blockIndex: ev.blockIndex ?? null, quote: ev.quote, page: ev.page ?? null })} className="mt-1 block text-left font-serif text-[14px] hover:underline">
            “{ev.quote}” <span className="num rounded-sm border border-line px-1 font-sans text-[11px]">{pageRef(ev.page ?? null)} ↗</span>
          </button>
        )}
        {!open && <span className="mt-1 inline-block rounded-full bg-canvas/70 px-2 py-0.5 text-[11px]">{byAnalyst ? "decided by the analyst" : ev?.via === "structure" ? "from the 10-K’s XBRL" : ev?.via === "wording" ? "from the 10-K" : "by its nature (no statement in the 10-K)"}</span>}
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {(["inside", "below"] as const).map((w) => (
          <button key={w} type="button" aria-pressed={pick === w} onClick={() => (setPick(w), setErr(null))} className={`rounded-full border px-2.5 py-0.5 text-[12px] ${pick === w ? "border-ink bg-human" : "border-ink/30 bg-canvas"}`}>
            {w === "inside" ? `Inside operating income${effectM !== null ? ` → ${signed(effectM)}` : ""}` : "Below → already excluded (0.0)"}
          </button>
        ))}
      </div>
      {pick && (
        <>
          <Reason value={reason} onChange={setReason} />
          {err && <p className="mt-1 text-[13px] text-bad">{err}</p>}
          <Save onClick={() => setErr(rf.setLocation(id, label, pick, reason))}>Apply</Save>
        </>
      )}
      {byAnalyst && (
        <button type="button" onClick={() => setErr(rf.revert(target, label, reason || "Back to the filing's evidence"))} className="mt-2 ml-2 text-[12px] underline underline-offset-4">
          Revert to the filing&apos;s evidence
        </button>
      )}
      <History rows={rf.history(target)} proposal={open ? "code: the filing does not say; to decide" : `code: ${ev && ev.via !== "analyst" ? ev.text : "from the filing"}`} />
    </>
  );
}

function ItemDetail({ id, r, rf, journal, onOpen }: { id: string; r: Reformulation; rf: Reformulate; journal: JournalEntry[]; onOpen: (t: SourceTarget) => void }) {
  const a = r.items.applied.find((x) => x.itemId === id);
  const open = r.items.notApplied.find((x) => x.itemId === id);
  const row = a?.row ?? rf.rows.find((x) => x.proposal.id === id);
  const history = journal.filter((e) => e.itemId === id && e.tool !== "4-reformulate" && e.tool !== "5-roic" && e.decision !== "explain");
  const item = row?.item;
  return (
    <div>
      <p className="font-serif text-[20px] leading-snug">{a?.label ?? open?.label}</p>
      {a ? (
        <>
          <p className="num mt-1 text-[22px]">{a.kind === "operating" ? signed(a.signedM) : a.kind === "tax" ? `${signed(a.signedM)} (tax)` : a.kind === "excluded" ? "0.0" : fmt(a.amountM)} M$</p>
          <KV k="Treatment" v={<span className="font-sans">{a.kind === "excluded" ? `${EXCLUDED_TREATMENT} (classified: ${a.treatment})` : a.treatment}</span>} />
          <KV k="Classification" v={<span className="font-sans">{row?.state.classify.value ? `${row.state.classify.value.operating} · ${row.state.classify.value.recurring}` : "—"}</span>} />
          <KV k="Decided by" v={<span className={`font-sans ${a.decidedBy.startsWith("analyst") ? "rounded-sm bg-human/40 px-1" : ""}`}>{a.decidedBy}</span>} />
          {a.amountEdited && <KV k="Amount" v="edited by the analyst (step 2)" />}
          {a.kind === "tax" && <p className="mt-2 text-[13px] text-muted">A tax item: taken out of income tax for the effective rate, not added to operating income (docs/decisions.md).</p>}
          {a.kind === "lease" && <p className="mt-2 text-[13px] text-muted">Drives the capitalised leases: the schedule comes from XBRL and is checked against this item&apos;s total.</p>}
          {a.effectIfAdjustedM !== undefined && (
            <p className="mt-2 rounded-sm bg-surface px-2 py-1 text-[13px]">
              Inventory item: effect if adjusted <span className="num">{signed(a.effectIfAdjustedM)} M$</span> · analyst&apos;s choice: <b className="font-medium">{a.treatment}</b>
            </p>
          )}
        </>
      ) : open?.reason === "location unclear" ? (
        <p className="mt-1 text-[13px] text-muted">Not applied yet: where it is reported is to decide. If inside operating income: <span className="num">{signed(open.effectIfAppliedM ?? 0)} M$</span> before tax.</p>
      ) : (
        <p className="mt-1 text-[13px] text-muted">Not applied: {open?.reason}. Settle it in the review (step 3) to include it.</p>
      )}
      <WhereReported id={id} label={a?.label ?? open?.label ?? ""} r={r} rf={rf} onOpen={onOpen} effectM={a?.kind === "excluded" ? (a.effectIfInsideM ?? null) : a?.kind === "operating" ? a.signedM : (open?.effectIfAppliedM ?? null)} />
      {item && (
        <>
          <H>Source</H>
          <blockquote className="border-l-2 border-human pl-3 font-serif text-[15px] leading-relaxed">“{item.quote}”</blockquote>
          <p className="mt-1 text-[12px] text-muted">
            {item.sectionTitle ?? item.sectionId ?? "—"} · {pageRef(item.page)} · as printed {item.amountAsPrinted} ({item.unit}){item.conversion ? ` · ${item.conversion}` : ""}
          </p>
          {item.blockIndex !== null && (
            <button type="button" onClick={() => onOpen({ title: item.label, sectionId: item.sectionId, blockIndex: item.blockIndex, quote: item.quote, page: item.page })} className="mt-2 text-[13px] underline decoration-human decoration-2 underline-offset-4">
              Open {pageRef(item.page)} in the 10-K
            </button>
          )}
        </>
      )}
      {history.length > 0 && (
        <>
          <H>Decisions on this item</H>
          <ol className="space-y-1">
            {history.map((e) => (
              <li key={e.id} className="text-[12px]">
                <span className="text-muted">{e.tool === "3-classify" ? "Classify" : "Extract"} · </span>
                {ACTION_WORD[e.decision]}
                {e.classification?.decided ? ` → ${e.classification.decided.treatment}` : ""}
                {e.reason && <span className="text-muted"> — “{e.reason}”</span>}
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
}

function StepDetail({ k, p }: { k: string; p: PeriodResult }) {
  const n = p.nopat;
  if (k === "operatingIncome") {
    const l = p.statements.operatingIncome;
    return (
      <div>
        <p className="font-serif text-[20px]">Reported operating income</p>
        <p className="num mt-1 text-[22px]">{fmt(l.valueM)} M$</p>
        <p className="mt-1 text-[13px] text-muted">{l.source ? `us-gaap:${l.source.tag} · ${l.source.conversion}` : l.note}</p>
        {!p.nopat.nonopRemovedM && n.adjustedOperatingIncomeM !== l.valueM + p.adjustmentsM + p.lease.interestM && <p className="mt-2 text-[13px]">Other non-operating income is kept in NOPAT (assumption).</p>}
      </div>
    );
  }
  if (k === "leaseInterest" && p.lease.pv) {
    return (
      <div>
        <p className="font-serif text-[20px]">Capitalised operating leases</p>
        <p className="mt-1 text-[13px] text-muted">{p.lease.regime.text} ({p.lease.regime.basis}). Schedule from {p.lease.scheduleSource === "XBRL" ? "XBRL (Note, future minimum payments)" : "the analyst"}.</p>
        <table className="num mt-3 w-full text-[12px]">
          <thead className="text-muted">
            <tr>
              <th className="text-left font-normal">Year</th>
              <th className="text-right font-normal">Payment</th>
              <th className="text-right font-normal">Factor</th>
              <th className="text-right font-normal">PV</th>
            </tr>
          </thead>
          <tbody>
            {p.lease.pv.rows.map((x) => (
              <tr key={x.year} className={x.spread ? "text-muted" : ""}>
                <td>
                  {x.year}
                  {x.spread ? " (thereafter)" : ""}
                </td>
                <td className="text-right">{fmt(x.paymentM)}</td>
                <td className="text-right">{x.factor.toFixed(4)}</td>
                <td className="text-right">{fmt(x.pvM)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <KV k="Lease PV (NOA and net debt)" v={fmt(p.lease.pv.pvM)} />
        <KV k={`Implied interest (${pct(p.lease.pv.rate, 2)} × PV)`} v={fmt(p.lease.interestM)} />
        {p.lease.totalCheck && <KV k="Schedule total vs step-3 item" v={`${fmt(p.lease.totalCheck.scheduleM)} vs ${fmt(p.lease.totalCheck.itemM)} ${p.lease.totalCheck.ok ? "✓" : "≠"}`} />}
      </div>
    );
  }
  if (k === "leaseInterest" && p.lease.embedded) {
    const e = p.lease.embedded;
    return (
      <div>
        <p className="font-serif text-[20px]">Lease interest inside rent (ASC 842)</p>
        <p className="mt-1 text-[13px] text-muted">The right-of-use asset is in net operating assets and the operating-lease liability in net debt, as filed. The interest inside operating lease cost is moved out of operating expenses: added back to operating income for NOPAT and counted as financing (Mauboussin &amp; Callahan, 2022).</p>
        <KV k="Operating-lease liability, year-end" v={fmt(e.currentM)} />
        {e.priorM !== null && <KV k="Operating-lease liability, year-end before" v={fmt(e.priorM)} />}
        <KV k={e.basis === "average" ? "Average liability" : "Liability (no earlier year-end in the run)"} v={fmt(e.averageM)} />
        <KV k={`Interest (${pct(e.rate, 2)} × liability)`} v={fmt(p.lease.interestM)} />
      </div>
    );
  }
  if (k === "taxes") {
    return (
      <div>
        <p className="font-serif text-[20px]">Operating taxes</p>
        <p className="mt-1 text-[13px] text-muted">Tax-shield form: reported tax − tax items taken out + t × (adjustments + lease interest + net interest − other non-operating income). Top-down and bottom-up agree for any rate.</p>
        <KV k="Reported income tax" v={fmt(p.statements.tax.valueM)} />
        {p.reclassifiedTaxM !== 0 && <KV k="− tax items taken out" v={fmt(p.reclassifiedTaxM)} />}
        <TaxRates effective={p.taxSanity.rate} unusual={p.taxSanity.unusual} used={n.taxRate} statutory={p.statements.statutoryRate.value} basis={rateBasis(p)} />
        {p.taxSanity.unusual && p.taxSanity.reason && <p className="mt-1 text-[13px] text-muted">{p.taxSanity.reason}</p>}
        <KV k="Statutory rate" v={`${pct(p.statements.statutoryRate.value, 1)}${p.statements.statutoryRate.source ? " (tax Note)" : " (assumption)"}`} />
        <KV k="Non-operating items (X)" v={fmt(n.nonOperatingTotalM)} />
        <KV k="Operating taxes" v={fmt(n.operatingTaxesM)} />
      </div>
    );
  }
  return (
    <div>
      <p className="font-serif text-[20px]">NOPAT</p>
      <p className="num mt-1 text-[22px]">{fmt(n.topDownM)} M$</p>
      <KV k="Top-down" v={fmt(n.topDownM)} />
      <KV k="Bottom-up" v={fmt(n.bottomUpM)} />
      <KV k="Difference" v={fmt(n.checkM)} />
      <p className="mt-2 text-[13px] text-muted">Top-down: (operating income + adjustments + lease interest) − operating taxes. Bottom-up: net income − after-tax items + tax items + X × (1 − t).</p>
    </div>
  );
}

function FigureDetail({ k, check }: { k: FigureKey; check: ReferenceCheck | null }) {
  const b = check?.badges[k];
  if (!check || !b) return <p className="text-[13px] text-muted">No reference for this figure.</p>;
  return (
    <div>
      <p className="text-[12px] font-medium text-muted uppercase">Reference check · {check.label} · {check.variant}</p>
      <p className="mt-1 font-serif text-[20px]">{FIGURE_LABEL[k]}</p>
      <KV k="Footnote (this run)" v={fmt(b.ours, k === "tax_rate" ? 4 : 2)} />
      <KV k="Reference (computed outside the app)" v={fmt(b.reference, k === "tax_rate" ? 4 : 2)} />
      <KV k="Gap" v={`${fmt(b.gap, k === "tax_rate" ? 4 : 2)}${b.relative !== null ? ` (${(b.relative * 100).toFixed(2)}%)` : ""}`} />
      <p className={`mt-2 text-[14px] ${b.ok ? "text-ok" : "text-bad"}`}>{b.ok ? "✓ within 0.5%" : "Outside 0.5%"}</p>
      {b.note && <p className="mt-1 text-[13px] text-muted">{b.note}</p>}
      {b.causes.length > 0 && (
        <>
          <H>Most likely causes</H>
          <ol className="list-decimal space-y-1 pl-4 text-[13px]">
            {b.causes.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
}

/** `pending`: decisions still open in steps 2–3 (step 4 can be viewed, provisional, but not confirmed). */
export function ConfirmBox({ rf, r, pending = [] }: { rf: Reformulate; r: Reformulation; pending?: string[] }) {
  const blocking = [...pending, ...r.blocking];
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [reopening, setReopening] = useState(false);
  if (rf.state.confirmed) {
    return (
      <div className="rounded-md border border-ok/30 bg-ok/5 px-4 py-3">
        <p className="text-[14px]">
          <span className="text-ok">✓</span> Step 4 confirmed. {blocking.length === 0 ? "Step 5 (ROIC vs cost of capital) is unlocked." : "Something changed since: settle it again."}
        </p>
        {reopening ? (
          <>
            <Reason value={reason} onChange={setReason} />
            {err && <p className="mt-1 text-[13px] text-bad">{err}</p>}
            <Save onClick={() => setErr(rf.reopen(reason))}>Change decision</Save>
          </>
        ) : (
          <button type="button" onClick={() => setReopening(true)} className="mt-1 text-[13px] text-muted underline underline-offset-4">
            Change decision
          </button>
        )}
      </div>
    );
  }
  return (
    <div className="rounded-md border border-line px-4 py-3">
      {blocking.length > 0 ? (
        <>
          <p className="text-[13px] font-medium">Settle before confirming</p>
          <ul className="mt-1 list-disc pl-4 text-[13px] text-muted">
            {blocking.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
        </>
      ) : (
        <p className="text-[13px] text-muted">Every line is mapped, NOA ties out and both NOPAT methods agree. Check the adjustments and assumptions, then confirm.</p>
      )}
      <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Note (optional)" className="mt-2 w-full rounded-md border border-line px-2.5 py-1.5 text-[13px]" />
      {err && <p className="mt-1 text-[13px] text-bad">{err}</p>}
      <Save disabled={blocking.length > 0} onClick={() => setErr(pending.length ? pending[0] : rf.confirm(reason))}>
        Confirm step 4
      </Save>
    </div>
  );
}

export function DetailPanel({ sel, rf, r, period, check, journal, onOpen }: { sel: Selection | null; rf: Reformulate; r: Reformulation; period: Period; check: ReferenceCheck | null; journal: JournalEntry[]; onOpen: (t: SourceTarget) => void }) {
  const p = period === "prior" && r.prior ? r.prior : r.current;
  let body: React.ReactNode = <p className="text-[14px] text-muted">Select a step of the bridge, a balance-sheet line or a reference badge to see where it comes from and who decided it.</p>;
  if (sel?.kind === "item") body = <ItemDetail key={sel.id} id={sel.id} r={r} rf={rf} journal={journal} onOpen={onOpen} />;
  if (sel?.kind === "line") {
    const st = sel.period === "prior" && r.prior ? r.prior.statements : r.current.statements;
    const line = findLine(st, sel.section, sel.key);
    if (line) body = <LineDetail line={line} period={sel.period} section={sel.section} statementId={sel.section === "is" ? "stmt-income" : "stmt-balance-sheet"} rf={rf} onOpen={onOpen} />;
  }
  if (sel?.kind === "step") body = <StepDetail k={sel.key} p={p} />;
  if (sel?.kind === "figure") body = <FigureDetail k={sel.key} check={check} />;
  if (sel?.kind === "issue") {
    const [kind, per, , line] = sel.key.split(":");
    const issue = r.issues.find((i) => i.key === sel.key) ?? r.issues.find((i) => kind === "container" && i.key.startsWith(`container:${per}:`) && i.key.endsWith(`:${line}`));
    if (issue) body = <IssueDetail key={issue.key} issue={issue} r={r} rf={rf} onOpen={onOpen} />;
  }
  return (
    <div className="px-5 pt-5 pb-6">
      <div className="page-in">{body}</div>
    </div>
  );
}
