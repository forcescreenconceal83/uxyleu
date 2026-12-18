// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { MotionProvider } from "@/components/motion/MotionProvider";
import { Logo } from "@/components/Logo";
import { fetchCompany, fetchFilingText, filerName, findFiling, fyLabel, type CompanyLookup, type FilingText as FilingTextData } from "@/lib/run";
import { runStorageKey, type StoredRun } from "@/lib/runFile";
import { useExtraction } from "../desk/extract/useExtraction";
import { useReview } from "../desk/review/useReview";
import { ReportDocument } from "./ReportDocument";
import { useReportData, type ReportFilingArg } from "./useReportData";

/** The stored run's raw JSON (a stable string for useSyncExternalStore). */
function useStoredRaw(accession: string): string | null | undefined {
  return useSyncExternalStore(
    (cb) => {
      window.addEventListener("storage", cb);
      return () => window.removeEventListener("storage", cb);
    },
    () => {
      try {
        return localStorage.getItem(runStorageKey(accession));
      } catch {
        return null;
      }
    },
    () => undefined,
  );
}

/** A CSS string literal ("…" with quotes and backslashes escaped). */
const cssString = (s: string) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;

function Message({ text, back }: { text: string; back?: string }) {
  return (
    <div className="mx-auto max-w-[60ch] py-20 text-center">
      <p className="font-serif text-[20px] leading-snug">{text}</p>
      {back && (
        <Link href={back} className="mt-4 inline-block text-[15px] underline decoration-human decoration-2 underline-offset-4">
          Back to the desk
        </Link>
      )}
    </div>
  );
}

/**
 * /report/<accession>: the report of a run stored in this browser, computed by the same code as
 * the desk's step 8 (no model call). "Export PDF" uses the browser's print to PDF (A4) and is
 * offered only once the analyst has signed the report off and nothing has changed since.
 */
export function ReportPage({ accession }: { accession: string }) {
  const raw = useStoredRaw(accession);
  const stored = useMemo(() => {
    try {
      return raw ? (JSON.parse(raw) as StoredRun) : null;
    } catch {
      return null;
    }
  }, [raw]);
  const ticker = stored?.filing?.ticker ?? null;
  const [lookup, setLookup] = useState<CompanyLookup | null>(null);
  const [text, setText] = useState<FilingTextData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!ticker) return;
    const ctrl = new AbortController();
    fetchCompany(ticker, ctrl.signal)
      .then(setLookup)
      .catch((e: Error) => e.name !== "AbortError" && setError(e.message));
    return () => ctrl.abort();
  }, [ticker]);
  const filing = lookup ? findFiling(lookup, accession) : null;
  useEffect(() => {
    if (!lookup || !filing) return;
    const ctrl = new AbortController();
    fetchFilingText(lookup.cik, accession, filing.primaryDocument, ctrl.signal)
      .then(setText)
      .catch((e: Error) => e.name !== "AbortError" && setError(e.message));
    return () => ctrl.abort();
  }, [lookup, filing, accession]);

  const desk = ticker ? `/desk?ticker=${ticker}&accession=${accession}&step=8` : "/desk";
  let body: React.ReactNode;
  if (raw === undefined) body = null;
  else if (!stored) body = <Message text={`No run for ${accession} in this browser. Open it on the desk (or import its run file on the Evaluate page) first.`} back="/desk" />;
  else if (error) body = <Message text={error} back={desk} />;
  else if (lookup && !filing) body = <Message text={`No filing ${accession} for ${ticker} on EDGAR.`} back={desk} />;
  else if (!lookup || !filing || !text) body = <p className="py-20 text-center font-serif text-lg text-muted">Loading the filing and its figures from EDGAR…</p>;
  else
    body = (
      <ReportBody
        accession={accession}
        doc={text}
        desk={desk}
        filing={{ cik: String(lookup.cik), accession, company: filerName(lookup, filing).name, fiscalYear: fyLabel(filing), ticker: lookup.ticker, doc: filing.primaryDocument, sic: lookup.sic }}
      />
    );

  return (
    <MotionProvider>
      <div className="min-h-dvh bg-desk text-ink [color-scheme:light] print:bg-canvas">
        <header className="report-chrome flex h-12 items-center justify-between border-b border-line bg-canvas px-4 md:px-6">
          <Link href="/" aria-label="Footnote home">
            <Logo />
          </Link>
          <Link href={desk} className="text-[14px] text-muted hover:text-ink">
            Back to the desk
          </Link>
        </header>
        {body}
      </div>
    </MotionProvider>
  );
}

function ReportBody({ accession, filing, doc, desk }: { accession: string; filing: ReportFilingArg; doc: FilingTextData; desk: string }) {
  const params = useSearchParams();
  const ex = useExtraction({ cik: filing.cik, accession, doc: filing.doc, filing: doc, enabled: true, meta: { ticker: filing.ticker, cik: filing.cik, accession, doc: filing.doc, company: filing.company, fiscalYear: filing.fiscalYear } });
  const rv = useReview(ex, { cik: filing.cik, accession, doc: filing.doc });
  const data = useReportData(ex, rv, filing, doc);
  const so = data.signOff;
  const valid = so.signed && !so.stale;
  // ?print=1 (the desk's "Export PDF"): open the print dialog once, when the report is ready and signed off.
  const printed = useRef(false);
  const autoPrint = params.get("print") === "1";
  useEffect(() => {
    if (!autoPrint || !valid || !data.model || printed.current) return;
    printed.current = true;
    const id = setTimeout(() => window.print(), 600);
    return () => clearTimeout(id);
  }, [autoPrint, valid, data.model]);

  if (!data.model) return data.error ? <Message text={data.error} back={desk} /> : <p className="py-20 text-center font-serif text-lg text-muted">Computing the figures of steps 4, 5 and 7…</p>;
  const m = data.model;
  const blocked = data.blockers.length > 0;
  const page = `@page { size: A4; margin: 14mm 13mm 24mm; @bottom-left { content: ${cssString(m.footer)} "\\A" ${cssString(m.disclaimer)}; white-space: pre-wrap; font-family: "IBM Plex Sans", system-ui, sans-serif; font-size: 7.5pt; color: #5b6472; vertical-align: top; padding-top: 4mm; } @bottom-right { content: counter(page) " / " counter(pages); font-family: "IBM Plex Mono", monospace; font-size: 7.5pt; color: #5b6472; vertical-align: top; padding-top: 4mm; } }`;
  return (
    <>
      <style>{page}</style>
      <div className="report-chrome mx-auto flex max-w-[calc(210mm+2rem)] flex-wrap items-center gap-3 px-4 pt-5">
        <p className={`min-w-0 flex-1 text-[14px] ${valid ? "text-ok" : "text-bad"}`}>
          {valid ? `✓ ${m.cover.signOffText}. Export uses your browser's “Save as PDF” (A4).` : blocked ? `Draft: ${data.blockers.join("; ")}. Sign-off happens in step 8 on the desk.` : so.stale ? `${m.cover.signOffText}. Sign off again in step 8 to export.` : "Draft: not signed off. Sign off in step 8 on the desk to export the PDF."}
        </p>
        {valid ? (
          <button type="button" onClick={() => window.print()} className="rounded-full bg-human px-4 py-1 text-[15px] font-medium text-ink">
            Export PDF
          </button>
        ) : (
          <Link href={desk} className="rounded-full border border-line bg-canvas px-4 py-1 text-[14px]">
            Sign off in step 8 →
          </Link>
        )}
      </div>
      {/* Printing is export: a report not signed off (or stale) prints only this notice. */}
      {!valid && <p className="hidden p-10 text-center font-serif text-[18px] print:block">This report is not signed off: it cannot be exported. Sign it off in step 8 on the desk.</p>}
      <div className={`report-sheet mx-auto my-5 max-w-[210mm] bg-canvas px-[12mm] py-[12mm] shadow-[0_8px_24px_rgb(15_23_42/0.08)] ${valid ? "" : "print:hidden"}`}>
        {!valid && <p className="mb-4 rounded-sm border border-bad/40 px-3 py-1.5 text-center text-[12px] text-bad print:hidden">Draft — not signed off</p>}
        <ReportDocument model={m} />
      </div>
    </>
  );
}
