"use client";

import { superscript } from "@/components/extract/MarginMarker";
import { StatusDot } from "@/components/StatusDot";
import { formatM } from "@/lib/format";
import type { Status } from "@/lib/status";

export interface LedgerEntry {
  id: string;
  marker: number;
  label: string;
  /** M$; null when the printed figure could not be read. */
  amount: number | null;
  unit: "M$";
  status: Status;
  /** Short source reference, e.g. "MD&A p.29" (shown on the item page). */
  where: string;
  /** Signed, formatted amount ("−951.0 M$"); defaults to the plain figure. */
  amountText?: string;
  /** One line under the title: the item's summary (full text on hover). */
  note?: string;
  /** "New since last run" after a re-run. */
  isNew?: boolean;
  /** Hidden until its arrival is shown (motion while reading). */
  pending?: boolean;
  /** Just arrived during this reading: the row settles in. */
  arriving?: boolean;
  /** Time of a decision just taken on this row: a check mark stamps in. */
  stamp?: number;
  /** One small line under the note: the classification ("Operating · Recurring — no adjustment"). */
  classLine?: string;
  /** Extraction and classification disagree: a small mark on the row. */
  disagree?: boolean;
  /** Replaces the status dot (the review status). */
  statusNode?: React.ReactNode;
  /** Which group the row is listed under (see `groups`). */
  group?: string;
}

export interface LedgerGroup {
  id: string;
  title: string;
  /** Shown under the group's title, e.g. "Confirm all". */
  intro?: React.ReactNode;
}

// The notebook: one quiet row per item (title, signed amount, one summary
// line, status). Detail tags live on the item page. `detail` replaces the
// list with the selected item's page.
export function Ledger({
  items,
  selectedId,
  onSelect,
  renderAmount,
  hideHeader = false,
  headerAction,
  detail,
  onBack,
  footer,
  decided,
  groups,
}: {
  items: LedgerEntry[];
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  renderAmount?: (item: LedgerEntry) => React.ReactNode;
  /** The mobile bottom sheet already has its own title bar. */
  hideHeader?: boolean;
  /** e.g. the "Journal" link. */
  headerAction?: React.ReactNode;
  /** The selected item's page, shown instead of the list. */
  detail?: React.ReactNode;
  onBack?: () => void;
  /** e.g. the "Undo" toast, pinned under the list. */
  footer?: React.ReactNode;
  /** "3 of 6 decided" in the header. */
  decided?: { done: number; total: number };
  /** List the rows under these groups, in this order (empty groups are skipped). */
  groups?: LedgerGroup[];
}) {
  const visible = items.filter((i) => !i.pending);
  const row = (item: LedgerEntry) => (
    <li key={item.id} data-row-id={item.id} className={item.arriving ? "row-in" : undefined}>
      <button
        type="button"
        onClick={() => onSelect?.(item.id)}
        aria-current={selectedId === item.id ? "true" : undefined}
        className={`grid w-full grid-cols-[1.1rem_minmax(0,1fr)] gap-x-2 border-t border-line px-6 py-4 text-left transition-colors hover:bg-ink/4 ${
          selectedId === item.id ? "bg-ink/6" : ""
        }`}
      >
        <span className="num mt-0.5 h-5 self-start rounded-sm bg-human px-1 text-center text-[12px] leading-5 text-ink">{superscript(item.marker)}</span>
        <span className="min-w-0">
          <span className="flex items-baseline justify-between gap-3">
            <span className="line-clamp-2 font-serif text-[17px] leading-snug text-ink">{item.label}</span>
            <span data-amount className="num shrink-0 text-[17px] text-ink">
              {renderAmount ? renderAmount(item) : (item.amountText ?? (item.amount === null ? "—" : formatM(item.amount)))}
            </span>
          </span>
          {item.note && (
            <span title={item.note} className="mt-1 block truncate text-[13px] leading-5 text-ink/65">
              {item.note}
            </span>
          )}
          {item.classLine && (
            <span title={item.classLine} className="mt-0.5 flex items-center gap-2 text-[12px] leading-5 text-ink/70">
              <span className="truncate">{item.classLine}</span>
              {item.disagree && (
                <span title="Extraction and classification disagree" className="shrink-0 rounded-sm bg-human/40 px-1 text-[11px] text-ink">
                  disagree
                </span>
              )}
            </span>
          )}
          <span className="mt-1.5 flex items-center gap-3">
            {item.statusNode ?? <StatusDot status={item.status} />}
            {(item.status === "validated" || item.status === "rejected") && (
              <span
                key={item.stamp ?? "static"}
                aria-hidden="true"
                className={`${item.stamp ? "stamp-in" : ""} inline-flex size-5 items-center justify-center rounded-full text-[12px] bg-human text-ink`}
              >
                {item.status === "validated" ? "✓" : "✕"}
              </span>
            )}
            {item.isNew && <span className="flag text-[13px]">New since last run</span>}
          </span>
        </span>
      </button>
    </li>
  );
  return (
    <section aria-label="Ledger" className="flex h-full min-h-0 flex-col">
      {detail ? (
        <>
          <div className="flex items-center justify-between px-6 pt-5 pb-2">
            <button type="button" onClick={onBack} className="text-[14px] text-muted hover:text-ink">
              ← All items
            </button>
            {headerAction}
          </div>
          <div key={selectedId ?? ""} className="page-in scroll-light min-h-0 flex-1 overflow-y-auto">
            {detail}
          </div>
          {footer}
        </>
      ) : (
        <>
          {!hideHeader && (
            <header className="flex items-baseline justify-between gap-3 px-6 pt-6 pb-3">
              <h2 className="font-serif text-[22px] text-ink">
                Notebook
                {visible.length > 0 &&
                  (decided && decided.total ? (
                    <span className="ml-2 font-sans text-[14px] text-muted">
                      <span key={decided.done} className="count-in num inline-block text-ink">
                        {decided.done}
                      </span>{" "}
                      of {decided.total} decided
                    </span>
                  ) : (
                    <span className="ml-2 font-sans text-[14px] text-muted">{visible.length === 1 ? "1 item" : `${visible.length} items`}</span>
                  ))}
              </h2>
              {headerAction}
            </header>
          )}
          {hideHeader && headerAction && <div className="flex justify-end px-6 pb-2">{headerAction}</div>}
          {visible.length === 0 ? (
            <p className="px-6 py-2 font-serif text-[17px] leading-snug text-muted">Items the AI finds will be written here, with their source.</p>
          ) : (
            // relative: screen-reader-only labels (absolutely positioned) stay inside the scrolling list
            <ol className="scroll-light relative min-h-0 flex-1 overflow-y-auto">
              {groups
                ? groups.map((g) => {
                    const rows = visible.filter((i) => i.group === g.id);
                    if (!rows.length) return null;
                    return (
                      <li key={`group:${g.id}`} aria-label={g.title}>
                        <h3 className="flex items-baseline justify-between px-6 pt-5 pb-2 text-[14px] font-medium text-ink/70">
                          {g.title} <span className="num text-[12px] text-muted">{rows.length}</span>
                        </h3>
                        {g.intro}
                        <ol>{rows.map(row)}</ol>
                      </li>
                    );
                  })
                : visible.map(row)}
            </ol>
          )}
          {footer}
        </>
      )}
    </section>
  );
}
