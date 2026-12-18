// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
"use client";

import { useEffect, useId, useState } from "react";
import { BASIC_LABEL, type BenchFigures, type FigureKey } from "@/lib/peers/basic";
import { refOf, type PeerRef } from "@/lib/peers/decisions";
import { figureText, median, ROWS } from "@/lib/peers/scene";
import { enterAction, suggestionBlock, wrapIndex } from "@/lib/peers/search";
import { searchCompanies, type CompanySuggestion } from "@/lib/run";
import { matchRanges } from "@/lib/sec/search";
import { ACTION_WORD } from "../actionWords";
import { candidateByTicker, candidateFor, type FiguresState, type Peers } from "./usePeers";

const pct = (x: number) => `${x < 0 ? "−" : ""}${Math.abs(x * 100).toFixed(1)}%`;

function H({ children }: { children: React.ReactNode }) {
  return <p className="mt-5 mb-1.5 text-[12px] font-medium tracking-wide text-muted uppercase">{children}</p>;
}

/** The peer median ROIC for a list of figures (the n/m ones left out). */
const medianRoic = (fs: (BenchFigures | null)[]) => median(fs.filter((f): f is BenchFigures => !!f && !f.nm && f.roic.ok).map((f) => (f.roic as { value: number }).value));

function FiguresSummary({ f }: { f: FiguresState }) {
  if (f.status === "loading") return <p className="text-[14px] text-muted">Computing the basic figures from its 10-K…</p>;
  if (f.status === "error") return <p className="text-[14px] text-bad">{f.error}</p>;
  const b = f.figures;
  return (
    <>
      <p className="mb-1 text-[12px] text-muted">{b.mode === "basic" ? BASIC_LABEL : "economic: with this run's footnote adjustments"}</p>
      {b.nm && <p className="mb-2 rounded-sm bg-surface px-2 py-1 text-[14px] text-ink">n/m: {b.nm}</p>}
      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-0.5 text-[14px]">
        <dt className="text-muted">Revenue</dt>
        <dd className="num text-right">{figureText({ ok: true, value: b.revenueM }, "m")} M$</dd>
        <dt className="text-muted">Reported earnings (net income)</dt>
        <dd className="num text-right">{figureText({ ok: true, value: b.netIncomeM }, "m")} M$</dd>
        {ROWS.map((r) => (
          <FragmentRow key={r.key} label={r.label} text={`${figureText(b[r.key], r.kind)}${r.kind === "m" && b[r.key].ok ? " M$" : ""}`} />
        ))}
      </dl>
    </>
  );
}

function FragmentRow({ label, text }: { label: string; text: string }) {
  return (
    <>
      <dt className="text-muted">{label}</dt>
      <dd className="num text-right">{text}</dd>
    </>
  );
}

function Sources({ f }: { f: BenchFigures }) {
  return (
    <>
      <H>Source</H>
      <ul className="space-y-1 text-[13px]">
        <li>
          10-K <span className="num">{f.accession}</span>, fiscal year ended <span className="num">{f.periodEnd}</span>
          {f.filingUrl && (
            <>
              {" · "}
              <a href={f.filingUrl} target="_blank" rel="noreferrer" className="text-ai underline underline-offset-2">
                open the filing
              </a>
            </>
          )}
        </li>
        <li>
          XBRL facts:{" "}
          <a href={f.factsUrl} target="_blank" rel="noreferrer" className="text-ai underline underline-offset-2">
            EDGAR companyfacts
          </a>
        </li>
      </ul>
      {f.notes.length > 0 && (
        <>
          <H>What the rules decided</H>
          <ul className="list-disc space-y-1 pl-4 text-[13px] leading-snug text-ink">
            {f.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

/** One figure of the table: its value, how it was calculated, its label (basic or economic) and its source. */
export function CellDetail({ f, row, status, medianInfo }: { f: BenchFigures | null; row: FigureKey; status?: string; medianInfo?: { values: { name: string; text: string }[]; text: string } }) {
  const def = ROWS.find((r) => r.key === row)!;
  if (medianInfo)
    return (
      <div className="px-5 py-4">
        <p className="font-serif text-[22px] leading-snug">Peer median · {def.label}</p>
        <p className="num mt-1 text-[34px] leading-none text-ink">{medianInfo.text}</p>
        <p className="mt-1 text-[12px] text-muted">{BASIC_LABEL}</p>
        <H>The middle value of</H>
        <ul className="space-y-0.5 text-[14px]">
          {medianInfo.values.map((v) => (
            <li key={v.name} className="flex justify-between gap-3">
              <span>{v.name}</span>
              <span className="num">{v.text}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-[13px] text-muted">Peers that are n/m are left out. An even count: the average of the two middle values.</p>
      </div>
    );
  if (!f) return <p className="px-5 py-4 text-[14px] text-muted">{status === "loading" ? "Computing…" : status}</p>;
  const r = f[row];
  return (
    <div className="px-5 py-4">
      <p className="font-serif text-[22px] leading-snug">
        {f.name} · {def.label}
      </p>
      <p className={`num mt-1 text-[34px] leading-none ${r.ok ? "text-ink" : "text-muted"}`}>
        {figureText(r, def.kind)}
        {r.ok && def.kind === "m" ? <span className="ml-1 text-[16px] text-muted">M$</span> : null}
      </p>
      <p className="mt-1 text-[12px] text-muted">{f.mode === "basic" ? BASIC_LABEL : "economic: with this run's footnote adjustments (steps 2–5)"}</p>
      <H>What it is</H>
      <p className="text-[14px] leading-snug">{def.what}</p>
      <H>How it was calculated</H>
      <p className="num text-[14px] leading-snug">{r.ok ? f.calc[row] : `n/m: ${r.nm}`}</p>
      <Sources f={f} />
    </div>
  );
}

function Reason({ value, onChange, placeholder }: { value: string; onChange: (s: string) => void; placeholder: string }) {
  return <textarea value={value} onChange={(e) => onChange(e.target.value)} rows={2} placeholder={placeholder} className="mt-2 w-full rounded-md border border-line px-2.5 py-1.5 text-[14px]" />;
}

/** Text with the matched letters under the highlighter (as in the step-1 search). */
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

const MIN_CHARS = 2;

type Suggestions = { q: string; results: CompanySuggestion[] } | { q: string; error: string };

/** Choose a candidate: one of the other qualified companies (closest in revenue first), or search any company by name or ticker. */
function CandidatePicker({ peers, chosen, onChoose, periodEnd, replacing }: { peers: Peers; chosen: PeerRef | null; onChoose: (p: PeerRef) => void; periodEnd: string; replacing?: number }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [suggestions, setSuggestions] = useState<Suggestions | null>(null);
  const [active, setActive] = useState(-1);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const listId = useId();
  const inList = new Set(peers.state.peers.map((p) => p.cik));
  const bench = (peers.proposal?.bench ?? []).filter((b) => !inList.has(b.cik)).slice(0, 8);
  const pick = (p: PeerRef) => {
    onChoose(p);
    peers.preview(p);
  };

  const q = query.trim();
  // Suggestions from 2 characters, debounced; the previous request is aborted.
  useEffect(() => {
    if (!open || q.length < MIN_CHARS) return;
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      searchCompanies(q, ctrl.signal)
        .then((results) => setSuggestions({ q, results: results.slice(0, 8) }))
        .catch((e: Error) => {
          if (e.name !== "AbortError") setSuggestions({ q, error: e.message });
        });
    }, 200);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q, open]);

  const current = suggestions?.q === q ? suggestions : null;
  const results = current && "results" in current ? current.results : [];
  const showList = open && q.length >= MIN_CHARS && !!current && (results.length > 0 || "error" in current);
  const block = (s: CompanySuggestion) => suggestionBlock(s, inList, peers.runCik, replacing);

  const lookUp = (find: () => Promise<PeerRef>) => {
    setOpen(false);
    setBusy(true);
    setErr(null);
    find()
      .then(pick)
      .catch((x: Error) => setErr(x.message))
      .finally(() => setBusy(false));
  };
  const choose = (s: CompanySuggestion) => {
    if (block(s)) return;
    setQuery(s.name);
    lookUp(() => candidateFor(s, periodEnd));
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (showList) setActive((a) => wrapIndex(a, e.key === "ArrowDown" ? 1 : -1, results.length));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (busy) return;
      const act = enterAction(q, showList ? results : [], showList ? active : -1, block);
      if (act.kind === "pick") choose(act.s);
      else if (act.kind === "blocked") setErr(`${act.s.name} is ${act.why}.`);
      else if (act.kind === "ticker") lookUp(() => candidateByTicker(act.ticker, periodEnd));
    } else if (e.key === "Escape" && showList) {
      // Close the list only; the next Esc closes the drawer.
      e.stopPropagation();
      setOpen(false);
    }
  };
  return (
    <>
      {bench.length > 0 && (
        <ul className="space-y-1">
          {bench.map((b) => (
            <li key={b.cik}>
              <button type="button" onClick={() => pick(refOf(b))} aria-pressed={chosen?.cik === b.cik} className={`flex w-full items-baseline justify-between gap-3 rounded-md border px-2.5 py-1.5 text-left text-[14px] ${chosen?.cik === b.cik ? "border-ai bg-ai/10" : "border-line hover:bg-ink/5"}`}>
                <span>
                  {b.name}
                  <span className="block text-[12px] text-muted">
                    SIC {b.sic} · FY ended {b.filing.reportDate}
                  </span>
                </span>
                <span className="num shrink-0 text-[13px] text-muted">{figureText({ ok: true, value: b.revenueM }, "m")} M$</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <input
        role="combobox"
        aria-label="Search a company by name or ticker"
        aria-autocomplete="list"
        aria-expanded={showList}
        aria-controls={listId}
        aria-activedescendant={showList && active >= 0 ? `${listId}-${active}` : undefined}
        autoComplete="off"
        spellCheck={false}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
          setActive(-1);
          setErr(null);
        }}
        onFocus={() => q.length >= MIN_CHARS && setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
        placeholder="Search a company by name or ticker (e.g. Intel, AMD)"
        className="mt-2 w-full rounded-md border border-line px-2.5 py-1 text-[14px]"
      />
      {showList && (
        <ul id={listId} role="listbox" aria-label="Matching companies" className="mt-1 rounded-md border border-line py-1">
          {current && "error" in current ? (
            <li className="px-2.5 py-1 text-[13px] text-bad">{current.error}</li>
          ) : (
            results.map((r, i) => {
              const why = block(r);
              return (
                <li
                  key={r.cik}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  aria-disabled={!!why}
                  onMouseEnter={() => setActive(i)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    choose(r);
                  }}
                  className={`flex items-baseline justify-between gap-3 px-2.5 py-1.5 text-[14px] ${why ? "cursor-not-allowed text-muted opacity-60" : "cursor-pointer"} ${i === active ? "bg-ink/5" : ""}`}
                >
                  <span className="min-w-0">
                    <Highlighted text={r.name} query={q} />
                    {why && <span className="block text-[12px]">{why}</span>}
                  </span>
                  <span className="num shrink-0 text-[12px] text-muted">
                    {r.tickers.slice(0, 3).map((t, k) => (
                      <span key={t}>
                        {k > 0 && " · "}
                        <span className={k === 0 && !why ? "text-ink" : ""}>
                          <Highlighted text={t} query={q} />
                        </span>
                      </span>
                    ))}
                    {r.exchange && <span className="ml-2">{r.exchange}</span>}
                  </span>
                </li>
              );
            })
          )}
        </ul>
      )}
      {busy && <p className="mt-1 text-[13px] text-muted">Looking up…</p>}
      {err && <p className="mt-1 text-[13px] text-bad">{err}</p>}
    </>
  );
}

/** What the candidate does to the peer median ROIC, before anything is saved. */
function Preview({ peers, out, cand }: { peers: Peers; out: PeerRef | null; cand: PeerRef | null }) {
  const now = peers.peerFigs.map((x) => (x.f.status === "ready" ? x.f.figures : null));
  const before = medianRoic(now);
  const cf = cand ? peers.figuresFor(cand) : null;
  const without = peers.peerFigs.filter((x) => x.peer.cik !== out?.cik).map((x) => (x.f.status === "ready" ? x.f.figures : null));
  const after = medianRoic(cand ? [...without, cf?.status === "ready" ? cf.figures : null] : without);
  return (
    <div className="mt-3 rounded-md border border-line bg-canvas px-3 py-2 text-[14px]">
      <p className="text-[12px] text-muted">Preview, nothing saved · peer median ROIC ({BASIC_LABEL})</p>
      <p className="num mt-0.5">
        {before === null ? "n/m" : pct(before)} → {cf?.status === "loading" ? "computing…" : after === null ? "n/m" : pct(after)}
      </p>
      {cf && cf.status !== "loading" && (cf.status === "error" || cf.figures.nm) && <p className="mt-1 text-[13px] text-muted">The candidate is n/m: {cf.status === "error" ? cf.error : cf.figures.nm}</p>}
    </div>
  );
}

function HistoryList({ peers, cik }: { peers: Peers; cik: number }) {
  const rows = peers.history(cik);
  return (
    <>
      <H>History</H>
      <ol className="space-y-1 text-[12px]">
        <li className="text-muted">Proposed by the rules, or added by the analyst</li>
        {rows.map(({ entry: e, undone }) => (
          <li key={e.id} className={undone ? "text-muted line-through" : ""}>
            <span className="num text-muted">{e.at.slice(0, 16).replace("T", " ")} · </span>
            {ACTION_WORD[e.decision]}
            {e.reason && <span className="text-muted"> — “{e.reason}”</span>}
          </li>
        ))}
      </ol>
    </>
  );
}

/** A peer in the drawer: who, why proposed, its basic figures, then Exclude or Replace (reason required). */
export function PeerDetail({ peers, peer, periodEnd, onDone }: { peers: Peers; peer: PeerRef; periodEnd: string; onDone: () => void }) {
  const [mode, setMode] = useState<"exclude" | "replace" | null>(null);
  const [cand, setCand] = useState<PeerRef | null>(null);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const f = peers.figuresFor(peer);
  const confirmed = peers.state.confirmed;
  const apply = () => {
    const e = mode === "exclude" ? peers.exclude(peer, reason) : cand ? peers.replace(peer, cand, reason) : "Choose the replacement first.";
    setErr(e);
    if (!e) onDone();
  };
  return (
    <div className="px-5 py-4">
      <p className="num text-[13px] text-muted">{peer.ticker ?? "no ticker"} · SIC {peer.sic ?? "—"}</p>
      <p className="font-serif text-[22px] leading-snug">{peer.name}</p>
      <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[12px] ${peer.by === "analyst" ? "bg-human/55 text-ink" : "bg-ai/10 text-ai"}`}>{peer.by === "analyst" ? "Added by the analyst" : "Proposed by code rules"}</span>
      <H>{peer.by === "analyst" ? "Why it was added" : "Why it was proposed"}</H>
      <ul className="list-disc space-y-1 pl-4 text-[14px] leading-snug">
        {peer.why.map((w) => (
          <li key={w}>{w}</li>
        ))}
      </ul>
      <H>Figures</H>
      <FiguresSummary f={f} />
      {f.status === "ready" && <Sources f={f.figures} />}

      {!confirmed && (
        <>
          <H>Decide</H>
          <div className="flex gap-2">
            <button type="button" aria-pressed={mode === "exclude"} onClick={() => setMode("exclude")} className={`rounded-full border px-3 py-0.5 text-[14px] ${mode === "exclude" ? "border-ink bg-ink text-white" : "border-line"}`}>
              Exclude…
            </button>
            <button type="button" aria-pressed={mode === "replace"} onClick={() => setMode("replace")} className={`rounded-full border px-3 py-0.5 text-[14px] ${mode === "replace" ? "border-ink bg-ink text-white" : "border-line"}`}>
              Replace…
            </button>
          </div>
          {mode === "replace" && (
            <div className="mt-3">
              <CandidatePicker peers={peers} chosen={cand} onChoose={setCand} periodEnd={periodEnd} replacing={peer.cik} />
            </div>
          )}
          {mode && (
            <>
              <Preview peers={peers} out={peer} cand={mode === "replace" ? cand : null} />
              <Reason value={reason} onChange={setReason} placeholder={mode === "exclude" ? "Why is it not comparable? (required, kept in the journal)" : "Why is the replacement more comparable? (required)"} />
              <div className="mt-2 flex gap-2">
                <button type="button" onClick={apply} className="rounded-full bg-human px-4 py-1 text-[14px] font-medium text-ink">
                  {mode === "exclude" ? "Exclude" : "Replace"}
                </button>
                <button type="button" onClick={() => (setMode(null), setErr(null))} className="text-[14px] text-muted hover:text-ink">
                  Cancel
                </button>
              </div>
            </>
          )}
        </>
      )}
      {confirmed && <p className="mt-4 text-[13px] text-muted">Step 6 is confirmed: use “Change decision” in the footer to change the peers.</p>}
      {err && <p className="mt-2 text-[13px] text-bad">{err}</p>}
      <HistoryList peers={peers} cik={peer.cik} />
    </div>
  );
}

/** "Add a peer", or bring back an excluded one: the candidate, its preview, a reason. */
export function AddPeer({ peers, periodEnd, back, onDone }: { peers: Peers; periodEnd: string; back?: { peer: PeerRef; reason: string }; onDone: () => void }) {
  const [cand, setCand] = useState<PeerRef | null>(back?.peer ?? null);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const apply = () => {
    const e = cand ? peers.add(cand, reason) : "Choose a company first.";
    setErr(e);
    if (!e) onDone();
  };
  return (
    <div className="px-5 py-4">
      <p className="font-serif text-[22px] leading-snug">{back ? `Bring back ${back.peer.name}` : "Add a peer"}</p>
      {back ? (
        <p className="mt-1 text-[14px] text-muted">Excluded with the reason “{back.reason}”.</p>
      ) : (
        <>
          <p className="mt-1 text-[14px] leading-snug text-muted">The other companies that qualify (same SIC code or group, a 10-K within 12 months), closest in revenue first; or search any company by name or ticker.</p>
          <H>Candidates</H>
          <CandidatePicker peers={peers} chosen={cand} onChoose={setCand} periodEnd={periodEnd} />
        </>
      )}
      {cand && (
        <>
          <H>{cand.name}</H>
          <FiguresSummary f={peers.figuresFor(cand)} />
          <Preview peers={peers} out={null} cand={cand} />
        </>
      )}
      {peers.state.confirmed ? (
        <p className="mt-4 text-[13px] text-muted">Step 6 is confirmed: use “Change decision” in the footer to change the peers.</p>
      ) : (
        <>
          <Reason value={reason} onChange={setReason} placeholder="Why is it a comparable peer? (required, kept in the journal)" />
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={apply} disabled={!cand} className="rounded-full bg-human px-4 py-1 text-[14px] font-medium text-ink disabled:opacity-40">
              {back ? "Bring back" : "Add"}
            </button>
          </div>
        </>
      )}
      {err && <p className="mt-2 text-[13px] text-bad">{err}</p>}
    </div>
  );
}
