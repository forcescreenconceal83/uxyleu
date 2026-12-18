// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
import type { ReportModel } from "@/lib/report/model";
import { F, Src } from "./FigLink";
import { RatingTable } from "./RatingTable";

function H2({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <h2 className="font-serif text-[22px] leading-tight">
      <span className="mr-2 text-ai">{n}</span>
      {children}
    </h2>
  );
}

const CONF_TONE = { High: "bg-ok/15 text-ok", Medium: "bg-human/40 text-ink", Low: "bg-bad/15 text-bad" } as const;
const STATUS = { pass: "✓", warn: "!", fail: "×" } as const;

/**
 * The printed report (A4): the cover with the rating and the analysis confidence, the
 * summary, the step-4 adjustments with their quotes, return and cost of capital, the checks,
 * the assumptions, the peers when step 6 exists, and the validation journal as an appendix.
 * The footer (method sentence and disclaimer) repeats on every printed page.
 */
export function ReportDocument({ model, onPick }: { model: ReportModel; onPick?: (key: string) => void }) {
  const { cover, filing } = model;
  const r = cover.rating;
  const so = cover.signOff;
  let n = 0;
  return (
    <article className="report-doc mx-auto w-full max-w-[210mm] bg-canvas text-[12.5px] leading-snug text-ink">
      {/* Cover */}
      <section className="report-cover report-section">
        <p className="text-[11px] tracking-[0.18em] text-muted uppercase">Footnote · Rating &amp; report</p>
        <h1 className="mt-2 font-serif text-[34px] leading-tight">{cover.company}</h1>
        <p className="mt-1 text-[14px] text-muted">
          Annual report (10-K), fiscal year {filing.fiscalYear.replace(/^FY/, "")} · period ended <span className="num">{filing.periodEnd}</span> · accession{" "}
          <a href={filing.filingUrl} target="_blank" rel="noopener noreferrer" className="num text-ai underline-offset-2 hover:underline">
            {filing.accession}
          </a>
        </p>

        <div className="mt-6 flex flex-wrap items-stretch gap-4">
          <div className="min-w-[14rem] flex-1 rounded-lg border-2 border-ai px-5 py-4">
            <p className="text-[12px] tracking-wide text-muted uppercase">Business strength rating</p>
            <p className="mt-1 font-serif text-[32px] leading-none">{r.word}</p>
            <p className="num mt-2 text-[13px] text-muted">{r.score === null ? "Not rated: a criterion is not meaningful" : `mean ${+r.score.toFixed(1)} of 5, rounded down → ${r.level}`}</p>
            <p className="mt-2 text-[12px] text-muted">Two criteria graded 1–5 by rules ({r.version}), computed by code from steps 4 and 5 (table below).</p>
          </div>
          <div className="w-[15rem] rounded-lg border border-line px-5 py-4">
            <p className="text-[12px] tracking-wide text-muted uppercase">Analysis confidence</p>
            <p className="mt-1">
              <span className={`rounded-full px-2.5 py-0.5 text-[18px] font-medium ${CONF_TONE[cover.confidence.level]}`}>{cover.confidence.level}</span>
            </p>
            <p className="num mt-2 text-[12px] text-muted">
              {cover.confidence.points} point{cover.confidence.points === 1 ? "" : "s"} against · never changes the rating
            </p>
          </div>
        </div>

        <div className="mt-5">
          <RatingTable detail={model.ratingDetail} compact onPick={onPick} />
          {r.excluded.length > 0 && <p className="mt-1 text-[11px] text-muted">Left out: {r.excluded.join("; ")}.</p>}
        </div>

        <ul className="mt-4 grid grid-cols-1 gap-x-6 gap-y-0.5 text-[11px] sm:grid-cols-2">
          {cover.confidence.rules.map((c) => (
            <li key={c.key} className="flex gap-1.5">
              <span aria-hidden="true" className={c.point ? "text-bad" : "text-ok"}>
                {c.point ? "●" : "○"}
              </span>
              <span>
                <span className="font-medium">{c.label}:</span> {c.found}
              </span>
            </li>
          ))}
        </ul>

        <dl className="mt-5 grid grid-cols-[9rem_1fr] gap-y-1 border-t border-line pt-3 text-[12.5px]">
          <dt className="text-muted">Report date</dt>
          <dd>{cover.date}</dd>
          <dt className="text-muted">Analyst sign-off</dt>
          <dd className={so.signed && !so.stale ? "font-medium" : "text-bad"}>
            {cover.signOffText}
            {so.signed && so.comment && <span className="font-normal text-muted"> — “{so.comment}”</span>}
          </dd>
        </dl>
        <p className="mt-5 rounded-md border border-ink/20 bg-surface px-3 py-2 text-[12px]">{cover.disclaimer}</p>
      </section>

      {/* Summary */}
      <section className="report-section report-break">
        <H2 n={++n}>Summary</H2>
        <ul className="mt-2 space-y-1.5 font-serif text-[15px] leading-snug">
          {model.summary.sentences.map((s, i) => (
            <li key={i}>
              {s.text} <span className="font-sans text-[11px]">(<Src s={s.source} />)</span>
            </li>
          ))}
        </ul>
        <table className="mt-4 w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-ink/25 text-[10px] tracking-wide text-muted uppercase">
              <th scope="col" className="py-1 font-medium">In M$ unless a rate</th>
              <th scope="col" className="py-1 text-right font-medium">Reported</th>
              <th scope="col" className="py-1 text-right font-medium">Economic</th>
            </tr>
          </thead>
          <tbody>
            {model.summary.figures.map((x) => (
              <tr key={x.label} className="border-t border-line">
                <td className="py-1">{x.label}</td>
                <td className="py-1 text-right">
                  <F f={x.reported} />
                </td>
                <td className="py-1 text-right font-medium">
                  <F f={x.economic} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* Adjustments */}
      <section className="report-section">
        <H2 n={++n}>Adjustments to operating income (step 4)</H2>
        <p className="mt-1 text-[11px] text-muted">M$. Every row adds across (reported + adjustment = adjusted) and every column adds down. AI proposals are marked; the analyst&apos;s decision and reason follow each item.</p>
        <table className="mt-2 w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-ink/25 text-[10px] tracking-wide text-muted uppercase">
              <th scope="col" className="py-1 font-medium">Line</th>
              <th scope="col" className="w-[4.5rem] py-1 text-right font-medium">Reported</th>
              <th scope="col" className="w-[5rem] py-1 text-right font-medium">Adjustments</th>
              <th scope="col" className="w-[4.5rem] py-1 text-right font-medium">Adjusted</th>
            </tr>
          </thead>
          <tbody>
            {model.adjustments.rows.map((row) => {
              const total = row.kind === "subtotal" || row.kind === "nopat";
              return (
                <tr key={row.id} className={`align-top ${total ? "border-t border-ink/40 font-medium" : "border-t border-line"} ${row.kind === "rounding" ? "text-muted" : ""} report-row`}>
                  <td className="py-1 pr-3">
                    {row.label}
                    {row.note && <span className="ml-1 text-[10.5px] text-muted">· {row.note}</span>}
                    {row.quote && (
                      <span className="mt-0.5 block text-[10.5px] text-ink/80">
                        “{row.quote}” <span className="text-muted">— p. {row.page ?? "—"}, </span>
                        <a href={model.filing.documentUrl} target="_blank" rel="noopener noreferrer" className="text-ai underline-offset-2 hover:underline">
                          10-K on EDGAR
                        </a>
                      </span>
                    )}
                    {row.decidedBy && <span className="mt-0.5 block text-[10.5px] text-ai">{row.decidedBy}</span>}
                  </td>
                  <td className="py-1 text-right">
                    <F f={row.reported} />
                  </td>
                  <td className="py-1 text-right">
                    <F f={row.adjustment} />
                  </td>
                  <td className="py-1 text-right">
                    <F f={row.adjusted} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {model.adjustments.roundingNote && <p className="mt-1 text-[10.5px] text-muted">Figures are computed unrounded; the display rounds to 0.1 M$ and a Rounding row carries any difference.</p>}
      </section>

      {/* Return and cost of capital */}
      <section className="report-section">
        <H2 n={++n}>Return and cost of capital (step 5)</H2>
        <div className="mt-2 space-y-3">
          {(
            [
              ["Earnings", model.returns.earnings],
              ["Capital", model.returns.capital],
            ] as const
          ).map(([title, rows]) => (
            <table key={title} className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-ink/25 text-[10px] tracking-wide text-muted uppercase">
                  <th scope="col" className="py-1 font-medium">{title}, M$</th>
                  <th scope="col" className="w-[6rem] py-1 pl-3 text-right font-medium">Reported</th>
                  <th scope="col" className="w-[6rem] py-1 pl-3 text-right font-medium">Adjustments</th>
                  <th scope="col" className="w-[6rem] py-1 pl-3 text-right font-medium">Economic</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((x) => (
                  <tr key={x.label} className="border-t border-line">
                    <td className="py-1 pr-2">
                      {x.label}
                      {x.note && <span className="ml-1 text-[10.5px] text-muted">· {x.note}</span>}
                    </td>
                    {x.cells.map((c, i) => (
                      <td key={i} className={`py-1 pl-3 text-right ${i === 2 ? "font-medium" : ""}`}>
                        <F f={c} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          ))}
        </div>
        <table className="mt-4 w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-ink/25 text-[10px] tracking-wide text-muted uppercase">
              <th scope="col" className="py-1 font-medium">Alternative DuPont</th>
              <th scope="col" className="py-1 text-right font-medium">Reported</th>
              <th scope="col" className="py-1 text-right font-medium">Economic</th>
            </tr>
          </thead>
          <tbody>
            {model.returns.ratios.map((x) => (
              <tr key={x.label} className="border-t border-line">
                <td className="py-1">
                  <span className="num mr-1.5 inline-block w-3 text-muted">{x.op ?? ""}</span>
                  {x.label}
                </td>
                <td className="py-1 text-right">
                  <F f={x.reported} />
                </td>
                <td className="py-1 text-right font-medium">
                  <F f={x.economic} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <h3 className="mt-5 font-serif text-[16px]">Cost of capital (WACC) build-up</h3>
        <table className="mt-1 w-full border-collapse text-left">
          <tbody>
            {model.returns.wacc.map((x) => (
              <tr key={x.label} className="border-t border-line align-top">
                <td className="w-[13rem] py-1 pr-2">{x.label}</td>
                <td className="w-[6rem] py-1 pr-2 text-right font-medium">
                  <F f={x.value} />
                </td>
                <td className="py-1 text-[10.5px] text-muted">
                  <span className="num">{x.calc}</span>
                  <span className="ml-1">
                    · <Src s={x.value.source} />
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* Checks */}
      <section className="report-section">
        <H2 n={++n}>Consistency checks (step 7)</H2>
        <p className="mt-1">
          {model.checks.summary}.{model.checks.rows.length > 0 ? " Every warning or failure is listed with the analyst's decision." : " No warning or failure."}
        </p>
        {model.checks.rows.length > 0 && (
          <table className="mt-2 w-full border-collapse text-left">
            <tbody>
              {model.checks.rows.map((c) => (
                <tr key={c.title} className="border-t border-line align-top">
                  <td className="w-6 py-1">
                    <span className={c.status === "fail" ? "text-bad" : "text-ink"}>{STATUS[c.status]}</span>
                  </td>
                  <td className="py-1 pr-2">
                    <span className="font-medium">{c.title}</span> <span className="text-[10.5px] text-muted">· {c.area}</span>
                    <span className="block text-[11px] text-ink/80">{c.explanation}</span>
                    <span className="block text-[11px]">
                      Decision: {c.decision} · <Src s={c.source} />
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {/* Assumptions */}
      <section className="report-section">
        <H2 n={++n}>Assumptions</H2>
        <p className="mt-1 text-[11px] text-muted">Every assumption with its source; a change by the analyst shows its reason.</p>
        <table className="mt-2 w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-ink/25 text-[10px] tracking-wide text-muted uppercase">
              <th scope="col" className="w-10 py-1 font-medium">Step</th>
              <th scope="col" className="py-1 font-medium">Assumption</th>
              <th scope="col" className="py-1 text-right font-medium">Value</th>
              <th scope="col" className="py-1 pl-3 font-medium">Source</th>
            </tr>
          </thead>
          <tbody>
            {model.assumptions.map((a) => (
              <tr key={`${a.step}${a.name}`} className="border-t border-line align-top">
                <td className="num py-1">{a.step}</td>
                <td className="py-1 pr-2">{a.name}</td>
                <td className={`py-1 text-right whitespace-nowrap ${a.edited ? "bg-human/30" : ""}`}>
                  <F f={a.value} />
                </td>
                <td className="py-1 pl-3 text-[11px]">
                  {a.edited ? (
                    <span>
                      Changed by the analyst: “{a.reason}” · <Src s={a.value.source} />
                    </span>
                  ) : (
                    <Src s={a.value.source} />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* Peers (step 6), only when the run has it */}
      {model.peers && (
        <section className="report-section">
          <H2 n={++n}>Peer benchmark (step 6)</H2>
          <table className="mt-2 w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-ink/25 text-[10px] tracking-wide text-muted uppercase">
                <th scope="col" className="py-1 font-medium">Company</th>
                {model.peers.columns.map((c) => (
                  <th key={c} scope="col" className="py-1 text-right font-medium">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {model.peers.rows.map((p) => (
                <tr key={p.label} className="border-t border-line">
                  <td className="py-1">{p.label}</td>
                  {p.cells.map((c, i) => (
                    <td key={i} className="py-1 text-right">
                      <F f={c} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {model.peers.note && <p className="mt-1 text-[11px] text-muted">{model.peers.note}</p>}
        </section>
      )}

      {/* Appendix: the validation journal */}
      <section className="report-section report-break">
        <H2 n={++n}>Appendix — validation journal</H2>
        <p className="mt-1 text-[11px] text-muted">Every decision of the run, in order: append-only; undo, reset and changes of decision are entries of their own.</p>
        <table className="report-journal mt-2 w-full border-collapse text-left text-[9.5px] leading-tight">
          <thead>
            <tr className="border-b border-ink/25 text-[8.5px] tracking-wide text-muted uppercase">
              <th scope="col" className="py-1 pr-1.5 font-medium">Time</th>
              <th scope="col" className="py-1 pr-1.5 font-medium">Tool</th>
              <th scope="col" className="py-1 pr-1.5 font-medium">Item</th>
              <th scope="col" className="py-1 pr-1.5 font-medium">AI / code proposal</th>
              <th scope="col" className="py-1 pr-1.5 font-medium">Decision</th>
              <th scope="col" className="py-1 pr-1.5 font-medium">Reason</th>
              <th scope="col" className="w-[6.5rem] py-1 font-medium">Model · prompt</th>
            </tr>
          </thead>
          <tbody>
            {model.journal.map((j, i) => (
              <tr key={i} className="report-row border-t border-line align-top">
                <td className="num py-0.5 pr-1.5 whitespace-nowrap">{j.at}</td>
                <td className="py-0.5 pr-1.5 whitespace-nowrap">{j.tool}</td>
                <td className="py-0.5 pr-1.5">{j.item}</td>
                <td className="py-0.5 pr-1.5 text-ai">{j.proposal}</td>
                <td className="py-0.5 pr-1.5">{j.decision}</td>
                <td className="py-0.5 pr-1.5">{j.reason}</td>
                <td className="num py-0.5">
                  {j.model}
                  {j.prompt && <span className="block text-muted">{j.prompt}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <footer className="report-footer mt-8 border-t border-line pt-2 text-[9.5px] leading-snug text-muted">
        <p>{model.footer}</p>
        <p>{model.disclaimer}</p>
      </footer>
    </article>
  );
}
