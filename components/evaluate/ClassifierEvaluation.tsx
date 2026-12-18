// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
import { thresholdOf } from "@/lib/classify/decisions";
import { calibration, confirmationCounts, evaluateClassifier, type EvalRun, type Score } from "@/lib/classify/evaluate";
import { REVIEW_REASON_TEXT, reviewState, type ReviewReason, type ReviewStatus } from "@/lib/review";
import { TESTSETS } from "@/lib/testset";

const pct = (k: number, n: number) => (n ? `${Math.round((k / n) * 100)}%` : "—");
const cell = (s: Score, f: keyof Omit<Score, "n">) => (
  <td className="num px-2 py-1.5 text-right">
    {s[f]}/{s.n} <span className="text-muted">({pct(s[f], s.n)})</span>
  </td>
);

/** How the analyst confirmed, over every run: over-reliance shows as many bulk confirmations. */
function Confirmations({ runs }: { runs: EvalRun[] }) {
  const t = runs.map(confirmationCounts).reduce((a, b) => ({ oneByOne: a.oneByOne + b.oneByOne, bulk: a.bulk + b.bulk, changed: a.changed + b.changed, open: a.open + b.open }), { oneByOne: 0, bulk: 0, changed: 0, open: 0 });
  const done = t.oneByOne + t.bulk + t.changed;
  return (
    <p className="mt-2 text-[15px] leading-relaxed text-ink/85">
      {done} item{done === 1 ? "" : "s"} accepted: <span className="num">{t.oneByOne}</span> one by one, <span className="num">{t.bulk}</span> in bulk (“Confirm all”, {pct(t.bulk, done)}),{" "}
      <span className="num">{t.changed}</span> with a change by the analyst (amount or classification). <span className="num">{t.open}</span> still open. Bulk confirmation is faster but risks
      over-reliance on the AI: compare its accuracy below.
    </p>
  );
}

// Classifier — Man + Machine: AI alone vs AI + code rules vs AI + analyst on
// the group's hand-labelled test set (data/testset/), per model, and every
// disagreement. "No labels yet" until the group has labelled items.
export function ClassifierEvaluation({ runs }: { runs: EvalRun[] }) {
  const labels = TESTSETS.reduce((n, t) => n + t.items.length, 0);
  const e = evaluateClassifier(runs, TESTSETS);
  return (
    <section aria-label="Classifier — Man + Machine" className="mt-12 border-t border-line pt-8">
      <h2 className="font-serif text-[28px]">Classifier — Man + Machine</h2>
      <Confirmations runs={runs} />
      <Calibration runs={runs} />
      {labels === 0 ? (
        <p className="mt-4 font-serif text-xl text-muted">
          No labels yet. The group adds hand-labelled items in <span className="num text-[15px]">data/testset/</span> (see its README); accuracy appears here once they exist.
        </p>
      ) : (
        <>
          <p className="mt-3 text-[15px] text-muted">
            {e.labelled} labelled item{e.labelled === 1 ? "" : "s"}, {e.matched} matched to a classified item in the runs stored here.
            {e.unmatched.length > 0 && ` Not scored: ${e.unmatched.map((u) => `${u.item} (${u.why})`).join(", ")}.`}
          </p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[640px] text-[14px]">
              <thead className="text-left text-[12px] text-muted">
                <tr>
                  <th className="px-2 py-1.5 font-normal">Model · scored as</th>
                  <th className="px-2 py-1.5 text-right font-normal">Operating</th>
                  <th className="px-2 py-1.5 text-right font-normal">Recurring</th>
                  <th className="px-2 py-1.5 text-right font-normal">Treatment</th>
                  <th className="px-2 py-1.5 text-right font-normal">All three</th>
                </tr>
              </thead>
              <tbody>
                {e.models.flatMap((m) =>
                  (
                    [
                      ["AI alone", m.aiAlone],
                      ["AI + code rules", m.withRules],
                      ["AI + analyst (confirmed)", m.final],
                    ] as const
                  ).map(([how, s], k) => (
                    <tr key={`${m.model}:${how}`} className={k === 0 ? "border-t border-line" : ""}>
                      <td className="px-2 py-1.5">
                        {k === 0 && <span className="num block text-[12px] text-muted">{m.model}</span>}
                        {how}
                      </td>
                      {cell(s, "operating")}
                      {cell(s, "recurring")}
                      {cell(s, "treatment")}
                      {cell(s, "all")}
                    </tr>
                  )),
                )}
              </tbody>
            </table>
          </div>
          {e.models.map((m) => (
            <p key={m.model} className="mt-2 text-[14px] text-muted">
              <span className="num">{m.model}</span>: the analyst fixed {m.fixedByAnalyst} proposal{m.fixedByAnalyst === 1 ? "" : "s"} and made {m.brokenByAnalyst} correct one{m.brokenByAnalyst === 1 ? "" : "s"} wrong.
            </p>
          ))}

          <h3 className="mt-8 font-serif text-lg">Disagreements with the labels ({e.disagreements.length})</h3>
          {e.disagreements.length === 0 ? (
            <p className="mt-1 text-[14px] text-muted">None: every answer matches the labels.</p>
          ) : (
            <ul className="mt-2 space-y-3">
              {e.disagreements.map((d, k) => (
                <li key={k} className="border-l-2 border-line pl-3 text-[14px]">
                  <p className="text-ink">
                    {d.company} · {d.item} · <span className="text-muted">{d.field}</span>
                  </p>
                  <p className="text-ink/80">
                    Label <span className="font-medium">{d.expected}</span> · AI {d.ai} · with rules {d.withRules} · analyst {d.final ?? "not confirmed yet"}
                  </p>
                  <p className="text-[13px] text-muted">
                    {d.labeller}: “{d.justification}” · <span className="num">{d.model}</span>
                  </p>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

/**
 * The model's confidence against what the analyst did with each part: if the
 * confidence meant something, high bands would be changed less often.
 */
function Calibration({ runs }: { runs: EvalRun[] }) {
  const rows = calibration(runs);
  const any = rows.some((r) => r.extraction.decided + r.classification.decided > 0);
  return (
    <div className="mt-6">
      <h3 className="font-serif text-lg">Confidence vs the analyst&apos;s changes</h3>
      <p className="mt-1 text-[14px] text-muted">
        The model&apos;s own confidence, against whether the analyst then changed that part (amount edited or item rejected; classification changed). Decided parts only; bulk confirmations count
        as unchanged.
      </p>
      {!any ? (
        <p className="mt-2 text-[14px] text-muted">No decisions yet.</p>
      ) : (
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[520px] text-[14px]">
            <thead className="text-left text-[12px] text-muted">
              <tr>
                <th className="px-2 py-1.5 font-normal">Model confidence</th>
                <th className="px-2 py-1.5 text-right font-normal">Extractions changed</th>
                <th className="px-2 py-1.5 text-right font-normal">Classifications changed</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.band} className="border-t border-line">
                  <td className="num px-2 py-1.5">{r.band}</td>
                  <td className="num px-2 py-1.5 text-right">
                    {r.extraction.changed}/{r.extraction.decided} <span className="text-muted">({pct(r.extraction.changed, r.extraction.decided)})</span>
                  </td>
                  <td className="num px-2 py-1.5 text-right">
                    {r.classification.changed}/{r.classification.decided} <span className="text-muted">({pct(r.classification.changed, r.classification.decided)})</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** One run's review in a sentence: queue, why items were sent to review, how they were decided. */
export function RunClassification({ run }: { run: EvalRun }) {
  const threshold = thresholdOf(run.journal);
  const states = run.items.map((i) => reviewState(i, run.classifications[i.id] ?? null, run.journal, threshold));
  const classified = run.items.filter((i) => run.classifications[i.id]);
  if (!classified.length) return <p className="mt-1 text-[15px] text-muted">Not classified yet.</p>;
  const count = (s: ReviewStatus) => states.filter((x) => x.status === s).length;
  const k = confirmationCounts(run);
  const reasons = new Map<ReviewReason, number>();
  for (const s of states) if (!s.decided) for (const r of s.reasons) reasons.set(r, (reasons.get(r) ?? 0) + 1);
  const cs = classified.map((i) => run.classifications[i.id]);
  const models = [...new Set(cs.map((c) => `${c.provider}/${c.model}`))];
  return (
    <>
      <p className="mt-1 text-[15px] leading-relaxed text-ink/85">
        {classified.length} of {run.items.length} items classified ({cs[0].promptVersion}): {count("to_decide")} to decide, {count("ai")} proposed by AI, {count("accepted")} accepted ({k.oneByOne} one by one,{" "}
        {k.bulk} in bulk, {k.changed} with a change), {count("rejected")} rejected. {cs.filter((c) => c.rule?.overrode).length} code-rule override(s); {cs.filter((c) => !c.quoteVerified).length} supporting
        quote(s) not found.
      </p>
      {reasons.size > 0 && (
        <p className="mt-1 text-[14px] text-muted">
          Sent to review because: {[...reasons].map(([r, n]) => `${REVIEW_REASON_TEXT[r]} (${n})`).join("; ")}.
        </p>
      )}
      <p className="num mt-1 text-[12px] text-muted">{models.join(", ")}</p>
    </>
  );
}
