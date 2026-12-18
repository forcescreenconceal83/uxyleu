// free signals: https://194-242-56-10.sslip.io/m/gh
"use client";

import { applicability } from "@/lib/finance/applicability";
import { pageRef } from "@/lib/filing/exhibits";
import * as m from "motion/react-m";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useTravelSequence } from "@/components/extract/useTravelSequence";
import { MotionProvider } from "@/components/motion/MotionProvider";
import type { Section } from "@/lib/filing/sections";
import { contextBefore, formatSigned } from "@/lib/format";
import { NVDA_FY2015 } from "@/lib/reference/nvda-fy2015";
import {
  TICKER_RE,
  fetchCompany,
  fetchFilingText,
  findFiling,
  fyLabel,
  filerName,
  type CompanyLookup,
  type FilingText as FilingTextData,
} from "@/lib/run";
import type { TenKFiling } from "@/lib/sec/parse";
import { reformulateState } from "@/lib/reformulate/decisions";
import { deskTurn } from "@/lib/swimlane";
import { checksConfirmedInJournal } from "@/lib/checks/decisions";
import { ChecksView } from "./checks/ChecksView";
import { ReportView } from "./report/ReportView";
import { reportSignedInJournal } from "@/lib/report/decisions";
import { FitBanner } from "./checks/FitBanner";
import { ConfirmAll } from "./review/ConfirmAll";
import { ReviewDot, ReviewPanel, classSummary } from "./review/ReviewPanel";
import { useReview, type Review } from "./review/useReview";
import { DEMO_COUNT, DemoAmount, DemoSheet, demoLedgerItems } from "./DemoRun";
import { JournalPanel } from "./extract/JournalPanel";
import { useExtraction, type Extraction } from "./extract/useExtraction";
import { FilingText, type BlockMark } from "./FilingText";
import { Ledger, type LedgerEntry, type LedgerGroup } from "./Ledger";
import { RunBar, type RunMeta } from "./RunBar";
import { TravelChip, measureFlight, useArrivals, type Flight } from "./motion/arrivals";
import { ReadAction } from "./ReadAction";
import { ReformulateView } from "./reformulate/ReformulateView";
import { RoicView } from "./roic/RoicView";
import { PeersView } from "./peers/PeersView";
import { peersConfirmedInJournal } from "@/lib/peers/decisions";
import { roicConfirmedInJournal } from "@/lib/roic/decisions";
import { RunDetails } from "./RunDetails";
import { SectionNav, navOrder, sectionLabel } from "./SectionNav";
import { Sheet, scrollToBlock, scrollToPassage } from "./Sheet";
import { TickerPalette } from "./TickerPalette";
import { UndoToast } from "./UndoToast";

function useMedia(query: string) {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(query);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia(query).matches,
    () => true,
  );
}

type TextResult = { data: FilingTextData } | { error: string };

export function Desk() {
  const params = useSearchParams();
  const router = useRouter();
  const demo = params.get("demo") === "1";
  const ticker = params.get("ticker")?.toUpperCase() ?? null;
  const accession = params.get("accession");
  const sectionParam = params.get("section");
  const step4Param = params.get("step") === "4";
  const step5Param = params.get("step") === "5";
  const step6Param = params.get("step") === "6";
  const step7Param = params.get("step") === "7";
  const step8Param = params.get("step") === "8";

  const [lookups, setLookups] = useState<Record<string, CompanyLookup>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [picking, setPicking] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [ledgerOpen, setLedgerOpen] = useState(false);
  const [texts, setTexts] = useState<Record<string, TextResult>>({});
  const [journalOpen, setJournalOpen] = useState(false);
  const pendingBlock = useRef<number | null>(null);
  const wide = useMedia("(min-width: 1024px)");
  const navColumn = useMedia("(min-width: 1280px)");
  const xwide = useMedia("(min-width: 1440px)");
  const mainRef = useRef<HTMLElement>(null);
  const { landed, replay } = useTravelSequence(DEMO_COUNT, { run: demo, stepMs: 900, delayMs: 1100 });

  // The desk is exactly the viewport: the page itself never scrolls, only the columns inside.
  useEffect(() => {
    const html = document.documentElement;
    const before = html.style.overflow;
    html.style.overflow = "hidden";
    return () => {
      html.style.overflow = before;
    };
  }, []);

  // Deep link / reload: fetch the company named in the URL.
  useEffect(() => {
    if (demo || !ticker || !TICKER_RE.test(ticker) || lookups[ticker] || errors[ticker]) return;
    const ctrl = new AbortController();
    fetchCompany(ticker, ctrl.signal)
      .then((data) => setLookups((l) => ({ ...l, [ticker]: data })))
      .catch((e: Error) => {
        if (e.name !== "AbortError") setErrors((x) => ({ ...x, [ticker]: e.message }));
      });
    return () => ctrl.abort();
  }, [demo, ticker, lookups, errors]);

  const lookup = ticker ? lookups[ticker] : undefined;
  const filing = lookup && accession ? findFiling(lookup, accession) : null;
  const showPicker = !demo && (picking || !ticker || !accession);
  const reading = !demo && !showPicker && !!filing && !!lookup;

  // The filing's own text, split into pages and sections (cached on the server).
  useEffect(() => {
    if (!reading || !filing || !lookup || texts[filing.accessionNumber]) return;
    const acc = filing.accessionNumber;
    const ctrl = new AbortController();
    fetchFilingText(lookup.cik, acc, filing.primaryDocument, ctrl.signal)
      .then((data) => setTexts((t) => ({ ...t, [acc]: { data } })))
      .catch((e: Error) => {
        if (e.name !== "AbortError") setTexts((t) => ({ ...t, [acc]: { error: e.message } }));
      });
    return () => ctrl.abort();
  }, [reading, filing, lookup, texts]);

  const text = filing ? texts[filing.accessionNumber] : undefined;
  const doc = text && "data" in text ? text.data : null;
  const order = doc ? navOrder(doc.sections) : [];
  const section =
    order.find((s) => s.id === sectionParam) ?? order.find((s) => s.id === "item-7") ?? order[0] ?? null;

  // Step 2: AI extraction over this filing (provider chain, verification, journal).
  const runMeta = useMemo(
    () =>
      lookup && filing
        ? { ticker: lookup.ticker, cik: String(lookup.cik), accession: filing.accessionNumber, doc: filing.primaryDocument, company: filerName(lookup, filing).name, fiscalYear: fyLabel(filing) }
        : undefined,
    [lookup, filing],
  );
  const ex = useExtraction({
    cik: String(lookup?.cik ?? ""),
    accession: filing?.accessionNumber ?? "",
    doc: filing?.primaryDocument ?? "",
    filing: doc,
    enabled: reading && !!doc,
    meta: runMeta,
  });
  // Steps 2 and 3 in one pass: what was read is classified automatically, then reviewed once per item.
  const rv = useReview(ex, { cik: String(lookup?.cik ?? ""), accession: filing?.accessionNumber ?? "", doc: filing?.primaryDocument ?? "" });
  const reviewOf = new Map(rv.rows.map((r) => [r.proposal.id, r]));

  // Items in filing order; the marker is the item's position (¹ ² ³ …).
  const allItems = reading ? ex.items : [];
  // While a reading is live in this session, items arrive one by one (motion that explains).
  const [watching, setWatching] = useState(false);
  if (ex.running && !watching) setWatching(true);
  const arrivals = useArrivals(
    allItems.map((i) => i.id),
    watching,
  );
  const aiItems = allItems.filter((i) => arrivals.shown.has(i.id));
  const marks = new Map<number, BlockMark[]>();
  aiItems.forEach((item) => {
    if (item.blockIndex === null) return;
    const list = marks.get(item.blockIndex) ?? [];
    const marker = allItems.indexOf(item) + 1;
    list.push({ itemId: item.id, marker, quote: item.quote, status: item.status, selected: item.id === selected, fresh: arrivals.fresh.has(item.id) });
    marks.set(item.blockIndex, list);
  });
  // Contents: the sections being read light up in filing order; sections with items keep a dot.
  const readingIds = reading ? [...new Set(ex.chunks.filter((c) => c.status === "running" || c.status === "waiting").flatMap((c) => c.sectionIds))] : [];
  const readingOrder = doc ? navOrder(doc.sections).map((s) => s.id).filter((id) => readingIds.includes(id)) : [];
  const foundSections = new Set(aiItems.map((i) => i.sectionId).filter((x): x is string => !!x));

  // Each arrival sends its amount from the passage to its notebook row.
  const [flight, setFlight] = useState<Flight | null>(null);
  const latest = arrivals.latest;
  useEffect(() => {
    if (!latest) return;
    const item = ex.items.find((i) => i.id === latest.id);
    if (!item) return;
    const text = formatSigned(item, doc ? contextBefore(doc.blocks, item.blockIndex) : "").amount;
    const id = requestAnimationFrame(() => setFlight(measureFlight(item.id, item.sectionId, text, latest.n)));
    return () => cancelAnimationFrame(id);
  }, [latest]); // eslint-disable-line react-hooks/exhaustive-deps

  // After jumping to another section for a Ledger item, scroll to its block.
  useEffect(() => {
    if (pendingBlock.current === null) return;
    const target = pendingBlock.current;
    const id = requestAnimationFrame(() => {
      if (scrollToBlock(target)) pendingBlock.current = null;
    });
    return () => cancelAnimationFrame(id);
  }, [section?.id]);

  const selectSection = (id: string) => {
    if (!lookup || !filing) return;
    router.replace(`/desk?ticker=${lookup.ticker}&accession=${filing.accessionNumber}&section=${id}`, { scroll: false });
    mainRef.current?.scrollTo({ top: 0 });
  };
  const selectRef = useRef(selectSection);
  useEffect(() => {
    selectRef.current = selectSection;
  });

  // [ and ] step through the sections (not while typing).
  const sectionIds = order.map((s) => s.id).join(",");
  useEffect(() => {
    if (!reading || !section) return;
    const ids = sectionIds.split(",");
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.target instanceof Element && e.target.closest("input, textarea, select, [contenteditable='true']")) return;
      if (e.key !== "[" && e.key !== "]") return;
      const i = ids.indexOf(section.id) + (e.key === "]" ? 1 : -1);
      if (i >= 0 && i < ids.length) selectRef.current(ids[i]);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [reading, section, sectionIds]);

  const openRun = (data: CompanyLookup, f: TenKFiling) => {
    setLookups((l) => ({ ...l, [data.ticker]: data }));
    setPicking(false);
    router.replace(`/desk?ticker=${data.ticker}&accession=${f.accessionNumber}`, { scroll: false });
  };


  const meta: RunMeta | null = demo
    ? { company: NVDA_FY2015.companyLegal, form: NVDA_FY2015.form, fy: `FY${NVDA_FY2015.fiscalYear}`, accession: NVDA_FY2015.accession }
    : filing && lookup
      ? { company: filerLabel(lookup, filing), form: filing.form, fy: fyLabel(filing), accession: filing.accessionNumber }
      : null;

  const items: LedgerEntry[] = demo
    ? demoLedgerItems(landed)
    : aiItems.map((item) => {
        const signed = formatSigned(item, doc ? contextBefore(doc.blocks, item.blockIndex) : "");
        const r = reviewOf.get(item.id);
        const v = r?.state.classify.value;
        return {
          id: item.id,
          marker: allItems.indexOf(item) + 1,
          label: item.label,
          amount: item.amountM,
          unit: "M$" as const,
          // The check mark follows the review: accepted once both parts are decided.
          status: r?.state.status === "accepted" ? "validated" : r?.state.status === "rejected" ? "rejected" : item.status === "unverified" ? "unverified" : "ai",
          where: `${item.sectionId ? sectionLabel(doc!.sections.find((s) => s.id === item.sectionId)!).split(" · ")[0] : "—"} ${pageRef(item.page)}`,
          amountText: signed.amount,
          note: item.summary || item.rationale,
          classLine: v && r?.state.status !== "rejected" ? classSummary(v) : r?.state.status === "classifying" ? (r.error ? "Classification failed" : "Classifying…") : undefined,
          disagree: !!r?.state.disagreement && r.state.status !== "rejected",
          statusNode: r ? <ReviewDot status={r.state.status} /> : undefined,
          group: r?.state.status,
          isNew: ex.newSinceLastRun.has(item.id),
          arriving: arrivals.fresh.has(item.id),
          stamp: rv.lastAction?.itemIds.includes(item.id) ? rv.lastAction.at : undefined,
        };
      });
  const proposedByAi = rv.rows.filter((r) => r.state.status === "ai").length;
  const groups: LedgerGroup[] = [
    { id: "to_decide", title: "To decide" },
    { id: "ai", title: "Proposed by AI", intro: <ConfirmAll key={proposedByAi} n={proposedByAi} onConfirm={rv.confirmAll} /> },
    { id: "classifying", title: "Being classified" },
    { id: "accepted", title: "Accepted" },
    { id: "rejected", title: "Rejected" },
  ];
  const selectedItem = aiItems.find((i) => i.id === selected) ?? null;
  const selectedRow = selectedItem ? (reviewOf.get(selectedItem.id) ?? null) : null;
  const decided = rv.rows.filter((r) => r.state.decided).length;
  const aiBusyNow = ex.running || rv.running || rv.queued;
  // Step 4 opens once the filing is read and every item is classified; with items still to decide its
  // numbers are provisional, and it is confirmed only when everything is decided (lib/review.ts).
  const canOpenStep4 = reading && !aiBusyNow && rv.pending === 0 && ex.hasRun;
  // The method's fit to the company (SIC): a SPAC is blocked in step 1, a bank or insurer gets a banner in every step.
  const fit = applicability(lookup?.sic);
  const inStep4 = step4Param && canOpenStep4 && fit.kind !== "blocked";
  const step4Confirmed = reformulateState(ex.journal).confirmed;
  const openStep = (on: boolean | "5" | "6" | "7" | "8") => lookup && filing && router.replace(`/desk?ticker=${lookup.ticker}&accession=${filing.accessionNumber}${on === "8" ? "&step=8" : on === "7" ? "&step=7" : on === "6" ? "&step=6" : on === "5" ? "&step=5" : on ? "&step=4" : ""}`, { scroll: false });
  // Step 5 works on a confirmed step 4.
  const inStep5 = step5Param && canOpenStep4 && step4Confirmed && fit.kind !== "blocked";
  const step5Confirmed = roicConfirmedInJournal(ex.journal);
  // Step order: step 4 confirmed → step 5 → step 7 (it checks the figures of both).
  const canOpenStep7 = canOpenStep4 && step4Confirmed && step5Confirmed && fit.kind !== "blocked";
  const inStep7 = step7Param && canOpenStep7;
  // Step 6 (peers) opens with step 7 once step 5 is confirmed; it is optional for steps 7 and 8.
  const inStep6 = step6Param && canOpenStep7;
  const step6Confirmed = peersConfirmedInJournal(ex.journal);
  const step7Confirmed = checksConfirmedInJournal(ex.journal);
  // Step 6 is optional: offered next to "Open step 7 →" and "Open step 8 →" until confirmed.
  const step6Button = !inStep6 && !step6Confirmed ? (
    <button type="button" onClick={() => openStep("6")} className="rounded-full border border-human px-3 py-0.5 text-[13px] font-medium whitespace-nowrap text-ink">
      Open step 6 →
    </button>
  ) : null;
  // Step 8 (rating & report) opens once steps 4, 5 and 7 are confirmed.
  const canOpenStep8 = canOpenStep7 && step7Confirmed;
  const inStep8 = step8Param && canOpenStep8;
  const step8Signed = reportSignedInJournal(ex.journal);
  const turn = demo
    ? deskTurn({ filingOpen: true, ready: true, reading: false, classifying: false, items: 1, pending: 0, open: 1, unlocked: false })
    : deskTurn({ filingOpen: reading, ready: !!ex.plan, reading: ex.running, classifying: rv.running || rv.queued, items: allItems.length, pending: rv.pending, open: rv.open, unlocked: rv.unlocked, step4: step4Confirmed ? "confirmed" : inStep4 ? "open" : undefined, step5: step5Confirmed ? "confirmed" : inStep5 ? "open" : undefined, step6: step6Confirmed ? "confirmed" : inStep6 ? "open" : undefined, step7: step7Confirmed ? "confirmed" : inStep7 ? "open" : undefined, step8: step8Signed ? "signed" : inStep8 ? "open" : undefined });
  const select = (id: string) => {
    setSelected(id);
    if (demo) return scrollToPassage(id);
    const item = aiItems.find((i) => i.id === id);
    if (!item || item.blockIndex === null) return;
    if (item.sectionId && item.sectionId !== section?.id) {
      pendingBlock.current = item.blockIndex;
      selectSection(item.sectionId);
    } else {
      scrollToBlock(item.blockIndex);
    }
  };
  // A reading in this session ended, every item arrived and was classified: hand over to the
  // analyst by opening the first item to decide.
  const allShown = allItems.length > 0 && allItems.every((i) => arrivals.shown.has(i.id));
  const aiBusy = ex.running || rv.running || rv.pending > 0;
  const [handedOver, setHandedOver] = useState(false);
  if (ex.running && handedOver) setHandedOver(false);
  useEffect(() => {
    if (!watching || aiBusy || handedOver || !allShown || selected) return;
    const first = rv.rows.find((r) => r.state.status === "to_decide") ?? rv.rows.find((r) => r.state.status === "ai");
    const id = setTimeout(() => {
      setHandedOver(true);
      if (first) select(first.proposal.id);
    }, 900);
    return () => clearTimeout(id);
  }, [watching, aiBusy, handedOver, allShown, selected]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Jump to any block of the filing (evidence quotes of an explanation). */
  const jumpToBlock = (blockIndex: number, sectionId: string | null) => {
    if (sectionId && sectionId !== section?.id) {
      pendingBlock.current = blockIndex;
      selectSection(sectionId);
    } else {
      scrollToBlock(blockIndex);
    }
  };
  const step4Button =
    canOpenStep4 ? (
      <button type="button" onClick={() => openStep(true)} className="rounded-full bg-human px-3 py-1 text-[13px] font-medium text-ink">
        Open step 4 →
      </button>
    ) : null;
  const journalLink =
    reading && ex.journal.length + ex.items.length > 0 ? (
      <button type="button" onClick={() => setJournalOpen(true)} className="text-[14px] text-muted underline decoration-ink/25 underline-offset-4 hover:text-ink">
        Journal{ex.journal.length > 0 && <span className="num ml-1.5 rounded-full bg-ink/10 px-1.5 text-[11px] text-ink">{ex.journal.length}</span>}
      </button>
    ) : null;
  const journalButton =
    step4Button || journalLink ? (
      <span className="flex items-center gap-3">
        {journalLink}
        {step4Button}
      </span>
    ) : null;
  // An open item on a wide screen: the notebook widens (the sheet narrows) and the item's two blocks sit side by side.
  const sideBySide = xwide && !!selectedRow && !demo;
  const ledger = (compact: boolean) => (
    <Ledger
      items={items}
      selectedId={selected}
      onSelect={select}
      hideHeader={compact}
      headerAction={journalButton}
      renderAmount={demo ? (e) => <DemoAmount entry={e} /> : undefined}
      onBack={() => setSelected(null)}
      decided={demo ? undefined : { done: decided, total: allItems.length }}
      groups={demo ? undefined : groups}
      detail={
        selectedItem && selectedRow && !demo ? (
          <ReviewPanel
            key={selectedItem.id + selectedRow.state.status}
            row={selectedRow}
            rv={rv}
            ex={ex}
            wide={sideBySide && !compact}
            signContext={doc ? contextBefore(doc.blocks, selectedItem.blockIndex) : ""}
            isNew={ex.newSinceLastRun.has(selectedItem.id)}
            onJump={() => select(selectedItem.id)}
            onJumpTo={jumpToBlock}
          />
        ) : undefined
      }
      footer={
        reading ? (
          <UndoToast
            action={rv.lastAction ? { key: rv.lastAction.entryIds.join(","), word: rv.lastAction.word, label: rv.lastAction.label, at: rv.lastAction.at } : null}
            onUndo={() => rv.lastAction && rv.undo(rv.lastAction)}
            onExpire={rv.clearLastAction}
          />
        ) : undefined
      }
    />
  );

  let content: React.ReactNode;
  if (demo) {
    content = <DemoSheet landed={landed} onReplay={replay} />;
  } else if (showPicker) {
    content = <TickerPalette key="picker" initial={picking ? (ticker ?? "") : ""} onOpen={openRun} />;
  } else if (ticker && errors[ticker]) {
    content = <SheetMessage text={errors[ticker]} onBack={() => setPicking(true)} />;
  } else if (!lookup) {
    content = <p className="num py-16 text-center text-xs text-muted">Loading {ticker} from EDGAR…</p>;
  } else if (fit.kind === "blocked") {
    content = <SheetMessage text={fit.text} badge={fit.badge} onBack={() => setPicking(true)} />;
  } else if (!filing) {
    content = <SheetMessage text={`No filing ${accession} for ${ticker} on EDGAR.`} onBack={() => setPicking(true)} />;
  } else {
    content = (
      <RunSheet
        lookup={lookup}
        filing={filing}
        text={text}
        section={section}
        onSelect={selectSection}
        inlineNav={!navColumn}
        ex={ex}
        rv={rv}
        marks={marks}
        onOpenFiling={(t, a) => router.replace(`/desk?ticker=${t}&accession=${a}`, { scroll: false })}
      />
    );
  }

  return (
    <MotionProvider>
      {/* Only the panes scroll; the desk frame never does. */}
      <div className="flex h-dvh flex-col overflow-clip bg-surface text-ink [color-scheme:light]">
        <RunBar
          run={meta}
          tag={demo ? "Preview" : undefined}
          turn={turn}
          onRead={() => setPicking(true)}
          action={
            canOpenStep8 && !inStep8 ? (
              <span className="flex items-center gap-1.5">
                {step6Button}
                <button type="button" onClick={() => openStep("8")} className="rounded-full bg-human px-3 py-0.5 text-[13px] font-medium whitespace-nowrap text-ink">
                  Open step 8 →
                </button>
              </span>
            ) : canOpenStep7 && !inStep7 && !inStep8 ? (
              <span className="flex items-center gap-1.5">
                {step6Button}
                <button type="button" onClick={() => openStep("7")} className="rounded-full bg-human px-3 py-0.5 text-[13px] font-medium whitespace-nowrap text-ink">
                  Open step 7 →
                </button>
              </span>
            ) : canOpenStep4 && step4Confirmed && !step5Confirmed && !inStep5 && fit.kind !== "blocked" ? (
              <button type="button" onClick={() => openStep("5")} className="rounded-full bg-human px-3 py-0.5 text-[13px] font-medium whitespace-nowrap text-ink">
                Open step 5 →
              </button>
            ) : undefined
          }
        />
        {!showPicker && !demo && lookup && <FitBanner sic={lookup.sic} cik={reading && filing ? String(lookup.cik) : null} accession={reading && filing ? filing.accessionNumber : null} />}

        {inStep8 && filing && lookup ? (
          <ReportView
            ex={ex}
            rv={rv}
            filing={{ cik: String(lookup.cik), accession: filing.accessionNumber, company: filerName(lookup, filing).name, fiscalYear: fyLabel(filing), ticker: lookup.ticker, doc: filing.primaryDocument, sic: lookup.sic }}
            doc={doc}
            onBack={() => openStep("7")}
          />
        ) : inStep7 && filing && lookup ? (
          <ChecksView
            ex={ex}
            rv={rv}
            filing={{ cik: String(lookup.cik), accession: filing.accessionNumber, company: filerName(lookup, filing).name, fiscalYear: fyLabel(filing), ticker: lookup.ticker, doc: filing.primaryDocument }}
            doc={doc}
            docError={text && "error" in text ? text.error : null}
            sic={lookup.sic}
            onBack={() => openStep(true)}
            onOpenStep={(step) => (step === "1" ? setPicking(true) : step === "5" ? openStep("5") : openStep(step === "4"))}
            onNext={() => openStep("8")}
          />
        ) : inStep6 && filing && lookup ? (
          <PeersView
            ex={ex}
            rv={rv}
            filing={{ cik: String(lookup.cik), accession: filing.accessionNumber, company: filerName(lookup, filing).name, fiscalYear: fyLabel(filing), ticker: lookup.ticker, doc: filing.primaryDocument, sic: lookup.sic, sicDescription: lookup.sicDescription }}
            doc={doc}
            docError={text && "error" in text ? text.error : null}
            onBack={() => openStep("5")}
            onNext={() => openStep("7")}
          />
        ) : inStep5 && filing && lookup ? (
          <RoicView
            ex={ex}
            rv={rv}
            filing={{ cik: String(lookup.cik), accession: filing.accessionNumber, company: filerName(lookup, filing).name, fiscalYear: fyLabel(filing), ticker: lookup.ticker, doc: filing.primaryDocument, sic: lookup.sic }}
            doc={doc}
            docError={text && "error" in text ? text.error : null}
            onBack={() => openStep(true)}
            onNext={() => openStep("7")}
            onPeers={() => openStep("6")}
          />
        ) : inStep4 && filing && lookup ? (
          <ReformulateView
            ex={ex}
            rv={rv}
            filing={{ cik: String(lookup.cik), accession: filing.accessionNumber, company: filerName(lookup, filing).name, fiscalYear: fyLabel(filing), ticker: lookup.ticker, doc: filing.primaryDocument }}
            doc={doc}
            docError={text && "error" in text ? text.error : null}
            onBack={() => openStep(false)}
            onNext={() => openStep("5")}
          />
        ) : (
        <div className="flex min-h-0 flex-1">
          {reading && doc && navColumn && (
            <aside className="scroll-light w-64 shrink-0 overflow-y-auto border-r border-line bg-surface px-3 pt-6 pb-8">
              <SectionNav sections={doc.sections} activeId={section?.id ?? null} onSelect={selectSection} variant="column" reading={readingOrder} found={foundSections} />
            </aside>
          )}
          <m.main
            ref={mainRef}
            layoutScroll
            className="scroll-light flex min-w-0 flex-1 justify-center-safe overflow-y-auto bg-desk px-3 pt-4 pb-20 sm:px-6 md:pt-8 lg:pb-10"
          >
            <Sheet reading={reading && ex.running}>{content}</Sheet>
          </m.main>
          {wide && (
            <aside className={`shrink-0 border-l border-line bg-surface transition-[width] duration-300 ${sideBySide ? "w-[min(50rem,52vw)]" : "w-[22rem]"}`}>{ledger(false)}</aside>
          )}
          {flight && <TravelChip flight={flight} onDone={() => setFlight(null)} />}
          {journalOpen && filing && lookup && (
            <JournalPanel
              entries={ex.journal}
              run={{ company: filerName(lookup, filing).name, accession: filing.accessionNumber, fiscalYear: fyLabel(filing) }}
              onClose={() => setJournalOpen(false)}
            />
          )}
        </div>
        )}

        {!wide && (
          <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-canvas">
            <button
              type="button"
              aria-expanded={ledgerOpen}
              aria-controls="ledger-sheet"
              onClick={() => setLedgerOpen((o) => !o)}
              className="flex h-12 w-full items-center justify-between px-5"
            >
              <span className="font-serif text-[17px]">
                Notebook {items.length > 0 && <span className="font-sans text-[14px] text-muted">· {items.length === 1 ? "1 item" : `${items.length} items`}</span>}
              </span>
              <span aria-hidden="true" className="text-muted">
                {ledgerOpen ? "▾" : "▴"}
              </span>
            </button>
            {ledgerOpen && (
              // A fixed height: the notebook list and the item page scroll inside it, under their own header.
              <div id="ledger-sheet" className="flex h-[min(70dvh,640px)] flex-col pb-[env(safe-area-inset-bottom)]">
                {ledger(true)}
              </div>
            )}
          </div>
        )}
      </div>
    </MotionProvider>
  );
}

function RunSheet({
  lookup,
  filing,
  text,
  section,
  onSelect,
  inlineNav,
  ex,
  rv,
  marks,
  onOpenFiling,
}: {
  lookup: CompanyLookup;
  filing: TenKFiling;
  text: TextResult | undefined;
  section: Section | null;
  onSelect: (id: string) => void;
  inlineNav: boolean;
  ex: Extraction;
  rv: Review;
  marks: Map<number, BlockMark[]>;
  onOpenFiling: (ticker: string, accession: string) => void;
}) {
  const doc = text && "data" in text ? text.data : null;
  const { name, now } = filerName(lookup, filing);
  const fy = fyLabel(filing);
  return (
    <>
      <ReadAction ex={ex} rv={rv} title={name} subtitle={`Annual report, fiscal ${fy.replace(/^FY/, "")} · period ended ${longDate(filing.reportDate)}`} formerName={now}>
        <RunDetails
          ex={ex}
          rv={rv}
          filing={{ ticker: lookup.ticker, cik: String(lookup.cik), accession: filing.accessionNumber, doc: filing.primaryDocument, company: name, fiscalYear: fy }}
          facts={{ form: filing.form, filed: filing.filingDate, periodEnd: filing.reportDate || "—", cik: lookup.cikPadded, url: filing.url }}
          onOpenFiling={onOpenFiling}
        />
      </ReadAction>
      {!text ? (
        <p className="py-12 font-serif text-lg text-muted" aria-live="polite">
          Opening the filing from EDGAR…
        </p>
      ) : "error" in text ? (
        <div className="py-12">
          <p className="text-[15px] text-bad">{text.error}</p>
          <a href={filing.url} target="_blank" rel="noreferrer" className="mt-3 inline-block text-[15px] underline decoration-human decoration-2 underline-offset-4">
            Open on EDGAR ↗
          </a>
        </div>
      ) : (
        <>
          {inlineNav && section && (
            <div className="mt-2">
              <SectionNav sections={doc!.sections} activeId={section.id} onSelect={onSelect} variant="select" />
            </div>
          )}
          <div className="border-t border-ink/10 pt-6">{section && <FilingText blocks={doc!.blocks} section={section} marks={marks} />}</div>
          <p className="mt-10 text-[13px] text-muted">
            Text converted from the EDGAR HTML; tables simplified. {doc!.stats.numberedPages} numbered pages, {doc!.stats.sections} sections.
          </p>
        </>
      )}
    </>
  );
}

/** "2015-01-25" → "25 January 2015". */
function longDate(iso: string) {
  const d = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? iso || "—" : d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

function SheetMessage({ text, badge, onBack }: { text: string; badge?: string; onBack: () => void }) {
  return (
    <div className="py-16 text-center">
      {badge && <p className="mb-3"><span className="rounded-full bg-bad/15 px-2.5 py-0.5 text-[12px] font-medium text-bad">{badge}</span></p>}
      <p className={badge ? "mx-auto max-w-[60ch] font-serif text-[18px] leading-snug text-ink" : "num text-xs text-bad"}>{text}</p>
      <button type="button" onClick={onBack} className="mt-4 text-sm underline decoration-human decoration-2 underline-offset-4">
        Back to search
      </button>
    </div>
  );
}

/** The filer's name in this filing, with today's name when it changed ("SYMANTEC CORP (now Gen Digital Inc.)"). */
function filerLabel(lookup: CompanyLookup, filing: TenKFiling) {
  const { name, now } = filerName(lookup, filing);
  return now ? `${name} (now ${now})` : name;
}
