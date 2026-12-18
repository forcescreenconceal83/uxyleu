// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
"use client";

import { AmountChip } from "@/components/extract/AmountChip";
import { MarginMarker } from "@/components/extract/MarginMarker";
import { Passage } from "@/components/extract/Passage";
import { TableExcerpt } from "@/components/extract/TableExcerpt";
import { ITEMS_BY_PAGE, NVDA_FY2015, type ItemSource, type ReferenceItem } from "@/lib/reference/nvda-fy2015";
import { formatM } from "@/lib/format";
import { FilingHeader } from "./FilingHeader";
import type { LedgerEntry } from "./Ledger";

// Preview of step 2 (/desk?demo=1) on the verified NVIDIA FY2015 items:
// the AI highlights each passage, then lifts its amount into the ledger.
// No decisions are simulated and nothing is written to the journal.

export const DEMO_COUNT = ITEMS_BY_PAGE.length;

const chipId = (id: string) => `desk-${id}`;
const amountLabel = (item: ReferenceItem) => formatM(item.amount);

export function demoLedgerItems(landed: number): LedgerEntry[] {
  return ITEMS_BY_PAGE.slice(0, landed).map((item) => ({
    id: item.id,
    marker: item.marker,
    label: item.short,
    amount: item.amount,
    unit: "M$",
    status: item.status,
    where: `${item.where} p.${item.page}`,
  }));
}

export function DemoAmount({ entry }: { entry: LedgerEntry }) {
  return <AmountChip travelId={chipId(entry.id)}>{entry.amount === null ? "—" : formatM(entry.amount)}</AmountChip>;
}

function Block({
  id,
  item,
  source,
  lit,
  chip,
  note,
}: {
  id: string;
  item: ReferenceItem;
  source: ItemSource;
  lit: boolean;
  chip: React.ReactNode;
  note?: string;
}) {
  return (
    <section id={id} className="relative scroll-my-24 rounded-sm py-6 transition-colors">
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="relative flex items-center gap-2">
          <MarginMarker n={item.marker} lit={lit} />
          <span className="num text-[11px] text-muted">
            {source.section} · p.{source.page}
            {note && <span className="ml-2 text-ink/40">{note}</span>}
          </span>
        </p>
        <span className="flex h-6 shrink-0 items-center">{chip}</span>
      </div>
      {source.kind === "sentence" ? (
        <Passage text={source.text} highlights={source.highlights} lit={lit} />
      ) : (
        <TableExcerpt source={source} lit={lit} />
      )}
    </section>
  );
}

export function DemoSheet({ landed, onReplay }: { landed: number; onReplay: () => void }) {
  return (
    <>
      <FilingHeader
        form={NVDA_FY2015.form}
        company={NVDA_FY2015.companyLegal}
        fy={`FY${NVDA_FY2015.fiscalYear}`}
        periodEnd={NVDA_FY2015.periodEnd}
        accession={NVDA_FY2015.accession}
        cik={NVDA_FY2015.cik}
      />
      <div className="mt-2 flex items-center justify-between gap-3 py-3">
        <p className="num text-[11px] text-muted">Preview · verified excerpts, in filing order</p>
        <button type="button" onClick={onReplay} className="num text-[11px] text-ink underline decoration-human decoration-2 underline-offset-4">
          Replay
        </button>
      </div>

      {ITEMS_BY_PAGE.map((item, k) => {
        // Item k is read (highlighted) one step before its amount leaves the sheet.
        const lit = k <= landed;
        const inSheet = k >= landed;
        const chip = inSheet ? <AmountChip travelId={chipId(item.id)}>{amountLabel(item)}</AmountChip> : null;
        return (
          <div key={item.id} className="border-t border-dashed border-ink/12 first:border-0">
            {item.supporting && (
              <Block id={`passage-${item.id}-support`} item={item} source={item.supporting} lit={lit} chip={null} note="supporting" />
            )}
            <Block id={`passage-${item.id}`} item={item} source={item.source} lit={lit} chip={chip} />
          </div>
        );
      })}
      <p className="num mt-4 border-t border-ink/12 pt-4 text-[10px] text-muted">
        NVIDIA Corp. 10-K for FY2015, SEC EDGAR {NVDA_FY2015.accession}. Excerpts; text between them omitted.
      </p>
    </>
  );
}
