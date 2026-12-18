// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { fetchBrowse, type BrowseData } from "@/lib/run";

export interface PickedCompany {
  ticker: string;
  name: string;
}

const ROW = 44; // px, fixed row height for the virtual list
const OVERSCAN = 8;

type Row = { cik: number; name: string; tickers: string[]; exchange: string | null; key: string };

function CompanyRow({ row, onPick }: { row: Row; onPick: (p: PickedCompany) => void }) {
  return (
    <button
      type="button"
      onClick={() => onPick({ ticker: row.tickers[0], name: row.name })}
      className="flex h-11 w-full items-center justify-between gap-3 border-b border-line px-5 text-left hover:bg-ink/5 focus-visible:bg-ink/8 focus-visible:outline-none"
    >
      <span className="min-w-0 truncate text-sm text-ink">{row.name}</span>
      <span className="num shrink-0 text-[11px] text-muted">
        <span className="text-ink">{row.tickers.slice(0, 2).join(" · ")}</span>
        {row.exchange && <span className="ml-2">{row.exchange}</span>}
      </span>
    </button>
  );
}

// "Browse companies": curated groups + every company in SEC's ticker file.
// Slide-over on desktop, bottom sheet on phones. Rendered in a portal because
// the sheet's perspective wrapper would otherwise contain a fixed overlay.
export function BrowsePanel({
  open,
  onClose,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (p: PickedCompany) => void;
}) {
  const [data, setData] = useState<BrowseData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [scrollTop, setScrollTop] = useState(0);
  const [viewport, setViewport] = useState(600);
  const [listTop, setListTop] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDivElement>(null);

  // Every way out resets the filter, so the panel reopens on the curated groups.
  const close = () => {
    setFilter("");
    setScrollTop(0);
    onClose();
  };
  const pick = (p: PickedCompany) => {
    setFilter("");
    setScrollTop(0);
    onPick(p);
  };

  // Fetch once, on first open; keep for the session.
  useEffect(() => {
    if (!open || data) return;
    const ctrl = new AbortController();
    fetchBrowse(ctrl.signal)
      .then(setData)
      .catch((e: Error) => {
        if (e.name !== "AbortError") setError(e.message);
      });
    return () => ctrl.abort();
  }, [open, data]);

  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  });

  // Esc closes; Tab stays inside the dialog.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeRef.current();
      } else if (e.key === "Tab" && dialog.current) {
        const focusables = dialog.current.querySelectorAll<HTMLElement>("button, input");
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  // Track the scroll viewport and where the virtual list starts inside it.
  useEffect(() => {
    const el = scroller.current;
    if (!open || !el) return;
    const measure = () => {
      setViewport(el.clientHeight);
      setListTop(listRef.current?.offsetTop ?? 0);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    if (listRef.current) ro.observe(listRef.current);
    return () => ro.disconnect();
  }, [open, data, filter]);

  const rows: Row[] = useMemo(
    () =>
      (data?.companies ?? []).map(([cik, name, tickers, exchange]) => ({
        cik,
        name,
        tickers,
        exchange,
        key: `${name.toLowerCase()} ${tickers.join(" ").toLowerCase()}`,
      })),
    [data],
  );

  const f = filter.trim().toLowerCase();
  const shown = useMemo(() => (f ? rows.filter((r) => r.key.includes(f)) : rows), [rows, f]);

  if (!open) return null;

  const offset = Math.max(0, scrollTop - listTop);
  const start = Math.max(0, Math.floor(offset / ROW) - OVERSCAN);
  const end = Math.min(shown.length, Math.ceil((offset + viewport) / ROW) + OVERSCAN);

  return createPortal(
    <div className="fixed inset-0 z-50 [color-scheme:light]">
      <button type="button" aria-label="Close" tabIndex={-1} onClick={close} className="absolute inset-0 bg-ink/30" />
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="browse-title"
        className="panel-in absolute inset-x-0 bottom-0 flex h-[85dvh] flex-col rounded-t-xl border-t border-line bg-canvas text-ink md:inset-y-0 md:right-0 md:left-auto md:h-auto md:w-[420px] md:rounded-none md:border-t-0 md:border-l"
      >
        <header className="flex items-center justify-between px-5 pt-5">
          <h2 id="browse-title" className="font-serif text-2xl">
            Browse companies
          </h2>
          <button type="button" onClick={close} aria-label="Close browse panel" className="num text-muted hover:text-ink">
            ✕
          </button>
        </header>
        <p className="px-5 pt-2 text-xs leading-relaxed text-muted">
          Ticker = stock-market code. Only companies that file a 10-K can be analysed (foreign filers using 20-F are
          excluded).
        </p>
        <div className="px-5 pt-4 pb-3">
          <label htmlFor="browse-filter" className="sr-only">
            Filter companies
          </label>
          <input
            id="browse-filter"
            autoFocus
            autoComplete="off"
            spellCheck={false}
            placeholder="Filter by name or ticker"
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value);
              scroller.current?.scrollTo({ top: 0 });
            }}
            className="num w-full border-b-2 border-line bg-transparent pb-2 text-sm text-ink outline-none placeholder:text-muted focus:border-human focus-visible:outline-none"
          />
        </div>

        <div
          ref={scroller}
          onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
          className="scroll-light min-h-0 flex-1 overflow-y-auto"
        >
          {error ? (
            <p className="num px-5 py-4 text-xs text-bad">{error}</p>
          ) : !data ? (
            <p className="num px-5 py-4 text-xs text-muted">Loading SEC company list…</p>
          ) : (
            <>
              {!f &&
                data.groups.map((g) => (
                  <section key={g.title} aria-label={g.title}>
                    <h3 className="px-5 pt-4 pb-1 font-serif text-[16px] text-ink">{g.title}</h3>
                    {g.companies.map((c) =>
                      c.missing ? (
                        <p key={c.ticker} className="num border-b border-line px-5 py-3 text-[11px] text-muted">
                          {c.label} ({c.ticker}) — not in SEC&rsquo;s ticker file
                        </p>
                      ) : (
                        <button
                          key={c.ticker}
                          type="button"
                          onClick={() => pick({ ticker: c.ticker, name: c.name! })}
                          className="flex w-full items-center justify-between gap-3 border-b border-line px-5 py-2.5 text-left hover:bg-ink/5 focus-visible:bg-ink/8 focus-visible:outline-none"
                        >
                          <span className="min-w-0">
                            <span className="block truncate text-sm text-ink">{c.label}</span>
                            <span className="block truncate text-[11px] text-muted">{c.name}</span>
                          </span>
                          <span className="num shrink-0 text-[11px] text-muted">
                            <span className="text-ink">{c.ticker}</span>
                            {c.exchange && <span className="ml-2">{c.exchange}</span>}
                          </span>
                        </button>
                      ),
                    )}
                  </section>
                ))}

              <h3 className="px-5 pt-5 pb-1 font-serif text-[16px] text-muted">
                {f ? `${shown.length.toLocaleString("en-US")} matches` : `All SEC companies · ${rows.length.toLocaleString("en-US")}`}
              </h3>
              <div ref={listRef} role="list" className="relative" style={{ height: shown.length * ROW }}>
                {shown.slice(start, end).map((row, i) => (
                  <div key={row.cik} role="listitem" className="absolute inset-x-0" style={{ top: (start + i) * ROW, height: ROW }}>
                    <CompanyRow row={row} onPick={pick} />
                  </div>
                ))}
              </div>
              {f && shown.length === 0 && <p className="num px-5 py-4 text-xs text-muted">No company matches “{filter}”.</p>}
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
