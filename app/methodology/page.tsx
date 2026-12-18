// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/Logo";
import { SOURCES, SOURCE_USES } from "@/lib/reformulate/sources";
import { CONFIDENCE_RULES, CONFIDENCE_SCALE } from "@/lib/report/confidence";
import { DEFAULT_NEUTRAL_BAND, DISCLAIMER, PILL, RATING_METHOD, unitText } from "@/lib/report/rating";
import { QUINTILE_FILES } from "@/lib/report/universes";

export const metadata: Metadata = { title: "Methodology — Footnote" };

const FORMULAS: [string, string][] = [
  ["NOPAT (top-down)", "operating income + adjustments + implied lease interest − operating taxes"],
  ["Operating taxes", "reported tax − tax items taken out + rate × (adjustments + lease interest + net interest − other non-operating income)"],
  ["NOPAT (bottom-up)", "net income − after-tax items + tax items taken out + (adjustments + lease interest + net interest − other income) × (1 − rate)"],
  ["Net operating assets (NOA)", "operating working capital + operating long-term assets − operating long-term liabilities (+ capitalised leases, pre-ASC 842)"],
  ["Lease interest", "pre-ASC 842: rate × capitalised lease PV; ASC 842: rate × average operating-lease liability (the interest inside lease cost, Mauboussin & Callahan, 2022), added back to operating income and counted as financing"],
  ["Total capital", "net debt + equity (must equal NOA)"],
  ["ROIC", "NOPAT ÷ NOA = NOPAT margin × operating asset turnover"],
];

/** How Footnote computes each figure, and where its default assumptions come from. */
export default function MethodologyPage() {
  return (
    <div className="min-h-dvh bg-canvas text-ink [color-scheme:light]">
      <header className="flex h-12 items-center justify-between border-b border-line px-4 md:px-6">
        <Link href="/" aria-label="Footnote home">
          <Logo />
        </Link>
        <Link href="/desk" className="text-[14px] text-muted hover:text-ink">
          Back to the desk
        </Link>
      </header>
      <main className="mx-auto max-w-[60rem] px-6 py-10">
        <h1 className="font-serif text-[34px] leading-tight">Methodology</h1>
        <p className="mt-2 max-w-[70ch] text-[16px] leading-snug text-muted">AI classifies, code calculates, the analyst validates. Every figure below is computed by code from the 10-K and its XBRL facts; every assumption is editable with a reason, kept in the journal.</p>

        <h2 className="mt-8 font-serif text-[24px]">Formulas</h2>
        <dl className="mt-3 divide-y divide-line border-y border-line text-[15px]">
          {FORMULAS.map(([k, v]) => (
            <div key={k} className="grid gap-1 py-2 md:grid-cols-[16rem_1fr]">
              <dt className="font-medium">{k}</dt>
              <dd className="num text-[14px]">{v}</dd>
            </div>
          ))}
        </dl>

        <h2 id="rating" className="mt-8 font-serif text-[24px]">Business strength rating (step 8, {RATING_METHOD.version})</h2>
        <p className="mt-1 max-w-[70ch] text-[15px] text-muted">
          Two criteria from the business-strength half of {PILL.practice}, applied by code to the confirmed figures of steps 4 and 5, no AI. Each is graded 1 to 5; the rating is the mean of the two grades <strong className="font-medium text-ink">rounded down</strong>: {RATING_METHOD.levels.map((l) => `${l.means} ${l.word}`).join(" · ")}. If either criterion is not meaningful (n/m), the company is not rated, with the reason. Each criterion contributes (grade − 3) ÷ 2, from −1 to +1. The rating measures the company, not the analysis, and uses no market data and no valuation.
        </p>
        <h3 className="mt-4 font-medium">1 · {RATING_METHOD.criteria[0].name}</h3>
        <p className="mt-1 max-w-[70ch] text-[14px] text-muted">
          Economic earnings (EE) = (ROIC − WACC) × net operating assets; the prior year&apos;s at this year&apos;s WACC, so that only the business moves. Reported EPS is us-gaap EarningsPerShareDiluted for both years from the run&apos;s own 10-K (net income when either year is missing, labelled as a fallback). The rules are evaluated in this order; the first that holds fires. u = {unitText(DEFAULT_NEUTRAL_BAND, "pts")} by default, editable in step 8 with a reason. Without a prior year (or with a prior EE that is n/m), the trend is not assessed: EE &gt; 0 → 4, EE &lt; 0 → 2.
        </p>
        <table className="mt-2 w-full border-collapse text-left text-[14px]">
          <thead>
            <tr className="border-b border-ink/25 text-[11px] tracking-wide text-muted uppercase">
              <th scope="col" className="py-1.5 pr-3 font-medium">Rule</th>
              <th scope="col" className="py-1.5 pr-3 font-medium">Condition</th>
              <th scope="col" className="py-1.5 pr-3 font-medium">Label</th>
              <th scope="col" className="py-1.5 text-right font-medium">Grade</th>
            </tr>
          </thead>
          <tbody>
            {RATING_METHOD.quality.map((r) => (
              <tr key={r.id} className="border-t border-line align-top">
                <td className="num py-1.5 pr-3">{r.id}</td>
                <td className="py-1.5 pr-3">{r.condition}</td>
                <td className="py-1.5 pr-3">{r.label}</td>
                <td className="num py-1.5 text-right">{r.grade}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <h3 className="mt-4 font-medium">2 · {RATING_METHOD.criteria[1].name}</h3>
        <p className="mt-1 max-w-[70ch] text-[14px] text-muted">
          The run&apos;s adjusted ROIC against the quintile cut-offs of US companies for the calendar year that holds most of its fiscal year ({PILL.frames}). Each company&apos;s ROIC there is on a reported basis: operating income × (1 − the federal statutory rate, 35% to 2017, 21% from 2018) ÷ (equity + debt, plus operating lease liabilities from 2019, − cash and current marketable securities), invested capital above 10 M$ only. Banks, insurers, real estate and REITs, blank checks and companies without a SIC are excluded. Balances are taken at the calendar year-end while operating income is each company&apos;s fiscal year: an approximation for fiscal years that do not end in December. An edge belongs to the better band.
        </p>
        <ul className="mt-2 space-y-0.5 text-[14px]">
          {RATING_METHOD.quintile.map((b) => (
            <li key={b.grade} className="num">
              {b.grade} · {b.condition}
            </li>
          ))}
        </ul>
        <table className="mt-3 w-full border-collapse text-left text-[13px]">
          <thead>
            <tr className="border-b border-ink/25 text-[11px] tracking-wide text-muted uppercase">
              <th scope="col" className="py-1 pr-3 font-medium">Universe</th>
              <th scope="col" className="py-1 pr-3 text-right font-medium">Companies kept</th>
              {["p20", "p40", "p60", "p80"].map((h) => (
                <th key={h} scope="col" className="py-1 pr-3 text-right font-medium">
                  {h}
                </th>
              ))}
              <th scope="col" className="py-1 text-right font-medium">Retrieved</th>
            </tr>
          </thead>
          <tbody>
            {QUINTILE_FILES.map((f) => (
              <tr key={f.frame} className="num border-t border-line">
                <td className="py-1 pr-3">{f.frame}</td>
                <td className="py-1 pr-3 text-right">{f.universe.kept.toLocaleString("en-US")}</td>
                {f.cutoffs.map((c, i) => (
                  <td key={i} className="py-1 pr-3 text-right">
                    {(c * 100).toFixed(1)}%
                  </td>
                ))}
                <td className="py-1 text-right">{f.retrieved}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <h3 className="mt-4 font-medium">Diagnostics, shown and not scored</h3>
        <ul className="mt-1 space-y-0.5 text-[14px]">
          {RATING_METHOD.diagnostics.map((d) => (
            <li key={d.key}>
              <span className="font-medium">{d.label}</span>: {d.formula}.
            </li>
          ))}
        </ul>

        <h2 id="confidence" className="mt-8 font-serif text-[24px]">Analysis confidence</h2>
        <p className="mt-1 max-w-[70ch] text-[15px] text-muted">Shown next to the rating, never part of it: how much of the analysis rests on the analyst&apos;s own decisions. {CONFIDENCE_SCALE}</p>
        <ul className="mt-3 space-y-1.5 text-[15px]">
          {CONFIDENCE_RULES.map((r) => (
            <li key={r.key}>
              <span className="font-medium">{r.label}.</span> {r.rule}
            </li>
          ))}
        </ul>
        <p className="mt-4 rounded-md border border-line bg-surface px-4 py-2 text-[14px]">{DISCLAIMER}</p>

        <h2 className="mt-8 font-serif text-[24px]">Sources of the default assumptions</h2>
        <p className="mt-1 text-[15px] text-muted">The other defaults come from the 10-K itself: the effective tax rate (the US federal statutory rate, 21% from 2018 and 35% before, when the effective rate is unusual), the implied cost of debt and the lease schedule.</p>
        <ul className="mt-3 space-y-3 text-[15px]">
          {SOURCE_USES.map(({ id, uses }) => (
            <li key={id} className="rounded-md border border-line px-4 py-3">
              <p className="font-medium">{SOURCES[id].short}</p>
              <p className="mt-0.5">{uses}</p>
              <p className="mt-1 text-[13px] text-muted">
                {SOURCES[id].full}{" "}
                <a href={SOURCES[id].url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 hover:text-ink">
                  {new URL(SOURCES[id].url).hostname} ↗
                </a>
              </p>
            </li>
          ))}
        </ul>
      </main>
    </div>
  );
}
