// free signals: https://194-242-56-10.sslip.io/m/gh
"use client";

import { applicability } from "@/lib/finance/applicability";
import { useEffect, useRef, useState } from "react";
import {
  fetchCompany,
  fyLabel,
  searchCompanies,
  type CompanyLookup,
  type CompanySuggestion,
} from "@/lib/run";
import type { TenKFiling } from "@/lib/sec/parse";
import { noTenKMessage } from "@/lib/sec/noTenK";
import { fiscalYearEndMonth, matchRanges } from "@/lib/sec/search";
import { BrowsePanel, type PickedCompany } from "./BrowsePanel";

const MIN_CHARS = 2;

type Suggestions = { q: string; results: CompanySuggestion[] } | { q: string; error: string };
type CompanyResult = { ticker: string; data: CompanyLookup } | { ticker: string; error: string };

/** Text with the matched letters under the highlighter. */
function Highlighted({ text, query }: { text: string; query: string }) {
  const [range] = matchRanges(text, query);
  if (!range) return <>{text}</>;
  return (
    <>
      {text.slice(0, range[0])}
      <mark className="bg-human/70 text-inherit">{text.slice(range[0], range[1])}</mark>
      {text.slice(range[1])}
    </>
  );
}

/** SIC codes of the companies looked up in this tab (ticker → SIC): the suggestion list shows their badge. */
const KNOWN_SIC = new Map<string, string | null>();

export function TickerPalette({
  initial = "",
  onOpen,
}: {
  initial?: string;
  onOpen: (lookup: CompanyLookup, filing: TenKFiling) => void;
}) {
  const [query, setQuery] = useState(initial);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [suggestions, setSuggestions] = useState<Suggestions | null>(null);
  const [activeSuggestion, setActiveSuggestion] = useState(0);
  const [selected, setSelected] = useState<string | null>(initial || null);
  const [companyRes, setCompanyRes] = useState<CompanyResult | null>(null);
  const [activeFiling, setActiveFiling] = useState(0);
  const [browseOpen, setBrowseOpen] = useState(false);
  const browseButton = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const q = query.trim();

  // Autocomplete from 2 characters, debounced; the route caches SEC's list for 24 h.
  useEffect(() => {
    if (!suggestOpen || q.length < MIN_CHARS) return;
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      searchCompanies(q, ctrl.signal)
        .then((results) => setSuggestions({ q, results }))
        .catch((e: Error) => {
          if (e.name !== "AbortError") setSuggestions({ q, error: e.message });
        });
    }, 150);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q, suggestOpen]);

  // The chosen company's 10-K list, exactly as before (GET /api/sec/company).
  useEffect(() => {
    if (!selected) return;
    const ctrl = new AbortController();
    fetchCompany(selected, ctrl.signal)
      .then((data) => {
        KNOWN_SIC.set(data.ticker, data.sic ?? null);
        setCompanyRes({ ticker: selected, data });
      })
      .catch((e: Error) => {
        if (e.name !== "AbortError") setCompanyRes({ ticker: selected, error: e.message });
      });
    return () => ctrl.abort();
  }, [selected]);

  // The highlighted suggestion's SIC, looked up lazily (cached on the server), for its badge.
  const [, setSicTick] = useState(0);
  const highlighted = suggestOpen && suggestions?.q === q && "results" in suggestions ? suggestions.results[activeSuggestion]?.ticker : undefined;
  useEffect(() => {
    if (!highlighted || KNOWN_SIC.has(highlighted)) return;
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      fetchCompany(highlighted, ctrl.signal)
        .then((data) => {
          KNOWN_SIC.set(highlighted, data.sic ?? null);
          setSicTick((n) => n + 1);
        })
        .catch(() => {});
    }, 300);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [highlighted]);

  const current = suggestions?.q === q ? suggestions : null;
  const results = current && "results" in current ? current.results : [];
  const showSuggestions = suggestOpen && q.length >= MIN_CHARS;
  const company = companyRes && companyRes.ticker === selected ? companyRes : null;
  const filings = company && "data" in company ? company.data.filings : [];

  const choose = (pick: PickedCompany) => {
    setQuery(pick.name);
    setSuggestOpen(false);
    setSelected(pick.ticker);
    setActiveFiling(0);
  };

  const openFiling = (i: number) => {
    if (company && "data" in company && filings[i] && applicability(company.data.sic).kind !== "blocked") onOpen(company.data, filings[i]);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const inSuggestions = showSuggestions && results.length > 0;
    const list = inSuggestions ? results.length : filings.length;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!list) return;
      const step = e.key === "ArrowDown" ? 1 : -1;
      if (inSuggestions) setActiveSuggestion((a) => (a + step + list) % list);
      else setActiveFiling((a) => (a + step + list) % list);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (inSuggestions) choose(results[activeSuggestion]);
      else openFiling(activeFiling);
    } else if (e.key === "Escape") {
      if (showSuggestions) setSuggestOpen(false);
      else {
        setQuery("");
        setSelected(null);
      }
    }
  };

  const fyEnds = company && "data" in company ? fiscalYearEndMonth(company.data.fiscalYearEnd) : null;
  const activeId = showSuggestions
    ? results.length
      ? `sugg-${activeSuggestion}`
      : undefined
    : filings.length
      ? `filing-opt-${activeFiling}`
      : undefined;

  return (
    <div className="mx-auto max-w-xl py-6 md:py-14">
      <p className="font-serif text-lg text-muted">Open a filing</p>
      <label htmlFor="ticker" className="sr-only">
        Company name or ticker
      </label>

      <div className="relative mt-4">
        {/* The bottom rule is the focus indicator: yellow + an ink hairline when focused. */}
        <div className="flex items-center gap-3 border-b-2 border-ink/25 pb-2 transition-colors focus-within:border-human focus-within:shadow-[0_1px_0_var(--color-ink)]">
          <span aria-hidden="true" className="num text-muted">
            ⌕
          </span>
          <input
            ref={inputRef}
            id="ticker"
            autoFocus
            autoComplete="off"
            spellCheck={false}
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={showSuggestions && results.length > 0}
            aria-controls={showSuggestions ? "suggestion-list" : "filing-list"}
            aria-activedescendant={activeId}
            placeholder="Company name or ticker…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSuggestOpen(true);
              setActiveSuggestion(0);
              setSelected(null);
            }}
            onFocus={() => q.length >= MIN_CHARS && !selected && setSuggestOpen(true)}
            onBlur={() => setSuggestOpen(false)}
            onKeyDown={onKeyDown}
            className={`num w-full bg-transparent text-ink caret-ink ${
              // A chosen legal name can be long ("TAIWAN SEMICONDUCTOR …"): step the size down.
              query.length > 18 ? "text-[clamp(1.05rem,2.4vw,1.4rem)]" : "text-[clamp(1.4rem,4vw,2.25rem)]"
            } outline-none placeholder:text-ink/30 focus-visible:outline-none`}
          />
        </div>

        {showSuggestions && (current ? results.length > 0 || "error" in current : false) && (
          <ul
            id="suggestion-list"
            role="listbox"
            aria-label="Matching companies"
            className="absolute inset-x-0 top-full z-20 mt-1 rounded-sm bg-canvas py-1 ring-1 ring-ink/12"
          >
            {current && "error" in current ? (
              <li className="num px-3 py-2 text-xs text-bad">{current.error}</li>
            ) : (
              results.map((r, i) => (
                <li
                  key={r.cik}
                  id={`sugg-${i}`}
                  role="option"
                  aria-selected={i === activeSuggestion}
                  onMouseEnter={() => setActiveSuggestion(i)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    choose(r);
                  }}
                  className={`flex cursor-pointer items-baseline justify-between gap-3 px-3 py-2 ${
                    i === activeSuggestion ? "bg-surface" : ""
                  }`}
                >
                  <span className="min-w-0 truncate font-serif text-[17px]">
                    <Highlighted text={r.name} query={q} />
                  </span>
                  {(() => {
                    const fit = applicability(KNOWN_SIC.get(r.ticker));
                    return fit.kind === "operating" ? null : <span className={`shrink-0 rounded-full px-2 py-0.5 font-sans text-[11px] whitespace-nowrap ${fit.kind === "blocked" ? "bg-bad/15 text-bad" : "bg-human/50 text-ink"}`}>{fit.badge}</span>;
                  })()}
                  <span className="num shrink-0 text-[11px] text-muted">
                    {r.tickers.slice(0, 3).map((t, k) => (
                      <span key={t}>
                        {k > 0 && " · "}
                        <span className={k === 0 ? "text-ink" : ""}>
                          <Highlighted text={t} query={q} />
                        </span>
                      </span>
                    ))}
                    {r.exchange && <span className="ml-2">{r.exchange}</span>}
                  </span>
                </li>
              ))
            )}
          </ul>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
        <button
          ref={browseButton}
          type="button"
          onClick={() => setBrowseOpen(true)}
          aria-haspopup="dialog"
          className="text-sm text-ink underline decoration-human decoration-2 underline-offset-4"
        >
          Browse companies
        </button>
      </div>

      <div className="mt-8 min-h-24" aria-live="polite">
        {selected && !company ? (
          <p className="num text-xs text-muted">Loading 10-K filings for {selected} from EDGAR…</p>
        ) : company && "error" in company ? (
          <p className="num text-xs text-bad">{company.error}</p>
        ) : company && "data" in company ? (
          <>
            <p className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <span className="font-serif text-xl">{company.data.name}</span>
              <span className="num text-[11px] text-muted">
                {fyEnds && <>FY ends {fyEnds} · </>}CIK {company.data.cikPadded}
              </span>
            </p>
            {(() => {
              const fit = applicability(company.data.sic);
              return fit.kind === "operating" ? null : (
                <p data-applicability={fit.kind} className={`mt-3 border-l-2 pl-3 text-sm ${fit.kind === "blocked" ? "border-bad text-ink" : "border-human text-ink"}`}>
                  <span className={`mr-2 rounded-full px-2 py-0.5 text-[11px] font-medium ${fit.kind === "blocked" ? "bg-bad/15 text-bad" : "bg-human/50"}`}>{fit.badge}</span>
                  {fit.text}
                  {company.data.sicDescription && <span className="num ml-1 text-[11px] text-muted">(SIC {company.data.sic} · {company.data.sicDescription})</span>}
                </p>
              );
            })()}
            {company.data.relatedFrom && (
              <p data-related-note className="mt-3 border-l-2 border-human pl-3 text-sm text-ink">
                {company.data.ticker} now belongs to {company.data.relatedFrom.name} (CIK {company.data.relatedFrom.cikPadded}), which has
                not filed a 10-K yet. These are the 10-Ks of {company.data.name}, the related company with the same name that files them.
              </p>
            )}
            {applicability(company.data.sic).kind === "blocked" ? null : filings.length === 0 ? (
              <p className="mt-3 text-sm text-ink">
                {noTenKMessage({
                  name: company.data.name,
                  fiscalYearEnd: company.data.fiscalYearEnd,
                  forms: company.data.otherForms ?? [],
                })}
              </p>
            ) : (
              <>
                <ul
                  id="filing-list"
                  role="listbox"
                  aria-label={`10-K filings of ${company.data.name}`}
                  className="scroll-light mt-3 max-h-[min(22rem,40dvh)] overflow-y-auto border-t border-ink/10"
                >
                  {filings.map((f, i) => (
                    <li
                      key={f.accessionNumber}
                      id={`filing-opt-${i}`}
                      role="option"
                      aria-selected={i === activeFiling}
                      onMouseEnter={() => setActiveFiling(i)}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        openFiling(i);
                      }}
                      className={`num grid cursor-pointer grid-cols-[4.5rem_1fr] items-center gap-x-3 border-b border-ink/8 px-2 py-2 text-xs sm:grid-cols-[4.5rem_7.5rem_1fr_auto] ${
                        i === activeFiling ? "bg-human/45 text-ink" : "text-ink/80"
                      }`}
                    >
                      <span className="text-ink">{fyLabel(f)}</span>
                      <span className="text-muted">filed {f.filingDate}</span>
                      <span className="col-span-2 truncate text-muted sm:col-span-1">{f.accessionNumber}</span>
                      {f.isAmendment && <span className="text-[10px] text-muted">10-K/A</span>}
                    </li>
                  ))}
                </ul>
                <p className="num mt-3 text-[10px] text-muted">↑ ↓ to choose · Enter to open</p>
              </>
            )}
          </>
        ) : (
          <p className="num text-xs text-muted">Type a name or a ticker — e.g. Nvidia, Microsoft, AMD</p>
        )}
      </div>

      <BrowsePanel
        open={browseOpen}
        onClose={() => {
          setBrowseOpen(false);
          browseButton.current?.focus();
        }}
        onPick={(pick) => {
          setBrowseOpen(false);
          choose(pick);
          inputRef.current?.focus(); // ↑ ↓ + Enter then pick the 10-K
        }}
      />
    </div>
  );
}
