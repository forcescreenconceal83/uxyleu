"use client";

import { useState } from "react";
import { PROVISIONAL_TAX_LABEL } from "@/lib/finance/taxSanity";
import type { PeriodResult } from "@/lib/finance/reformulation";
import type { TaxItemProposal } from "@/lib/finance/taxItems";
import type { SettledRow } from "@/lib/finance/adjustments";
import type { Reformulate } from "./useReformulation";
import { fmt, rateBasis, signed, TaxRates } from "./shared";
import { History } from "./DetailPanel";

const pct = (x: number | null) => (x === null ? "not meaningful" : `${x < 0 ? "−" : ""}${Math.abs(x * 100).toFixed(1)}%`);

/** Chapter ①: the unusual-rate warning, one line above the scene (the scene and its caption still fit 1280×720); the drawer holds the detail. */
export function TaxWarningCard({ p, onReview }: { p: PeriodResult; onReview: () => void }) {
  const t = p.provisionalTax;
  if (!t) return null;
  return (
    <div role="note" className={`mt-3 flex items-center gap-3 rounded-md border px-3 py-1.5 text-[15px] ${t.accepted ? "border-line bg-surface" : "border-human bg-human/25"}`}>
      <p className="min-w-0 flex-1 truncate">
        <span className="font-medium">{t.accepted ? "Unusual tax rate · provisional line accepted" : "Needs review: unusual tax rate"}</span>
        <span className="text-ink/80"> · effective {pct(t.effectiveRate)}, taxed at the statutory {pct(t.rate)} for now</span>
      </p>
      <button type="button" onClick={onReview} className="shrink-0 rounded-full border border-ink px-3 py-0.5 text-[14px] font-medium hover:bg-ink/5">
        Details →
      </button>
    </div>
  );
}

/**
 * The drawer for the provisional tax line: how it is computed, then the two
 * ways to settle it — take the one-off tax item out in step 3 (proposed from
 * XBRL when tagged; the extractor reads the income-taxes Note too), or accept
 * the provisional line with a reason. Both are journaled and reversible.
 */
export function TaxReviewPanel({ p, rf, rows, onOpenItem }: { p: PeriodResult; rf: Reformulate; rows: SettledRow[]; onOpenItem: (id: string) => void }) {
  const t = p.provisionalTax;
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const taxRows = rows.filter((x) => x.item.category === "tax_item" || x.c?.rule?.id === "tax-item");
  if (!t) {
    return (
      <div className="px-5 pt-4 pb-6 text-[15px]">
        <p className="font-serif text-[22px] leading-tight">Tax rate</p>
        <TaxRates effective={p.taxSanity.rate} unusual={p.taxSanity.unusual} used={p.nopat.taxRate} statutory={p.statements.statutoryRate.value} basis={rateBasis(p)} />
        <p className="mt-2">{p.taxSanity.unusual ? p.taxSanity.reason : "The effective rate is plausible, so no provisional line applies."}</p>
      </div>
    );
  }
  const accept = (to: boolean) => setErr(rf.setAssumption("provisionalTaxAccepted", to, reason));
  return (
    <div className="px-5 pt-4 pb-6 text-[15px]">
      <p className="font-serif text-[22px] leading-tight">{PROVISIONAL_TAX_LABEL(t.rate)}</p>
      <p className="num mt-1 text-[28px] leading-none text-ai">{signed(-t.amountM)} M$</p>
      <TaxRates effective={p.taxSanity.rate} unusual={p.taxSanity.unusual} used={p.nopat.taxRate} statutory={p.statements.statutoryRate.value} basis={rateBasis(p)} />
      <p className="mt-3 leading-snug">{p.taxSanity.reason} Using it would make NOPAT meaningless, so the statutory rate is used until the one-off item is taken out.</p>
      <h3 className="mt-4 text-[12px] font-medium tracking-wide text-muted uppercase">How it is calculated</h3>
      <p className="num mt-1 text-[14px]">P = (tax − tax items taken out) − statutory rate × pre-tax income</p>
      <p className="num mt-0.5 text-[14px]">{t.calc}</p>
      <p className="mt-1 text-[13px] text-muted">P is taken out of tax like a reclassified tax item, so operating taxes are {pct(t.rate)} × adjusted operating income and NOPAT from net income gives the same figure.</p>

      <h3 className="mt-5 text-[12px] font-medium tracking-wide text-muted uppercase">1 · Take the one-off tax item out (step 3)</h3>
      {rf.taxProposals.length > 0 ? (
        <ul className="mt-1 space-y-2">
          {rf.taxProposals.map((x: TaxItemProposal) => (
            <li key={x.key} className="rounded-md border border-line px-3 py-2">
              <p>
                {x.label} · <span className="num">{signed(x.amountM)}</span> M$
                <span className="ml-2 rounded-full bg-ai/10 px-2 py-0.5 text-[12px] text-ai">from XBRL</span>
              </p>
              <p className="num mt-0.5 text-[13px] text-muted">
                {x.tag}: {x.calc}
              </p>
              {x.crossCheck && (
                <p className="num text-[13px] text-muted">
                  Cross-check, not used: {x.crossCheck.tag} {fmt(x.crossCheck.valueM)} (a balance-sheet movement)
                </p>
              )}
              <button type="button" onClick={() => onOpenItem(rf.addTaxItem(x))} className="mt-1.5 rounded-full border border-ink/40 px-3 py-0.5 text-[13px] hover:bg-ink/5">
                Add as a step-3 item →
              </button>
              <p className="mt-1 text-[12px] text-muted">No quote from the 10-K: the item is unverified, and accepting it needs a note.</p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-[14px] text-muted">No one-off tax item is tagged in the XBRL rate reconciliation{taxRows.length ? "" : "; the extractor looks for it in the income-taxes Note when the filing is read"}.</p>
      )}
      {taxRows.length > 0 && (
        <ul className="mt-2 space-y-1">
          {taxRows.map((x) => (
            <li key={x.proposal.id} className="flex items-baseline justify-between gap-2">
              <span>
                {x.item.label} · <span className="num">{x.item.amountM === null ? "—" : fmt(x.item.amountM)}</span> M$ · <span className="text-muted">{x.state.status === "accepted" ? "accepted" : x.state.status === "rejected" ? "rejected" : "to decide"}</span>
              </span>
              <button type="button" onClick={() => onOpenItem(x.proposal.id)} className="shrink-0 text-[13px] underline underline-offset-4">
                Open in review
              </button>
            </li>
          ))}
        </ul>
      )}

      <h3 className="mt-5 text-[12px] font-medium tracking-wide text-muted uppercase">2 · {t.accepted ? "Provisional line accepted" : "Or accept the provisional line"}</h3>
      <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} placeholder="Reason (required, kept in the journal)" className="mt-1 w-full rounded-md border border-line bg-canvas px-2.5 py-1.5 text-[14px] focus:outline-2 focus:outline-ai" />
      {err && <p className="mt-1 text-[13px] text-bad">{err}</p>}
      <button type="button" onClick={() => accept(!t.accepted)} className={`mt-2 rounded-full px-4 py-1 text-[14px] font-medium ${t.accepted ? "border border-line text-muted hover:text-ink" : "bg-human text-ink"}`}>
        {t.accepted ? "Reopen the provisional line" : "Accept the provisional line"}
      </button>
      <History rows={rf.history("assumption:provisionalTaxAccepted")} proposal="code: unusual rate → statutory rate with a provisional line, to review" />
    </div>
  );
}
