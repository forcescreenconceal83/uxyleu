// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
"use client";

import { useState } from "react";
import { formatRoicAssumption } from "@/lib/roic/decisions";
import { industryNames } from "@/lib/roic/market";
import { ROIC_BOX_WHAT, type RoicBox } from "@/lib/roic/scene";
import { ROIC_SOURCES } from "@/lib/roic/sources";
import type { RoicAssumptionKey, RoicAssumptions } from "@/lib/roic/wacc";
import { bigUnit, bigValue } from "@/lib/reformulate/story";
import { History } from "../reformulate/DetailPanel";
import type { Roic } from "./useRoic";

const pctIn = (x: number | null) => (x === null ? "" : String(+(x * 100).toFixed(4)));
const pct = (x: number, d = 1) => `${x < 0 ? "−" : ""}${Math.abs(x * 100).toFixed(d)}%`;
const RATE_KEYS: RoicAssumptionKey[] = ["riskFree", "erp", "costOfDebt", "marginalTaxRate"];
const H = ({ children }: { children: React.ReactNode }) => <h3 className="mt-4 text-[12px] font-medium tracking-wide text-muted uppercase">{children}</h3>;

/**
 * One step-5 input in the drawer: what it does, why this default, how it was obtained (with
 * its source), the options, a live preview of ROIC / WACC / economic earnings (nothing saved),
 * then Apply with a reason, Revert to the sourced default, and the history.
 */
export function RoicAssumptionDrawer({ k, box, roic, onClose }: { k: RoicAssumptionKey; box: RoicBox; roic: Roic; onClose: () => void }) {
  const d = roic.defaults!;
  const a = roic.state!.assumptions;
  const f = roic.figures!;
  const meta = d.meta[k];
  const [draft, setDraft] = useState<string>(() => (RATE_KEYS.includes(k) ? pctIn(a[k] as number | null) : k === "industry" ? (a.industry ?? "") : String(a[k] ?? "")));
  const [ownBeta, setOwnBeta] = useState(a.unleveredBeta !== null ? String(a.unleveredBeta) : "");
  const [useOwn, setUseOwn] = useState(a.unleveredBeta !== null);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const names = industryNames(d.betaFile.file);
  const candidates = d.industry.status === "needs_choice" ? d.industry.candidates.filter((c) => names.includes(c)) : [];

  // The candidate change, as input values (null while the field is not a number yet).
  const changes = ((): Partial<RoicAssumptions> | null => {
    if (RATE_KEYS.includes(k)) return draft.trim() && Number.isFinite(Number(draft)) ? { [k]: Number(draft) / 100 } : null;
    if (k === "industry") {
      if (useOwn) return ownBeta.trim() && Number.isFinite(Number(ownBeta)) ? { unleveredBeta: Number(ownBeta) } : null;
      return draft ? { industry: draft, unleveredBeta: null } : null;
    }
    if (k === "equityBasis") return { equityBasis: draft as RoicAssumptions["equityBasis"] };
    if (k === "balanceBasis") return { balanceBasis: draft as RoicAssumptions["balanceBasis"] };
    return null;
  })();
  const preview = changes ? roic.preview(changes) : null;

  const apply = () => {
    if (!changes) return setErr("Enter a value first.");
    const todo = (Object.keys(changes) as RoicAssumptionKey[]).filter((key) => JSON.stringify(a[key]) !== JSON.stringify(changes[key]));
    if (!todo.length) return setErr("This is already the value in force.");
    for (const key of todo) {
      const e = roic.setInput(key, changes[key] as never, reason);
      if (e) return setErr(e);
    }
    onClose();
  };
  const keysOf = (k === "industry" ? ["industry", "unleveredBeta"] : [k]) as RoicAssumptionKey[];
  const revert = () => {
    for (const key of keysOf) {
      if (!roic.state!.edited.has(key)) continue;
      const e = roic.revert(key, reason);
      if (e) return setErr(e);
    }
    onClose();
  };
  const fig = (x: { ok: boolean; value?: number }, d2 = 1) => (x.ok ? pct(x.value!, d2) : "n/m");
  const money = (x: { ok: boolean; value?: number }) => (x.ok ? `${bigValue(x.value!)} ${bigUnit(x.value!)}` : "n/m");
  const src = meta.sourceId ? ROIC_SOURCES[meta.sourceId] : null;

  return (
    <div className="px-5 pt-4 pb-6">
      <p className="font-serif text-[22px] leading-tight">{box.name}</p>
      <p className={`num mt-1 text-[32px] leading-none ${box.open ? "w-fit rounded-sm bg-human px-1" : box.edited ? "w-fit rounded-sm bg-human/55 px-1" : "text-ai"}`}>{box.value}</p>
      {box.sub && <p className="mt-1 text-[13px] text-muted">{box.sub}</p>}
      <p className="mt-3 text-[15px] leading-snug text-ink">{ROIC_BOX_WHAT[k]}</p>
      <H>Why this default</H>
      <p className="mt-1 text-[14px] leading-snug">{meta.why}</p>
      <H>How it was obtained</H>
      <p className="num mt-1 text-[14px]">{meta.calc}</p>
      <p className="mt-1">
        <span className={`inline-block rounded-full px-2 py-0.5 text-[12px] ${box.open ? "bg-human text-ink" : "bg-ai/10 text-ai"}`}>{meta.pill}</span>
        {meta.date && <span className="num ml-2 text-[12px] text-muted">as of {meta.date}</span>}
      </p>
      {src && (
        <p className="mt-2 text-[13px] leading-snug text-muted">
          {src.full}{" "}
          <a href={src.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 hover:text-ink">
            Open the source ↗
          </a>
        </p>
      )}

      <H>Change it</H>
      {RATE_KEYS.includes(k) && (
        <label className="mt-1 flex items-center gap-2 text-[14px]">
          <input value={draft} onChange={(e) => setDraft(e.target.value)} inputMode="decimal" className="num w-28 rounded-md border border-line px-2 py-1 focus:outline-2 focus:outline-ai" />
          <span className="text-muted">%</span>
        </label>
      )}
      {k === "industry" && (
        <div className="mt-1 space-y-2 text-[14px]">
          {candidates.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {candidates.map((c) => (
                <button key={c} type="button" aria-pressed={!useOwn && draft === c} onClick={() => (setUseOwn(false), setDraft(c))} className={`rounded-full border px-2.5 py-0.5 ${!useOwn && draft === c ? "border-ink bg-human" : "border-line"}`}>
                  {c}
                </button>
              ))}
            </div>
          )}
          <label className="flex items-center gap-2">
            <input type="radio" checked={!useOwn} onChange={() => setUseOwn(false)} className="accent-[var(--color-ai)]" />
            <select value={draft} onChange={(e) => (setUseOwn(false), setDraft(e.target.value))} className="max-w-[18rem] rounded-md border border-line px-2 py-1">
              <option value="">Choose a Damodaran industry…</option>
              {names.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" checked={useOwn} onChange={() => setUseOwn(true)} className="accent-[var(--color-ai)]" />
            My own unlevered beta
            {useOwn && <input value={ownBeta} onChange={(e) => setOwnBeta(e.target.value)} inputMode="decimal" className="num w-20 rounded-md border border-line px-2 py-0.5" />}
          </label>
        </div>
      )}
      {(k === "equityBasis" || k === "balanceBasis") && (
        <div className="mt-1 space-y-1.5 text-[14px]">
          {(k === "equityBasis"
            ? [
                ["public float", roic.publicFloat ? `Market value, approximated by the public float (${bigValue(roic.publicFloat.valueM)} ${bigUnit(roic.publicFloat.valueM)}, ${roic.publicFloat.date})` : "Public float (not filed)"],
                ["book", `Book equity (${bigValue(roic.figures!.ratios.economic.current.balances.equityM)} ${bigUnit(roic.figures!.ratios.economic.current.balances.equityM)})`],
              ]
            : [
                ["ending", "Ending balances (the reference method)"],
                ["average", "Average of the two year-ends"],
              ]
          ).map(([v, l]) => (
            <label key={v} className="flex items-center gap-2">
              <input type="radio" checked={draft === v} disabled={v === "public float" && !roic.publicFloat} onChange={() => setDraft(v)} className="accent-[var(--color-ai)]" />
              {l}
            </label>
          ))}
        </div>
      )}

      <div className="mt-3 rounded-md border border-line bg-canvas px-3 py-2 text-[14px]">
        <p className="text-[12px] text-muted">Preview, not saved</p>
        {preview ? (
          <p className="num mt-0.5 leading-relaxed">
            ROIC {fig(f.ee.roic)} → <span className="text-ai">{fig(preview.ee.roic)}</span> · WACC {fig(f.wacc.wacc, 2)} → <span className="text-ai">{fig(preview.wacc.wacc, 2)}</span>
            <br />
            Economic earnings {money(f.ee.value)} → <span className="text-ai">{money(preview.ee.value)}</span>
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
        {keysOf.some((key) => roic.state!.edited.has(key)) && (
          <button type="button" onClick={revert} className="rounded-full border border-line px-4 py-1 text-[14px] text-muted hover:text-ink">
            Revert to default
          </button>
        )}
      </div>
      <History rows={[...new Map(keysOf.flatMap((key) => roic.history(key)).map((h) => [h.entry.id, h])).values()].sort((x, y) => x.entry.at.localeCompare(y.entry.at))} proposal={`${meta.pill} → ${formatRoicAssumption(k, d.assumptions[k])}`} format={formatRoicAssumption} />
    </div>
  );
}
