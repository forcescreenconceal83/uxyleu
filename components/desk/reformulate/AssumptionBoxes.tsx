// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
"use client";

import { useInView, useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import { useRef, useState } from "react";
import type { AssumptionBox } from "@/lib/reformulate/boxes";
import { BOX_WHAT } from "@/lib/reformulate/boxes";
import { SOURCES } from "@/lib/reformulate/sources";
import { formatAssumption } from "@/lib/reformulate/decisions";
import { History } from "./DetailPanel";
import type { AssumptionKey, Assumptions } from "@/lib/reformulate/decisions";
import { previewAssumption } from "@/lib/reformulate/defaults";
import type { SettledRow } from "@/lib/finance/adjustments";
import type { Reformulation } from "@/lib/finance/reformulation";
import type { Reformulate } from "./useReformulation";
import { fmt } from "./shared";

/** Chapter ③: one box per assumption; the whole box opens it in the drawer. */
export function AssumptionBoxes<K extends string = AssumptionBox["key"]>({ boxes, onOpen }: { boxes: (Omit<AssumptionBox, "key"> & { key: K })[]; onOpen: (key: K) => void }) {
  const ref = useRef<HTMLUListElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.3 });
  const reduced = useReducedMotion();
  return (
    <ul ref={ref} className="mt-5 grid grid-cols-2 gap-4 min-[1400px]:grid-cols-3">
      {boxes.map((b, i) => (
        <m.li key={b.key} initial={reduced ? false : { opacity: 0, scale: 0.94, y: 8 }} animate={inView || reduced ? { opacity: 1, scale: 1, y: 0 } : undefined} transition={{ duration: 0.45, delay: reduced ? 0 : 0.1 * i, ease: [0.22, 1, 0.36, 1] }} className="h-full">
          <button
            type="button"
            onClick={() => onOpen(b.key)}
            className={`flex h-full w-full flex-col rounded-lg border px-5 pt-4 pb-3 text-left transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-[0_8px_24px_rgb(15_23_42/0.10)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ai ${b.open ? "border-dashed border-ink/50 bg-[repeating-linear-gradient(135deg,rgb(15_23_42/0.06)_0_4px,transparent_4px_8px)]" : b.muted ? "border-dashed border-line bg-surface" : "border-line bg-canvas"}`}
          >
            <span className="text-[13px] tracking-wide text-muted uppercase [font-variant:small-caps]">{b.name}</span>
            <span className={`num mt-1 text-[40px] leading-none ${b.muted ? "text-muted" : b.edited ? "w-fit rounded-sm bg-human/55 px-1.5 text-ink" : "text-ai"}`}>{b.value}</span>
            <span className="num mt-1 min-h-[1.25rem] text-[13px] text-muted">{b.sub ?? ""}</span>
            <span className="mt-2 flex-1 text-[16px] leading-snug text-ink">{b.line}</span>
            <span className="mt-3 border-t border-line pt-2">
              <span className={`inline-block rounded-full px-2 py-0.5 text-[12px] ${b.open ? "bg-human text-ink" : b.edited ? "bg-human/45 text-ink" : "bg-ai/10 text-ai"}`}>{b.pill}</span>
            </span>
          </button>
        </m.li>
      ))}
    </ul>
  );
}

const pctIn = (x: number) => String(+(x * 100).toFixed(4));

/**
 * One assumption in the drawer: what it does, why this default, how it was
 * calculated, the options, a live preview (computeReformulation with the
 * candidate value, nothing saved), then Apply with a reason or Cancel.
 */
export function AssumptionDrawer({ k, box, rf, r, rows, onClose }: { k: AssumptionBox["key"]; box: AssumptionBox; rf: Reformulate; r: Reformulation; rows: SettledRow[]; onClose: () => void }) {
  const a = rf.state.assumptions;
  const meta = k === "leases" ? null : rf.defaults?.meta[k === "taxRate" ? "taxMode" : k];
  const initial = (): string => (k === "taxMode" ? (a.taxRate !== null ? "custom" : a.taxMode) : k === "operatingCashPct" || k === "leaseRate" ? pctIn(a[k]) : k === "thereafterYears" ? String(a.thereafterYears) : k === "nonOperatingOut" ? String(a.nonOperatingOut) : "");
  const [draft, setDraft] = useState(initial);
  const [custom, setCustom] = useState(a.taxRate !== null ? pctIn(a.taxRate) : pctIn(r.current.nopat.taxRate));
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string | null>(null);

  // The candidate change, as assumption values (null when the input is not a number yet).
  const changes = ((): Partial<Assumptions> | null => {
    if (k === "taxMode") return draft === "custom" ? (Number.isFinite(Number(custom)) && custom.trim() ? { taxRate: Number(custom) / 100 } : null) : { taxMode: draft as Assumptions["taxMode"], taxRate: null };
    if (k === "operatingCashPct" || k === "leaseRate") return draft.trim() && Number.isFinite(Number(draft)) ? { [k]: Number(draft) / 100 } : null;
    if (k === "thereafterYears") return /^\d+$/.test(draft.trim()) ? { thereafterYears: Number(draft) } : null;
    if (k === "nonOperatingOut") return { nonOperatingOut: draft === "true" };
    return null;
  })();
  const facts = rf.facts.status === "ready" ? rf.facts.facts : null;
  let preview: Reformulation | null = null;
  if (changes && facts) {
    try {
      const [key, v] = Object.entries(changes)[0] as [AssumptionKey, Assumptions[AssumptionKey]];
      preview = previewAssumption(facts, rows, { ...a, ...changes }, rf.state.choices, key, v);
    } catch {
      preview = null;
    }
  }
  const apply = () => {
    if (!changes) return setErr("Enter a value first.");
    const keys = Object.keys(changes) as AssumptionKey[];
    const todo = keys.filter((key) => JSON.stringify(a[key]) !== JSON.stringify(changes[key]));
    if (!todo.length) return setErr("This is already the value in force.");
    for (const key of todo) {
      const e = rf.setAssumption(key, changes[key] as never, reason);
      if (e) return setErr(e);
    }
    onClose();
  };
  const c = r.current;
  return (
    <div className="px-5 pt-4 pb-6">
      <p className="font-serif text-[22px] leading-tight">{box.name}</p>
      <p className={`num mt-1 text-[32px] leading-none ${box.edited ? "w-fit rounded-sm bg-human/55 px-1" : "text-ai"}`}>{box.value}</p>
      <p className="mt-3 text-[15px] leading-snug text-ink">{BOX_WHAT[k]}</p>
      {meta && (
        <>
          <h3 className="mt-4 text-[12px] font-medium tracking-wide text-muted uppercase">Why this default</h3>
          <p className="mt-1 text-[14px] leading-snug">{meta.why}</p>
          <h3 className="mt-3 text-[12px] font-medium tracking-wide text-muted uppercase">How it was calculated</h3>
          <p className="num mt-1 text-[14px]">{meta.calc}</p>
          <p className="mt-1">
            <span className="inline-block rounded-full bg-ai/10 px-2 py-0.5 text-[12px] text-ai">{meta.pill}</span>
          </p>
          {meta.sourceId && (
            <p className="mt-2 text-[13px] leading-snug text-muted">
              {SOURCES[meta.sourceId].full}{" "}
              <a href={SOURCES[meta.sourceId].url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 hover:text-ink">
                Open the source ↗
              </a>
            </p>
          )}
        </>
      )}
      {k !== "leases" && (
        <>
          <h3 className="mt-5 text-[12px] font-medium tracking-wide text-muted uppercase">Change it</h3>
          {k === "taxMode" ? (
            <div className="mt-1 space-y-1.5 text-[14px]">
              {[
                ["effective", `Effective ${(c.nopat.effectiveRate * 100).toFixed(1)}% (from the 10-K)`],
                ["statutory", `Statutory ${(c.statements.statutoryRate.value * 100).toFixed(1)}%`],
                ["custom", "Custom"],
              ].map(([v, l]) => (
                <label key={v} className="flex items-center gap-2">
                  <input type="radio" checked={draft === v} onChange={() => setDraft(v)} className="accent-[var(--color-ai)]" />
                  {l}
                  {v === "custom" && draft === "custom" && (
                    <span className="flex items-center gap-1">
                      <input value={custom} onChange={(e) => setCustom(e.target.value)} inputMode="decimal" className="num w-20 rounded-md border border-line px-2 py-0.5" />%
                    </span>
                  )}
                </label>
              ))}
            </div>
          ) : k === "nonOperatingOut" ? (
            <div className="mt-1 flex gap-4 text-[14px]">
              {[
                ["true", "Remove from NOPAT"],
                ["false", "Keep in NOPAT"],
              ].map(([v, l]) => (
                <label key={v} className="flex items-center gap-2">
                  <input type="radio" checked={draft === v} onChange={() => setDraft(v)} className="accent-[var(--color-ai)]" />
                  {l}
                </label>
              ))}
            </div>
          ) : (
            <>
            {k === "operatingCashPct" && (
              <div className="mt-1 flex gap-2 text-[13px]">
                {["2", "5"].map((v) => (
                  <button key={v} type="button" aria-pressed={draft === v} onClick={() => setDraft(v)} className={`rounded-full border px-2.5 py-0.5 ${draft === v ? "border-ink bg-human" : "border-line"}`}>
                    {v}%
                  </button>
                ))}
                <span className="self-center text-muted">or custom:</span>
              </div>
            )}
            <label className="mt-1 flex items-center gap-2 text-[14px]">
              <input value={draft} onChange={(e) => setDraft(e.target.value)} inputMode="decimal" className="num w-28 rounded-md border border-line px-2 py-1 focus:outline-2 focus:outline-ai" />
              <span className="text-muted">{k === "thereafterYears" ? "years" : "%"}</span>
            </label>
            </>
          )}
          <div className="mt-3 rounded-md border border-line bg-canvas px-3 py-2 text-[14px]">
            <p className="text-[12px] text-muted">Preview, not saved</p>
            {preview ? (
              <p className="num mt-0.5">
                NOPAT {fmt(c.nopat.topDownM)} → <span className="text-ai">{fmt(preview.current.nopat.topDownM)}</span> · NOA {fmt(c.bs.noaM)} → <span className="text-ai">{fmt(preview.current.bs.noaM)}</span>
              </p>
            ) : (
              <p className="mt-0.5 text-muted">Enter a value to see its effect.</p>
            )}
          </div>
          <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} placeholder="Reason (required, kept in the journal)" className="mt-3 w-full rounded-md border border-line bg-canvas px-2.5 py-1.5 text-[14px] focus:outline-2 focus:outline-ai" />
          {err && <p className="mt-1 text-[13px] text-bad">{err}</p>}
          <div className="mt-2 flex gap-3">
            <button type="button" onClick={apply} className="rounded-full bg-human px-4 py-1 text-[14px] font-medium text-ink">
              Apply
            </button>
            <button type="button" onClick={onClose} className="rounded-full border border-line px-4 py-1 text-[14px] text-muted hover:text-ink">
              Cancel
            </button>
            {box.edited && (
              <button
                type="button"
                onClick={() => {
                  // The box's keys the analyst set go back to the default (one entry each, same reason).
                  for (const key of (k === "taxMode" ? ["taxMode", "taxRate"] : [k]) as AssumptionKey[]) {
                    if (!rf.state.edited.has(key)) continue;
                    const e = rf.revert(`assumption:${key}`, box.name, reason);
                    if (e) return setErr(e);
                  }
                  onClose();
                }}
                className="rounded-full border border-line px-4 py-1 text-[14px] text-muted hover:text-ink"
              >
                Revert to default
              </button>
            )}
          </div>
          <History
            rows={(k === "taxMode" ? ["taxMode", "taxRate"] : [k]).flatMap((key) => rf.history(`assumption:${key}`)).sort((x, y) => x.entry.at.localeCompare(y.entry.at))}
            proposal={`${meta?.pill ?? "default"} → ${k === "taxMode" ? formatAssumption("taxMode", rf.defaults?.assumptions.taxMode) : formatAssumption(k, rf.defaults?.assumptions[k as AssumptionKey])}`}
          />
        </>
      )}
    </div>
  );
}
