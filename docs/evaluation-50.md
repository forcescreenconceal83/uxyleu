# Evaluation on 50 10-K filings (AI only, no analyst)

Run on 2026-11-22, branch `eval/fifty-filings`. Reproduce with `npm run eval:50` (phases `sample`, `run`, `stability`, `judge`, `report`; see `scripts/eval50.script.ts`). All figures below are computed by code from `data/eval-50/`; the full generated tables are in [`data/eval-50/summary.generated.md`](../data/eval-50/summary.generated.md), one row per filing in [`metrics.csv`](../data/eval-50/metrics.csv).

**Status:** steps 1–7, stability and the independent judge (another AI model, of a different family) have run on all filings. A human validation of 5 test filings (26 items) followed; it is reported in section 8, with the answers to the research hypotheses H1–H3. These results are the basis of section 11 of the group report.

## 1. What was measured, and what was not

The desk's steps 1–7 ran on 50 filings exactly as the app runs them: the same server functions (`lib/ai/server.ts`), prompts in force (extract.v5, classify.v2, mapline.v2), model chain (Scaleway qwen3.6-35b-a3b → Gemini 3.5 → 3.6 Flash), timeouts and code. **No analyst decision was taken**: each run is saved with an empty journal (`data/eval-50/runs/*.run.json`, footnote.run.v1, importable on /evaluate as fully open). So this measures **AI alone and AI + code rules**, not "AI + human" — the Man + Machine comparison of CLAUDE.md §3-E still needs the analyst-validated runs.

Only public SEC filing text was sent to the models. Step 4 onwards was computed under four item scenarios held in memory (`lib/eval50/scenarios.ts`), never written to a journal:

| Scenario | Items applied |
|---|---|
| Reported | none (step 4's "basic" reformulation) |
| AI only | every item with an amount, with the model's own classification (before code rules) |
| AI + code rules, To-decide applied | items whose quote code found, classification after the lease / tax / below-operating-income rules; items in "To decide" applied as proposed |
| AI + code rules, To-decide left out | the same, without the items in "To decide" |

The last two bracket what the analyst's decisions can change. Step-4 line proposals (code rules and AI) were applied as proposed in every scenario, and every assumption is the code's default (data defaults, FRED, Damodaran).

## 2. Sample

[`data/eval-50/sample.csv`](../data/eval-50/sample.csv), fixed before any model call.

- **Development set (2):** NVIDIA FY2015 and Symantec FY2015 — the prompts were tuned on them (docs/prompt-log.md). Reported separately.
- **Test set (48):** US 10-K filers across 7 sectors (Tech 9, Consumer 10, Industrials 9, Health 8, Energy 5, Materials 4, Communication 3); 22 pre-ASC 842 and 26 ASC 842 fiscal years (FY2015–FY2024); no bank, insurer, REIT or SPAC. **No company of the test set was seen in development**: the demo runs, fixtures, prompt log and the four step-4 mapping-benchmark sets (95 companies, which step 4's code was tuned on) are excluded (`scripts/eval50.config.ts`).
- Two candidates failed step 1 and were replaced by pre-listed alternates (`sample-failures.txt`): HPQ FY2017 (no annual XBRL facts in EDGAR) → ADP FY2018; EA FY2016 (ticker no longer in SEC's ticker file) → OMC FY2017.
- Four ASC 842 years are "by date only" (no balance-sheet lease line found to confirm the regime): AMAT FY2023, ACN FY2022, LMT FY2022, CHTR FY2022.
- Fiscal years follow the app's convention (calendar year of the period end): `hd-fy2016` is Home Depot's year ended 31 Jan 2016.

## 3. Results

### Summary (test set: 48 filings; development set: 2)

| Metric | Test set | Development set |
|---|---|---|
| Runs completed (steps 1–7) | **48 / 48** | 2 / 2 |
| Time, total (median per filing) | 2.2 h (151 s; 54–359 s) | 0.09 h (161 s) |
| LLM calls (median per filing) | 362 (7) | 11 (6) |
| Tokens in + out | 4.93 M + 1.26 M | 0.13 M + 0.04 M |
| Cost (Scaleway, 0.25 € / 1.50 € per M tokens in / out) | **3.12 €** (median 0.06 € per filing) | 0.09 € |
| Calls answered by Gemini (fallback) | 0 | 0 |
| Chunks / failed / retried | 71 / 0 / 0 | 2 / 0 / 0 |
| Items extracted (median per filing) | 275 (5) | 9 (5) |
| Quotes located in the filing by code | 97% | 100% |
| Quotes found verbatim (strict: only whitespace may differ) | 96% | 100% |
| Amounts equal to a figure in their own quote (after unit conversion) | 98% | 100% |
| Items sent to "To decide" | **59%** | 44% |
| Code-rule overrides of the AI | 16 items in 14 filings | 0 |
| Extraction / classification disagreements | 88 | 4 |
| Step-7 checks pass / warn / fail (AI + rules, To-decide applied) | 807 / 85 / 68 | 38 / 2 / 0 |
| NOA = total capital within 0.5 M$ | **25 / 48** | 2 / 2 |
| Median ROIC: reported / AI only / AI + rules (applied) / AI + rules (left out) | 18.1% / 19.1% / 19.1% / 17.6% | 35.4% / 32.8% / 32.8% / 32.6% |
| Filings where AI only ≠ AI + rules (ROIC) | 7 of 47 (max 4.9 points, HD FY2016) | 0 |
| Filings where To-decide items move ROIC by > 1 point | 5 of 47 (max 15.2 points, COP FY2017) | 0 |
| Peers proposed / with figures (step 6, code only) | 288 / 287 | — |

Units: ROIC gaps are percentage points. "Median ROIC" is over the filings where ROIC is meaningful (CHTR FY2022 has negative net operating assets: n/m).

**Development set against the reference sets** (`lib/reference`, scored as in docs/prompt-log.md): NVIDIA FY2015 **5/5 found**, 0 extra, 5/5 source agreement; Symantec FY2015 **2/2 found**, 2 extra to review (IRS audit tax settlement 59; litigation settlement 30 — both seen in earlier runs), 2/2 source agreement.

### By sector and lease regime (test set)

| Group | Filings | Items | Located | To decide | Median ROIC AI + rules | Tie-out ok |
|---|---|---|---|---|---|---|
| Tech | 9 | 42 | 100% | 52% | 35.1% | 6 / 9 |
| Consumer | 10 | 44 | 91% | 59% | 28.1% | 5 / 10 |
| Industrials | 9 | 42 | 93% | 57% | 14.8% | 4 / 9 |
| Health | 8 | 63 | 97% | 71% | 18.0% | 5 / 8 |
| Energy | 5 | 38 | 100% | 45% | 15.5% | 1 / 5 |
| Materials | 4 | 30 | 100% | 53% | 7.1% | 1 / 4 |
| Communication | 3 | 16 | 100% | 75% | 21.1% | 3 / 3 |
| Pre-ASC 842 | 22 | 145 | 99% | 55% | 18.5% | 15 / 22 |
| ASC 842 | 26 | 130 | 94% | 63% | 26.5% | 10 / 26 |

## 4. Stability: the same filing, twice

On 10 test filings drawn with a fixed seed (IBM, KLAC, GD, CSX, NOC, XYL, JNJ, APD, CMCSA, OMC) and on the 2 development filings, step 2 was run a second time (fresh, same prompt), and step 3 was run a second time on the first run's own items.

| | Test set (10 filings) | Development set (2) |
|---|---|---|
| Extraction, strict (same quote and amount): items in both runs / union | 33 / 88 — median 40% per filing | 8 / 12 |
| Extraction, loose (same category and amount ±0.15 M$) | 42 / 79 — median 63% | 9 / 11 |
| Classification: same operating / recurring / treatment | 44 / 56 (79%) — median 92% | 6 / 9 |
| Classification: same treatment only (what moves NOPAT) | 48 / 56 (86%) | 7 / 9 |

**Extraction is not stable.** Two runs of the same prompt on the same filing agree on fewer than half the items when quotes must match, about 60% when only category and amount must. NOC FY2021 is the extreme case: 0/10 strict but 4/6 loose — the same disclosures quoted from different places. The reference items of the development set are the stable part (NVIDIA's five were found in both runs); the variable part is the "extra" items around them, as docs/prompt-log.md already noted on three runs per filing.

**Classification also varies, and on items that matter.** 15 of 65 classifications changed between two runs (all listed in the generated summary). Examples:

- **NVIDIA FY2015, acquisition-related costs (37.4 M$):** this run "operating / recurring / no adjustment"; the second run "non-operating / non-recurring / add back"; the earlier demo run (classify.v1) "non-operating / non-recurring / add back". NVIDIA's two inventory items (59.4 and 32.4 M$) were "no adjustment" in both runs and in the demo run (classify.v1 and v2 agree there); the step-4 reference treats the provisions as an add-back, a decision the analyst takes.
- **Symantec FY2015, litigation settlement (30):** "add back" in one run, "remove" in the other — opposite effects on NOPAT.
- **IBM FY2016:** 5 of 11 changed, e.g. the Venezuela devaluation loss "reclassify" ↔ "add back", the net (gain)/loss on asset sales "add back" ↔ "remove".
- **APD FY2018, gain on sale of assets:** "remove from operating income" ↔ "reclassify".

The classifier's confidence was 0.80–1.00 on all of these. This confirms, on unseen filings, what docs/prompt-log.md found on the validation set: **confidence does not separate the unstable answers from the stable ones**, so it cannot decide alone which items an analyst should see.

## 5. Failures and what caused them

**No run failed.** Every filing completed steps 1–7; no chunk failed, so the once-only retry never fired; no classification or line proposal failed; Gemini was never called as a fallback. (In the smoke test, one IBM chunk had failed on all three models; it succeeded when replayed alone, and did not recur in this run.)

**The main failure is step 4's tie-out without an analyst: 23 of 48 filings leave a residual between NOA and total capital** (from 4.3 M$ at MNST to 35.1 B$ at XOM). The residual is identical in the "reported" scenario, so **none of it comes from the AI's items**: every one is a step-4 mapping question that the desk leaves open for the analyst and never plugs (CLAUDE.md §5). The open questions fall in four groups:

| Cause (step 4 "Needs mapping") | Filings |
|---|---|
| A lease liability (ASC 842 operating, or finance / capital lease) that is not a line of its own: which line holds it? | ANET, COST, DOV, HCA, KHC, LMT, MNST, PSX, VRTX, XYL, MLM |
| A line with a company element or an ambiguous tag: operating or financial? (pensions, investments and long-term receivables, "total other assets", gift-card liability, professional liability, held-for-sale groups, intangible assets) | ACN, APD, BDX, COP, EL, HCA, HON, LULU, MLM, PSX, XOM |
| The income statement has no operating-income tag, or two revenue / net-income tags disagree | ADP, COP, HCA, HON, LIN, PSX, XOM |
| Equity-method income, or non-operating lines no tag explains | DOV, SLB |

(A filing can be in several groups; OTIS FY2023 shows only the residual itself, 135 M$.) These are exactly the questions the desk is designed to put to the analyst; in an AI-only run they stay open, and the figures computed with the residual are flagged by step 7. The remaining "partial" filing is CHTR FY2022, whose net operating assets are negative: ROIC is not meaningful there, by design.

**Other observations**

- **"To decide" is large: 162 of 275 test items (59%).** Reasons (an item can have several): extraction / classification disagreement 88, ambiguous category 65, a failed code check on the amount or its effects 26, a code rule that replaced the AI's answer 16, quote not found 9, a quote naming several years (recurrence rule) 7, other 4. Without an analyst, these items are where the result is least certain; in 5 filings they move ROIC by more than 1 point (COP FY2017 15.2, MRK FY2016 8.9, LMT FY2022 5.4, LULU FY2023 2.3).
- **The code rules rarely change ROIC.** AI only and AI + rules differ in 7 of 47 filings; the largest gap is HD FY2016 (4.9 points). Most rule firings (lease regime, tax items) agree with the AI's own answer.
- **Item adjustments move ROIC little in the median** (|AI + rules − reported| median 0.6 points), but by more than 3 points in 12 filings (up to 20.6 points, COP FY2017); 7 of those 12 are pre-842 years with a lease capitalised, 5 are ASC 842 years where the items alone moved it (EL, KHC, LMT, LULU, NOC).
- **Label quality:** one JNJ FY2017 item came back labelled "This" (the first word of its quote). Code only replaces a label that is the category id; this case passed.
- **Amounts:** 5 items carry `amount_not_in_quote` and 1 `unit_conflict` (flagged by code, sent to "To decide"); the independent amount check agrees on 98%.

## 6. Independent judge: another AI model, of a different family

For each of the 284 items, a second model was asked whether the item is a genuine unusual item and whether its classification is right, from the item's quote and the same filing context the classifier saw (`lib/ai/prompts/judge.v1.ts`, leakage-tested). The judge is **gpt-oss-120b on Scaleway** (OpenAI open-weight family), independent of Qwen, which extracted and classified every item. Its verdicts are stored apart (`data/eval-50/judge-gpt-oss-120b/`, `judge.csv`) and never change a run. A first judge, Gemini 3.5 Flash, stopped at its daily free-tier quota after 20 items; its verdicts are kept as a cross-check (`judge-gemini-3.5-flash/`).

**Run:** 284 / 284 items judged, 0 errors, one call each; 34 min (7 s per item on average); 1.19 M + 0.25 M tokens, **0.33 €** (0.15 € / 0.60 € per M tokens). Every verdict records the judge model.

| Judge's answer (test set, 275 items) | yes | no | unsure |
|---|---|---|---|
| Genuine unusual item | **240 (87%)** | 30 (11%) | 5 (2%) |
| Classification right (treatment in force, after code rules) | **206 (75%)** | 68 (25%) | 1 |

Development set (9 items): 9/9 genuine, 6/9 classifications accepted. The three rejected are NVIDIA's inventory provisions, written-off inventory sold and acquisition-related costs, the same items whose classification varies between runs (section 4).

**The queue catches most of the judge's rejections.** 60 of the 68 rejected classifications (88%) were already in "To decide", so the analyst sees them on the desk. Of the 113 items the desk would show as "Proposed by AI", the judge rejects the classification of 8 (7%). Four of those differ only in wording: ASC 842 lease rows the classifier labelled "already on balance sheet – no adjustment" and the judge "no adjustment", with the same effect. The other four are gains or losses on asset sales (IBM, KHC, XOM, FCX), where the judge wants a different treatment.

**Where the judge disagrees.** The most frequent rejection (22 items) is "no adjustment" where the judge would add the charge back to operating income: inventory provisions, restructuring-type charges and acquisition costs that the classifier treated as recurring. Next are 11 items the classifier reclassified out of operating income (often as tax) where the judge sees no adjustment. Of the 30 items judged "not genuine", 16 are lease-commitment rows: under ASC 842 the leases are already on the balance sheet, so the judge does not count them as unusual items. Every rejection, with the judge's one-line rationale, is listed in [`summary.generated.md`](../data/eval-50/summary.generated.md).

**Cross-check with Gemini 3.5 Flash (20 items both judged: NVIDIA, Symantec, IBM):**

| Question | Same answer | Different |
|---|---|---|
| Genuine unusual item | 19 | 1 |
| Classification right | 18 | 2 |
| Expected treatment | 16 | 4 |

The two judges disagree where the classifier was also unstable. On NVIDIA's inventory provisions, gpt-oss says genuine / wrong / add back, and Gemini says not genuine / right / no adjustment. On IBM's Venezuela devaluation loss, gpt-oss says no adjustment and Gemini says reclassify. Twenty items from three filings is a small cross-check, and two of those filings are the development set.

**Caveats on the judge's own evidence.** The judge must support its verdict with a verbatim quote, but code found that quote in the filing for only 115 of 284 verdicts (40%). Most of the others paraphrase the text. So the judge's verdicts are an AI's opinion with weaker grounding than the extraction's quotes (97% located). That is why [`human-audit.xlsx`](../data/eval-50/human-audit.xlsx) lists every item of 8 test filings drawn with a fixed seed (STZ, MNST, NOC, MRK, COP, PSX, FCX, CHTR), with both judges' answers, for the group to check by hand.

## 7. Limits

- **No analyst on the 50.** "AI + human" is measured only on the 5 hand-validated filings of section 8, as an upper bound; the run files are ready for the group to validate on the desk.
- **The judge is another AI model, of a different family** (gpt-oss-120b), not a human expert. Its own supporting quote was located in the filing for only 40% of verdicts, and it was cross-checked against a second AI judge on 20 items only. Section 8 checks it against a human reference on 5 filings only (77% agreement).
- **Stability rests on 10 test filings**, one repeat each.
- **"To decide" items are applied as proposed** in one scenario and left out in the other; the analyst's actual choice can lie elsewhere (e.g. "change" rather than accept or reject).
- **Assumptions are the code's defaults** (operating cash 2% of sales, lease rates, tax mode, WACC inputs); no analyst changed any of them.
- **Step-4 line proposals were applied unconfirmed**, and the open mapping questions left 23 tie-out residuals; ROIC on those filings is computed with the residual shown, not resolved.
- **Precision and recall of extraction are not measured on the test set**: there is no hand-labelled reference for these 48 filings. The quote and amount checks measure that what was extracted is really in the filing, not that nothing was missed.
- **One model did all the extraction and classification** (Qwen 3.6 via Scaleway); the Gemini fallback was never exercised.
- **Total model cost of the evaluation:** 3.21 € for steps 1–7 (test and development sets), 0.80 € for the stability runs (12 filings: 1.26 M + 0.32 M tokens) and 0.33 € for the judge, **4.34 € in all** (Scaleway prices). The 20 Gemini verdicts are not priced.


## 8. Human validation: 5 filings, 26 items

Five test filings were drawn at random (Arista FY2021, Comcast FY2018, EOG FY2023, Xylem FY2024, Amgen FY2018). For each of their 26 items, a member of the group set a reference treatment with the 10-K open, **without seeing the AI's proposal**; an AI tool was used only to read and summarise the relevant passages. The grids are in [`data/eval-50/human-validation/`](../data/eval-50/human-validation/) (`grille-reference.xlsx`, `grille-validation-5-rapports.xlsx`, `resultats-provisoires.md`).

| Measure | Result |
|---|---|
| Amounts extracted correctly | 26 / 26 |
| Quotes correct / partial / pointing to another sentence with the same figure | 21 / 2 / 3 |
| Items genuinely unusual or relevant among those extracted | 22 / 26 (+1 uncertain) |
| Relevant items missed | 1 confirmed (Comcast, 128 M$); 1 to verify (EOG, 212 M$) |
| AI alone: treatment identical to the reference | **17 / 26 (65%)** |
| AI errors already in "To decide" | **7 / 9 (78%)** |
| Upper bound, AI + analyst (queue resolved perfectly) | 24 / 26 (92%) |
| Judge (gpt-oss-120b) agreeing with the reference | 20 / 26 (77%) |

All the AI's errors concern accounting judgement, given with a confidence of 0.90 to 0.95, never the amounts. The two errors outside the queue are a tax provision and a duplicated restructuring charge. Counting is strict: a "reclassify" for a loss already below operating income, which has the same effect on NOPAT as "no adjustment", counts as a disagreement. Missed items were searched for by keyword, not by a full re-reading. The analyst role (a second member, blind) has not been run, so the AI + analyst figure is an upper bound.

### Answers to the research hypotheses

| Hypothesis | Answer | Evidence |
|---|---|---|
| **H1** · A general-purpose AI can extract the unusual items of a 10-K with high precision on the amounts | **Supported** for the amounts | 26/26 amounts right on the hand-checked sample; 98% of amounts match their quote on the 48 filings. *Limit:* two runs of the same filing return different lists (section 4), and some items appear only in the earnings release (Form 8-K), e.g. Starbucks FY2025. |
| **H2** · The AI's errors concentrate on judgement rather than extraction | **Supported** on the hand-checked sample | AI alone 65% right, every error a judgement error; one classification in five changes between two runs. |
| **H3** · Targeted human validation corrects these errors at a low cost in time | **Partly tested** | The queue holds 7 of 9 AI errors and 88% of the judge's rejections, with 3.4 items to decide per filing; 2 errors escape it; 23 of 48 filings keep step-4 questions for the analyst. Review time was not measured. |

One analyst decision can change the result: for NVIDIA FY2026, adding back only the one-off H20 charge (4.5 B$) instead of all inventory provisions (7.2 B$) moves NOPAT from 110.6 to 114.4 B$ and ROIC from 125.3% to 129.6%.

**Limits of the human validation.** The reference covers five filings and was set by one member of the group; on the 48 filings, the judge remains the only reference, and it agrees with the human reference in 77% of cases. Before real use we would require an independent human check of a larger sample, with no undetected wrong amount.

## Files

| File | Content |
|---|---|
| `data/eval-50/sample.csv`, `sample-failures.txt` | the sample, the step-1 failures and replacements |
| `data/eval-50/runs/*.run.json` | one footnote.run.v1 per filing (empty journal) |
| `data/eval-50/results/*.json` | per filing: timings, meter (calls, tokens), items with their checks, the four scenarios with step 4–7 figures, peers |
| `data/eval-50/stability/*.json` | second extraction and classification, with every change |
| `data/eval-50/metrics.csv` | one row per filing |
| `data/eval-50/judge-gpt-oss-120b/` | the judge's verdict on every item (judge model, tokens, time recorded per verdict) |
| `data/eval-50/judge-gemini-3.5-flash/` | the first judge's 20 verdicts (cross-check) |
| `data/eval-50/judge.csv` | one row per item: the classification, both judges' answers |
| `data/eval-50/human-audit.xlsx` | 8 filings for the human check of the judge, with both judges' answers |
| `data/eval-50/summary.generated.md` | every generated table |
| `data/eval-50/human-validation/` | the hand-validation grids and results of section 8 |
