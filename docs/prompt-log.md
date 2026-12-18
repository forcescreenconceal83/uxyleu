# Prompt log

Each prompt version in `lib/ai/prompts/` and its accuracy on the labelled test set (`data/testset/`).

## Extractor (tool 2) — NVIDIA FY2015 reference set (0001045810-15-000036)

Scored against the 5 hand-checked items in `lib/reference/nvda-fy2015.ts` with `compareWithReference` (`lib/ai/evaluate.ts`). **Found** = amount agreement (same M$ within 0.15). **Source agreement** = the item's primary source is the reference's printed page, counted separately. Extra = proposals not in the reference set (not necessarily wrong; the reference set is not exhaustive).

| Run | Date | Model(s) | Chunk | Calls | Found | Missed | Extra | Source agreement | Tokens in + out | Notes |
|---|---|---|---|---|---|---|---|---|---|---|
| extract v1 · gemini/gemini-3.5-flash · chunk 60k | 2026-10-21 | gemini-3.5-flash | 60k | 1 | 5/5 | 0 | 0 | 4/5 | 55,043 + 886 | **Contaminated**: the schema examples sent with v1 contained reference values (see below). Leases from MD&A p.40, not Note 12 p.76. |
| extract v2 · gemini/gemini-3.5-flash · chunk 60k | 2026-10-21 | gemini-3.5-flash | 60k | 1 | 5/5 | 0 | 0 | 5/5 | 55,131 + 841 | Model quoted Note 12 for the leases itself; code listed MD&A p.40 and p.34 as "also on". One rate-limit wait (2 s). |
| extract v2 · gemini (3.5 + 3.6 fallback) · chunk 15k | 2026-10-21 | gemini-3.5-flash + gemini-3.6-flash | 15k | 4 | 5/5 | 0 | 1 | 5/5 | 56,911 + 1,932 | 2 of 4 calls fell back to 3.6-flash (3.5 rate-limited). Leases quoted from MD&A p.40 by the model; code moved the source to Note 12 p.76. Extra: 0.1 M$ "Net realized gains on investments" whose verbatim quote (Note 2 p.59) is actually stock-based compensation capitalized in inventory — label/quote mismatch the analyst should reject. |
| extract v2 · scaleway/qwen3.6-35b-a3b · chunk 60k | 2026-10-21 | qwen3.6-35b-a3b (Scaleway) | 60k | 1 | 5/5 | 0 | 1 | 5/5 | 54,466 + 7,032 | Single provider after the switch. 105 s for the one call (reasoning effort medium; most output tokens are reasoning). Every quote verified, all confidences 1.0. Extra: 25.0 M$ "Reversal of litigation-related contingent consideration liability" (Note 4 p.65, 3dfx) — real wording, but the reversal reduced goodwill, not income, so the analyst should probably reject it. |
| extract v2 · scaleway/qwen3.6-35b-a3b · chunk 60k · stability run 1 | 2026-10-21 | qwen3.6-35b-a3b | 60k | 1 | 5/5 | 0 | 1 | 5/5 | 54,466 + 6,745 | Fresh cache. 61 s. Extra: 25.0 M$ "Goodwill adjustment related to previously acquired business" (cash flow p.52, 3dfx). **Label = category id and empty rationale on every item** (see below). |
| extract v2 · scaleway/qwen3.6-35b-a3b · chunk 60k · stability run 2 | 2026-10-21 | qwen3.6-35b-a3b | 60k | 1 | 5/5 | 0 | 1 | 5/5 | 54,466 + 6,327 | Fresh cache. 53 s. Same 25.0 M$ goodwill extra (category "other", block id corrected by code). Same label/rationale defect. |
| extract v2 · scaleway/qwen3.6-35b-a3b · chunk 60k · stability run 3 | 2026-10-21 | qwen3.6-35b-a3b | 60k | 1 | 5/5 | 0 | 0 | 5/5 | 54,466 + 6,618 | Fresh cache. 60 s. No extra. Same label/rationale defect. |

### Data leakage check (v1 → v2)

The code path is clean: nothing that builds the request imports `lib/reference` (only `lib/ai/evaluate.ts` and the desk's comparison panel do). But the **JSON schema sent to the provider includes the field descriptions**, and v1's contained evaluation values: `label` example "Inventory provisions charged to cost of sales", `amountAsPrinted` examples "$59.4" and "(16,549)", and example tags "p.29"/"p.51" in the system prompt. v1 is kept unchanged for reproducibility; its result is not a clean measurement. v2 uses neutral examples, and `lib/ai/prompts/leakage.test.ts` now fails if any reference amount, label, quote or page appears in the system prompt, schema or prompt template. The category list and "(report the total)" for operating leases come from the task definition in CLAUDE.md, not from the reference figures.

### What changed in v2

- Prompt (`lib/ai/prompts/extract.v2.ts`): neutral examples; rule 3 "when the same amount is in MD&A and in a Note, quote the Note"; "be thorough rather than conservative: include impairments, investment gains/losses and other non-recurring items even when small".
- Code (`lib/ai/verify.ts`, applies to every prompt version from now on): after verifying the quote, code searches MD&A, the cash flow statement and the Notes for the same printed figure; a Note becomes the primary source and MD&A is listed as "also on"; the model's original citation is kept (`modelSource`). Duplicates across chunks merge with the same preference.
- Chain: when the models able to take a chunk are only rate-limited, the desk waits instead of splitting the chunk (splitting would change the chunk-size experiment).

### Older log format

| Version | Date | Tool | Change | Extraction recall | Extraction precision | Classification accuracy |
|---------|------|------|--------|-------------------|----------------------|-------------------------|
| extract v1 · gemini/gemini-3.5-flash · chunk 60k | 2026-10-21 | 2 · Footnote extractor | First version (`lib/ai/prompts/extract.v1.ts`) | 5/5 NVIDIA FY2015 reference items (contaminated, see above) | 5/5 (0 extra) | — |
| extract v2 · gemini/gemini-3.5-flash · chunk 60k | 2026-10-21 | 2 · Footnote extractor | Neutral examples, Note preferred, less conservative | 5/5 | 5/5 (0 extra) | — |
| extract v2 · gemini (3.5+3.6) · chunk 15k | 2026-10-21 | 2 · Footnote extractor | Same prompt, smaller chunks | 5/5 | 5/6 (1 extra, a mislabel) | — |
| extract v2 · scaleway/qwen3.6-35b-a3b · chunk 60k | 2026-10-21 | 2 · Footnote extractor | Same prompt, new model (Scaleway Qwen 3.6) | 5/5 | 5/6 (1 extra, goodwill reversal) | — |

## Runs

### extract v1 · gemini/gemini-3.5-flash · chunk 60k — NVIDIA FY2015 (0001045810-15-000036), 2026-10-21 (contaminated: see leakage check)

- Chain: gemini-3.5-flash → gemini-3.6-flash → groq/openai/gpt-oss-120b; answered by **gemini-3.5-flash** on the first try.
- Input: Item 7 MD&A + cash flow statement + Notes 1–17, one call (~47.7k estimated tokens).
- Tokens: 55,043 in + 886 out (thinking level low). Time: 14 s.
- Every quote was found in the filing by code (status "AI proposed · quote verified"); no flags.

| Reference item | Reference | AI (code-converted) | Page | Section |
|---|---|---|---|---|
| Inventory provisions | 59.4 M$, p.29 | 59.4 M$ | p.29 ✓ | MD&A |
| Written-off inventory sold | 32.4 M$, p.29 | 32.4 M$ | p.29 ✓ | MD&A |
| Net gain on sale of assets / investments | 16.5 M$, p.51 | 16.5 M$ ("(16,549)" thousand $) | p.51 ✓ | Cash flows |
| Acquisition-related costs | 37.4 M$, p.84 | 37.4 M$ ("(37,355)" thousand $) | p.84 ✓ | Note 16 |
| Operating lease commitments (total) | 241.3 M$, p.76 | 241.3 M$ ("241,311" thousand $) | **p.40** (other page) | MD&A contractual obligations table |

Notes: the lease total was taken from the MD&A contractual-obligations table (p.40), not Note 12 (p.76) where the reference cites it; same figure. Evaluation: found · different source (MD&A p.40 vs Note 12 p.76).

### Stability — extract v2 · scaleway/qwen3.6-35b-a3b · chunk 60k — NVIDIA FY2015, 2026-10-21

Three runs in a row, each through a fresh server-side AI cache (one real Scaleway call per run; chain Scaleway → Gemini backup, Scaleway answered every time).

| Run | Found | Missed | Extra | Source agreement | Time | Tokens in + out |
|---|---|---|---|---|---|---|
| first run (earlier the same day) | 5/5 | 0 | 1 (3dfx contingent-consideration reversal, Note 4 p.65) | 5/5 | 105 s | 54,466 + 7,032 |
| stability 1 | 5/5 | 0 | 1 (3dfx goodwill adjustment, cash flow p.52) | 5/5 | 61 s | 54,466 + 6,745 |
| stability 2 | 5/5 | 0 | 1 (same, category "other") | 5/5 | 53 s | 54,466 + 6,327 |
| stability 3 | 5/5 | 0 | 0 | 5/5 | 60 s | 54,466 + 6,618 |

- **Stable:** the 5 reference items, their amounts (code-converted), quotes and primary sources were identical in all four runs; every quote was verified in the filing.
- **Unstable:** the one extra item (the 25.0 M$ 3dfx liability reversal, which reduced goodwill rather than income) appears in 3 of 4 runs, under different categories and sources.
- **Defect (stability runs 1–3):** Qwen put the category id in `label` (e.g. "inventory_writedown") and left `rationale` empty on every item; the first run had proper labels and rationales. The ledger then shows category ids as titles and "Why it was flagged" is blank. To fix next: a code check that flags such items, and/or a prompt v3 that orders and describes the fields more explicitly; re-run this stability test after the fix.

## Extract v3 / v4 and Explain v1 / v2 — validation, 2026-10-21

All runs: chunk 60k, one call each, chain Scaleway qwen3.6-35b-a3b → Gemini Flash (Scaleway answered every call), fresh server-side AI cache per run. NVIDIA scored against `lib/reference/nvda-fy2015.ts` (5 items), Symantec against `lib/reference/symc-fy2015.ts` (2 items: restructuring 252 M$, income statement p.48 / Note 6 p.62; leases 442 M$, Note 7 p.63). Items outside a reference set are "extra – to review", not errors. **Label quality** = items with a real label (no `label_missing`) and a summary (no `summary_missing`).

### Extraction

| Run | Prompt / checks | Found | Missed | Extra (to review) | Source agreement | Label quality | Quotes verified | Tokens in + out | Time |
|---|---|---|---|---|---|---|---|---|---|
| NVIDIA FY2015 · 1 | extract.v3 | 5/5 | 0 | 0 | 5/5 | labels 4/5, summaries 5/5 | 5/5 | 54,705 + 7,391 | 79 s |
| NVIDIA FY2015 · 2 | extract.v3 | 5/5 | 0 | 1 (3dfx 25.0 M$ liability reversal, Note 4) | 5/5 | 6/6, 6/6 | 6/6 | 54,705 + 7,066 | 68 s |
| NVIDIA FY2015 · 3 | extract.v3 | 5/5 | 0 | 1 (3dfx legal expenses 5.6 M$, Note 4) | 5/5 | 5/6, 6/6 | 6/6 | 54,705 + 9,005 | 127 s |
| Symantec FY2015 | extract.v3 | 2/2 | 0 | 1 (Digital River settlement 30 M$, Note 13) | 2/2 | 2/3, 3/3 | 3/3 | 45,084 + 6,265 | 57 s |
| Microsoft FY2025 | extract.v3 | n/a (no reference set) | — | 5 items | — | 5/5, 5/5 | 4/5 | 52,399 + 8,540 | 72 s |
| NVIDIA FY2015 | extract.v4 · verify.v1 | 5/5 | 0 | 2 (3dfx goodwill adjustment 25.0 M$; 3dfx legal 5.6 M$) | 5/5 | 6/7, 7/7 | 7/7 | 54,739 + 11,795 | 129 s |
| Symantec FY2015 · a | extract.v4 · verify.v1 | 2/2 | 0 | 2 (GSA accrual 25 M$, Note 7; Digital River 30 M$, Note 13) | 0/2 (MD&A p.28, p.40) | 4/4, 4/4 | 4/4 | 45,120 + 8,067 | 66 s |
| Symantec FY2015 · b | extract.v4 · verify.v2 | 2/2 | 0 | 1 (GSA accrual 25 M$) | 2/2 (Note 6 p.62, Note 7 p.63) | 3/3, 3/3 | 3/3 | 45,120 + 5,488 | 41 s |
| Apple FY2024 | extract.v4 · verify.v1 | n/a | — | 1 item: State Aid tax charge 10,246 M$ (Note 7 p.40, "(In millions)" table) | — | 1/1, 1/1 | 1/1 | 27,147 + 5,004 | 36 s |

Findings:
- **Labels:** v3/v4 fixed the v2 defect (category id as label, empty rationale) in all 9 runs. The remaining `label_missing` cases are all the lease row named "Operating leases", which is the category id written out; code names it from the filing ("Operating leases", footnote marker "(2)" stripped since verify.v2).
- **Recall varies on non-reference items:** the Symantec litigation items appear in some runs only (Digital River 30 M$ in 2 of 3, GSA 25 M$ in 2 of 3). The Intellectual Ventures patent verdict ($17 M, Note 7 p.64, not accrued) was never extracted.
- **Hybrid quote caught by code (Microsoft):** the model joined the MD&A label "Net recognized losses on investments" to the three values of the Note 3 row; neither exists as printed, so the item is "Unverified" (quote not found).
- **Effects:** the model answered "unclear" for most NOPAT / invested-capital directions (all 7 NVIDIA v4 items). Since verify.v2 code derives them from the proposed adjustment (`EFFECTS_OF`, docs/decisions.md) and flags contradictions.
- **Sources (verify.v2):** a short table figure ("$252", "$442") now counts as the same disclosure when the row label shares at least two words with the item; Symantec moved from 0/2 to 2/2 source agreement. NVIDIA unchanged.
- **Units (verify.v2, extract.v4):** on Apple FY2024 text, "$10.2 billion" (MD&A p.25) → 10,200.0 M$ and "$15.6 billion" lease obligations (MD&A p.25) → 15,600.0 M$, flagged `unit_conflict` when the model says millions. v4's own Apple run quoted the "(In millions)" table and was already right.
- **Company name:** EDGAR returns the current registrant name; the v3/v4a Symantec runs and explain.v1/v2a prompts were told "Gen Digital Inc.". Fixed: the name at the filing date ("SYMANTEC CORP") from `formerNames`. Extraction summaries were not affected (they say "the company" / "Symantec").

### Explanations (on demand)

| Item | Prompt | Status | Quotes verified | Names not in filing | Tokens in + out | Time |
|---|---|---|---|---|---|---|
| Symantec restructuring 252 M$ | explain.v1 (name "Gen Digital Inc.") | partly unverified | 3/3 | "Gen Digital" | 2,715 + 3,385 | 29 s |
| Symantec Digital River settlement 30 M$ | explain.v1 | verified | 2/2 | — | 849 + 3,106 | 25 s |
| Symantec IV patent verdict 17 M$ (analyst-supplied item: quote taken from Note 7 p.64 by the analyst, not extracted by the AI) | explain.v1 | verified | 3/3 | — | 3,041 + 6,272 | 52 s |
| Symantec leases 442 M$ | explain.v1 | verified | 3/3 | — | 2,950 + 5,605 | 46 s |
| NVIDIA leases 241.3 M$ | explain.v1 | verified | 3/3 | — | 3,670 + 4,861 | 84 s |
| Symantec restructuring 252 M$ (Note 6 p.62) | explain.v2 · name "SYMANTEC CORP" | verified | 3/3 | — | 2,763 + 4,418 | 29 s |
| Symantec GSA litigation accrual 25 M$ | explain.v2 | verified | 3/3 | — | 3,012 + 4,730 | 35 s |
| Symantec IV patent verdict 17 M$ (analyst-supplied) | explain.v2 | verified | 3/3 | — | 3,089 + 3,469 | 20 s |
| Symantec leases 442 M$ (Note 7 p.63) | explain.v2 | verified | 3/3 | — | 2,996 + 5,017 | 36 s |
| NVIDIA leases 241.3 M$ | explain.v2 | verified | 3/3 | — | 3,713 + 3,851 | 55 s |

- Explanation verification rate: v1 14/14 quotes (100%), v2 15/15 (100%). Quote checks alone missed the "Gen Digital" sentence: **names in the prose are now checked against the text sent** (`ungroundedNames`); this flags v1's restructuring explanation and nothing in v2.
- explain.v2 also adds the rule "refer to the company only by the name given"; with the wrong name in the prompt (before the fix) v2 still wrote "Gen Digital Inc.", so the cause was our prompt input, not the model's memory.
- The Digital River item was not extracted in the run used for v2, so its v2 explanation is missing; its v1 explanation is verified.


## Classifier (tool 3) — classify.v1, validation, 2026-10-25

One call per item, chain Scaleway qwen3.6-35b-a3b → Gemini Flash (Scaleway answered every call). Filing text = the item's Note or MD&A subsection plus the related statement line or Note (`buildExplainContext`, ≤ 20k tokens; 1.5k–5.6k tokens in practice). Input = the items accepted in step 2 of the demo runs (NVIDIA, Symantec) and of a new Apple FY2024 run (extract.v4, 1 call, 27,147 + 6,620 tokens, 39 s; its two step-2 accepts are **validation decisions, to be redone by the group**). NVIDIA's 3dfx legal expenses and Symantec's GSA accrual are still undecided in step 2; they were classified too, so the demo needs no model call if the analyst accepts them. Threshold 0.75 (default). **No labelled test set yet, so no accuracy figure**: the rows below are what the AI proposed, not a score.

| Filing | Item | AI alone: operating / recurring / treatment | Code rule | Conf. | Queue | Supporting quote verified | NOPAT / IC (code) | Tokens in + out | Time |
|---|---|---|---|---|---|---|---|---|---|
| NVIDIA FY2015 | Inventory provisions 59.4 M$ (MD&A p.29) | operating / recurring / no adjustment | — | 90% | Proposed by AI | yes (MD&A p.29) | — / — | 5,552 + 2,577 | 30 s |
| NVIDIA FY2015 | Previously written-off inventory sold 32.4 M$ (MD&A p.29) | operating / recurring / no adjustment | — | 90% | Proposed by AI | yes (MD&A p.29) | — / — | 5,553 + 2,519 | 12 s (2nd try) |
| NVIDIA FY2015 | Net gain on sale of long-lived assets and investments 16.5 M$ (cash flows p.51) | non-operating / non-recurring / remove from operating income | — | 95% | Proposed by AI | yes (cash flows p.51) | ▼ / — | 2,886 + 1,734 | 11 s |
| NVIDIA FY2015 | Operating leases 241.3 M$ (Note 12 p.76) | operating / recurring / capitalise (pre-ASC 842) | lease ASC 840, agrees | 100% | Proposed by AI | yes, after code removed a copied line tag (Note 12 p.76) | ▲ / ▲ | 3,778 + 3,175 | 20 s |
| NVIDIA FY2015 | Acquisition-related costs 37.4 M$ (Note 16 p.84) | non-operating / non-recurring / add back | — | 90% | Proposed by AI | yes (Note 16 p.83) | ▲ / — | 3,606 + 2,341 | 12 s |
| NVIDIA FY2015 | 3dfx legal expenses 5.6 M$ (Note 4 p.65; step 2 undecided) | operating / non-recurring / add back | — | 90% | Proposed by AI | yes (Note 4 p.65) | ▲ / — | 1,474 + 2,375 | 12 s |
| Symantec FY2015 | Restructuring, separation, and transition 252 M$ (Note 6 p.62) | operating / non-recurring / add back | — | 90% | Proposed by AI | yes (Note 6 p.62) | ▲ / — | 2,824 + 2,519 | 41 s |
| Symantec FY2015 | Operating lease commitments 442 M$ (Note 7 p.63) | operating / recurring / capitalise (pre-ASC 842) | lease ASC 840, agrees | 100% | Proposed by AI | yes (Note 7 p.63) | ▲ / ▲ | 3,058 + 1,864 | 27 s |
| Symantec FY2015 | GSA litigation accrual 25 M$ (Note 7 p.64; step 2 undecided) | non-operating / non-recurring / add back | — | 90% | Proposed by AI | yes (Note 7 p.64) | ▲ / — | 3,073 + 2,431 | 12 s |
| Apple FY2024 | One-time income tax charge, State Aid Decision 10,200 M$ (Note 7 p.40) | non-operating / non-recurring / reclassify (tax) | tax rule, agrees | 95% | Proposed by AI | yes (Note 7 p.40) | ▲ / — | 3,783 + 3,428 | 17 s |
| Apple FY2024 | Lease liabilities, total undiscounted 13,518 M$ (Note 8 p.42) | operating / recurring / already on balance sheet | lease ASC 842, agrees | 100% | Proposed by AI | yes (Note 8 p.42) | — / — | 2,085 + 1,831 | 8 s |

Findings:
- **The queue stayed empty at 0.75.** Every confidence was 0.90–1.00, so nothing went to "To decide" by confidence, and no code rule had to override the AI. Qwen's confidence does not separate the debatable items (inventory, acquisition costs) from the clear ones (leases). At a threshold of 0.95, the six items at 0.90 would be queued. Whether to raise the default is for the group to decide: CLAUDE.md §9.2 needs at least one item in the queue for the demo.
- **Debatable answers for the analysts:** both NVIDIA inventory items came back "operating / recurring / no adjustment", against the extraction's add back / remove (the filing shows three years of similar amounts; CLAUDE.md §5 asks to show both effects and the analyst's choice). Acquisition costs and the GSA accrual came back "non-operating"; restructuring and the 3dfx legal costs "operating". All need labels.
- **Apple FY2024:** step 2 had tagged the State Aid charge as category "litigation". The classifier itself answered non-operating tax reclassification, and the tax rule agreed. The override path (AI says operating litigation → rule forces the tax treatment) is covered by a unit test on Apple's wording (`lib/classify/classify.test.ts`).
- **Code fix during validation:** the model copied the line tag into its quote ("[b849 · p.76 · table] Total | $241,311"), so the quote was not found. Code now strips a leading tag before checking, and flags it (`line_tag_removed`).
- **One failed call:** NVIDIA's 32.4 M$ item failed once (Qwen provider error after ~255 s; no time left for Gemini). It answered on the retry in 12 s.


## Extract v5 and Line classifier mapline.v1 — step-4 robustness, 2026-10-26

### What changed

- **extract.v5** (`lib/ai/prompts/extract.v5.ts`, now current): a category **tax_item** — one-off income tax items, mostly in the income-taxes Note and its rate reconciliation (valuation-allowance releases or charges, one-time transition or repatriation taxes, remeasurement for a change in tax law, settlements, recoveries of past tax benefits ordered by a government) — and the adjustment **"reclassify out of income tax"**. Everything else is unchanged from v4. Why: Airbnb FY2023's effective rate is −128% (a 2.9 B$ valuation-allowance release); v4 had no tax category, so the item could not reach step 4 to be taken out of tax. Code still decides the direction (a release is a benefit) and the tax rule keeps the item out of operating income.
- **mapline.v1** (`lib/ai/prompts/mapline.v1.ts`, new): proposes "operating" or "financing" for one balance-sheet line that has no standard XBRL tag and that no code rule classifies, from the line as printed, its company element and the Note that describes it (`lib/ai/maplineContext.ts`). Returns side, confidence, a one-line rationale and a quote that code checks (`locateQuote`); an unverified quote is shown and must be confirmed with a note.

### Leakage check

`lib/ai/prompts/leakage.test.ts` now covers v5 and mapline.v1: no NVIDIA or Symantec reference value, label, quote or page, no Apple State Aid wording, no Airbnb figures or name (v5's wording avoids "State Aid"), and for mapline.v1 no PTC line, figure or element. All pass.

### Runs

- **extract.v5 on Airbnb FY2023** (0001559720-24-000006), scaleway/qwen3.6-35b-a3b, chunk 60k, 1 call (34 s), 2026-10-26: 2 items. **"Release of valuation allowance on deferred tax assets", $2.9 billion, category tax_item, Note 14 p.97, quote verified**; the classifier answered "reclassify (tax)" and the tax rule agreed. The other item, "Business and operational taxes" $991 million (MD&A p.59), was classified "add back to operating income": debatable (an operating cost of the business), left for the analyst. With the release taken out (−2,900.0, as printed "$2.9 billion"), the effective rate is (−2,690 + 2,900) / 2,102 = 10.0%, and step 4 goes back to the effective rate.
- v5 was **not rerun on the NVIDIA and Symantec reference sets** this round: it only adds a category and an adjustment, and the leakage test passes. A rerun on the reference sets is the next validation step.
- **mapline.v1 on the mapping benchmark** (docs/mapping-benchmark.md): 105 proposals on the held-out sets A, B and C (both periods), all from Qwen; 61 quotes verified (58%); 10 "financing"; median confidence 0.95. No labelled ground truth, so no accuracy yet; debatable answers are listed in the benchmark doc (Tesla's digital assets as operating; Hormel's affiliates line changing side between the two years). 6 calls failed (every model in the chain errored: Kroger, Emerson, Danaher) and 2 were refused by code (PepsiCo: the label sent was not the printed one; fixed since).


## Extract v5 on the reference sets, 2026-10-27

Three fresh runs per filing (`npm run eval:extract`, `scripts/extract-eval.script.ts`), chunk 60k, one call each, all answered by scaleway/qwen3.6-35b-a3b; scored with `compareWithReference` against `lib/reference/`. Precision is against the reference set: an extra item is not necessarily wrong, it is one the analyst reviews.

| Run | Found (recall) | Extra (to review) | Precision vs the reference set | Source agreement | Quotes verified | Tokens in + out | Time |
|---|---|---|---|---|---|---|---|
| NVIDIA FY2015 · 1 | 5/5 | 0 | 5/5 | 5/5 | 5/5 | 54,843 + 8,411 | 56 s |
| NVIDIA FY2015 · 2 | 5/5 | 1 (3dfx 25.0 M$ liability reversal, Note 4) | 5/6 | 5/5 | 6/6 | 54,843 + 11,245 | 80 s |
| NVIDIA FY2015 · 3 | 5/5 | 2 (3dfx 25.0 M$; tax item: lapse of statute of limitations on unrecognized tax benefits 6.0 M$, Note 13) | 5/7 | 5/5 | 7/7 | 54,843 + 8,384 | 78 s |
| Symantec FY2015 · 1 | 2/2 | 2 (tax item: IRS audit settlement benefit 59; Digital River settlement 30, Note 13) | 2/4 | 2/2 | 4/4 | 45,224 + 7,310 | 82 s |
| Symantec FY2015 · 2 | 2/2 | 2 (tax item: IRS audit and other settlements 108, MD&A; GSA accrual 25, Note 7) | 2/4 | 2/2 | 4/4 | 45,224 + 7,930 | 61 s |
| Symantec FY2015 · 3 | 2/2 | 2 (tax item: settlement benefit 59; GSA accrual 25) | 2/4 | 2/2 | 4/4 | 45,224 + 8,541 | 55 s |

Against v4 (2026-10-21: NVIDIA 5/5 with 2 extras; Symantec 2/2 with 1–2 extras): **no regression in recall or source agreement**; v5 stays the default. The new tax_item category adds extras: a Symantec tax-settlement benefit in all three runs, and once a small NVIDIA item. They are real one-off tax items; whether the group adds them to the reference sets is open.

## Confidence does not separate the hard cases (classifier and mapline.v1)

The median confidence of the 105 mapline.v1 proposals on the mapping benchmark is **0.95**, the same pattern as the classifier (every item 0.90–1.00, 2026-10-25). The debatable answers came with the same high confidence as the clear ones (Tesla's digital assets "operating" at 70–80%, Hormel's affiliates line operating one year and financing the other, both 70–75%). So confidence cannot route items alone: every AI line proposal is confirmed by the analyst (it blocks Confirm step 4), and code rules decide wherever the words allow.


## mapline.v2 — the calculation parent, set D, 2026-10-27

- **What changed** (`lib/ai/prompts/mapline.v2.ts`, now in use): the line comes from the filing's own XBRL structure, so the prompt also gets the total it adds into ("adds into (calculation parent): Total current liabilities"). Everything else is unchanged from v1. Leakage test extended (no PTC, Tesla or Hormel wording or figures).
- **Run** (mapping benchmark set D, first measurement, scaleway/qwen3.6-35b-a3b, both periods): 26 proposals, 16 quotes verified (62%), 5 "financing". No labelled ground truth; spot checks plausible (pensions, advertising-fund lines, deferred rent, vehicle pooling costs → operating; notes payable to banks, line of credit → financing). Debatable: Ulta's deferred compensation plan assets operating one year and financing the other, both at 90%; Church & Dwight's business acquisition liabilities operating (80–90%). Confidence again does not separate them (see above).

## Classifier classify.v2 and the recurrence signal, 2026-11-11

- **Why:** on NVIDIA FY2026 (0001045810-26-000021), classify.v1 called the inventory provision release non-recurring / remove from operating income (90%), though its quote reports it for two fiscal years. The analyst made it recurring / no adjustment.
- **What changed** (`lib/ai/prompts/classify.v2.ts`, now in use; v1 kept): v1 plus two general rules:
  - an item reported for several fiscal years is a sign it recurs, unless the text calls it unusual or one-off, and items tied to a specific event (acquisition-related costs, restructuring, impairments, litigation, gains on sale) stay non-recurring when the text links them to that event;
  - a release or recovery of a provision follows the provisions it reverses.
- **Code rule** (`lib/classify/recurrence.ts`, docs/decisions.md): a non-recurring answer whose quote lists two or more fiscal years (sentences only) goes to "To decide" with the reason "reported in several years: check whether it recurs". The answer and its confidence are kept as given.
- **Leakage check:** v1 and v2 contain no reference value or wording, no Apple wording and no NVIDIA FY2026 wording or figure (`leakage.test.ts`).
- **Run:** `npm run eval:classify` on the stored v1 classifications of the demo runs (NVIDIA FY2015, Symantec FY2015, Apple FY2024) and of the analyst's NVIDIA FY2026 run (export, read only), against classify.v2 + the rule. Chain scaleway/qwen3.6-35b-a3b → Gemini, one call per item; threshold 0.75; "analyst" = the decision in the run's journal.

| Filing | Item | classify.v1 (stored) | classify.v2 | Recurrence rule on v1 / v2 | Queue v1 → v2 | Analyst | v2 vs analyst |
|---|---|---|---|---|---|---|---|
| NVIDIA FY2015 | Inventory provisions | op / recurring / no adjustment · 90% | same · 100% | — / — (recurring) | To decide → To decide | not decided | — |
| NVIDIA FY2015 | Written-off inventory sold | op / recurring / no adjustment · 90% | same · 95% | — / — | To decide → To decide | op / non-recurring / remove | differs (v1 too) |
| NVIDIA FY2015 | Net gain on sale of long-lived assets and investments | non-op / non-recurring / remove · 95% | same · 90% | — / — | Proposed → Proposed | same as AI | agrees |
| NVIDIA FY2015 | Operating leases | op / recurring / capitalise · 100% | same · 100% | — / — | Proposed → Proposed | same as AI | agrees |
| NVIDIA FY2015 | Acquisition-related costs | **non-op** / non-recurring / add back · 90% | **op** / non-recurring / add back · 90% | — / — | To decide → To decide | non-op / non-recurring / add back | **regression on operating** (treatment unchanged) |
| Symantec FY2015 | IRS audit settlement (tax) | non-op / recurring / reclassify · 95% | same · 95% | — / — | To decide → To decide | not decided | — |
| Symantec FY2015 | Restructuring, separation and transition | op / non-recurring / add back · 90% | same · 90% | — / — | Proposed → Proposed | same as AI | agrees |
| Symantec FY2015 | Operating leases | op / recurring / capitalise · 100% | same · 100% | — / — | Proposed → Proposed | same as AI | agrees |
| Symantec FY2015 | GSA litigation accrual | non-op / non-recurring / add back · 90% | same · 90% | — / — | To decide → To decide | not decided | — |
| Symantec FY2015 | Download-insurance litigation settlement | op / non-recurring / add back · 95% | same · 90% | — / — | To decide → To decide | not decided | — |
| Apple FY2024 | State Aid Decision (tax) | non-op / non-recurring / reclassify · 100% | same · 95% | — / — | Proposed → Proposed | not decided | — |
| Apple FY2024 | Lease liabilities | op / recurring / already on balance sheet · 100% | same · 95% | — / — | Proposed → Proposed | not decided | — |
| NVIDIA FY2026 | Provisions for inventory and excess purchase obligations (7.2 B$) | op / non-recurring / add back · 80% | **op / recurring / no adjustment** · 90% | **fires** / — | To decide → To decide | op / non-recurring / add back | **regression** |
| NVIDIA FY2026 | Provision release (1.5 B$) | op / non-recurring / remove · 90% | **op / recurring / no adjustment** · 95% | **fires** / — | To decide → To decide | op / recurring / no adjustment (changed) | **fixed** |
| NVIDIA FY2026 | Impairments and unrealized losses on non-marketable equity securities | non-op / recurring / reclassify · 90% | same · 90% | — / — | To decide → To decide (still "disagree") | non-op / recurring / no adjustment (changed) | differs, as v1 (kept for the demo) |
| NVIDIA FY2026 | Valuation allowance release (tax) | non-op / non-recurring / reclassify · 95% | same · 90% | — / — | Proposed → Proposed | same as AI | agrees |
| NVIDIA FY2026 | Acquisition-related and other costs | non-op / non-recurring / add back · 90% | same · 95% | — / — | To decide → To decide | same as AI | agrees |

Findings:
- **The target item is fixed:** v2 makes the 1.5 B$ release recurring / no adjustment, like the analyst. On the v1 answer, the rule alone would have sent it to the analyst with the specific reason.
- **One regression in treatment:** NVIDIA FY2026's 7.2 B$ inventory provisions flip to recurring / no adjustment. The analyst kept v1's add back. Both rules point that way (several years; the release recurs, so the provisions do), but the quote ties 4.5 B$ of it to one product's excess inventory: rule 5's exception lists event types, and this event is not one of them. It stays in "To decide" (extraction and classification disagree), so nothing reaches step 4 without the analyst.
- **One regression in a label, not in a figure:** NVIDIA FY2015's acquisition-related costs come back operating instead of non-operating; the treatment (add back) and so NOPAT do not change. One call per version, so this may be sampling noise; not tested for stability.
- **Reference treatments:** no change on NVIDIA FY2015 or Symantec FY2015 (every treatment identical). Apple unchanged. The kept mistake (NVIDIA FY2026 impairments, reclassify vs the analyst's no adjustment) is unchanged.
- **Queue:** no item newly lands in "To decide" and none leaves it. The two NVIDIA FY2026 inventory items stay there for a new reason, "extraction and classification disagree".
- **The rule never fired on v2's answers:** v2 itself answers "recurring" wherever a quote lists several years. It is the safety net when the model still says non-recurring.
- **Saved runs:** they keep their stored v1 classifications and decisions (no field, same queue). v2 applies to new classifications and to "Regenerate".

## Rule "below operating income" and explain.v3, 2026-11-11

- **Why:** on NVIDIA FY2026 (0001045810-26-000021) the classifier proposed adjustments for two items recognized below operating income, and explain.v2 an add back for the first:
  - impairments and unrealized losses on non-marketable equity securities, 101 M$;
  - gains on equity securities, 8.9 B$.

  Step 4's location rule placed the first **inside** operating income by nature: there is no calculation detail under other income, and the sentence that places it has no amount. The second came out unclear.
- **What changed:**
  - code rule `below-operating-income` (`lib/classify/belowOperatingIncome.ts`, docs/decisions.md): non-operating / no adjustment, with wording or XBRL evidence. Step 4 locates such an item below operating income; step 7 warns if it is adjusted anyway.
  - **explain.v3** (v2 kept) is told the classification in force and must not contradict it.
  - classify.v2 itself is unchanged.
- **Leakage check:** explain.v3 (with and without a classification block) contains no reference, Apple or NVIDIA FY2026 wording or figure.
- **Run:** `npm run eval:rule` on the demo runs (NVIDIA FY2015, Symantec FY2015, Apple FY2024) and the analyst's NVIDIA FY2026 run. That run's export had 6 items; the 7th (the 8.9 B$ gain) was taken from the server's extraction cache, with the journal from the export, read only.
  - Classify answers: classify.v2 from the cache, no new call. "Before" is the AI's answer, which the rule keeps visible.
  - Explain: v3 one call per item; v2 from the stored explanation, else the cache or a call.
  - Step 4: placed on the classification in force (the analyst's when decided).

| Filing | Item | classify.v2 (AI) | Rule · evidence | In force after | Queue before → after | explain.v2 → v3 | Step 4 before → after | Analyst |
|---|---|---|---|---|---|---|---|---|
| NVIDIA FY2015 | Inventory provisions | op / recurring / no adj. | — | same | To decide → To decide | add back → **no adjustment** | not adjusted → same | not decided |
| NVIDIA FY2015 | Written-off inventory sold | op / recurring / no adj. | — | same | To decide → To decide | remove → remove | inside (by nature) → same | op / non-recurring / remove |
| NVIDIA FY2015 | Net gain on sale of long-lived assets and investments | non-op / non-recurring / remove | — | same | Proposed → Proposed | add back → **remove** | unclear → same | same as AI |
| NVIDIA FY2015 | Operating leases | op / recurring / capitalise | lease rule | same | Proposed → Proposed | capitalise → capitalise | — | same |
| NVIDIA FY2015 | Acquisition-related costs | op / non-recurring / add back | — | same | To decide → To decide | add back → add back | inside (by nature) → same | non-op / non-recurring / add back |
| Symantec FY2015 | IRS audit settlement (tax) | non-op / recurring / reclassify | tax rule | same | To decide → To decide | add back → no adjustment | — | not decided |
| Symantec FY2015 | Restructuring, separation and transition | op / non-recurring / add back | — | same | Proposed → Proposed | add back → add back | inside (structure) → same | same |
| Symantec FY2015 | Operating leases | op / recurring / capitalise | lease rule | same | Proposed → Proposed | capitalise → capitalise | — | same |
| Symantec FY2015 | GSA litigation accrual | non-op / non-recurring / add back | — | same | To decide → To decide | add back → add back | inside (by nature) → same | not decided |
| Symantec FY2015 | Download-insurance settlement | op / non-recurring / add back | — | same | To decide → To decide | add back → add back | inside (by nature) → same | not decided |
| Apple FY2024 | State Aid Decision (tax) | non-op / non-recurring / reclassify | tax rule | same | Proposed → Proposed | add back → no adjustment | — | not decided |
| Apple FY2024 | Lease liabilities | op / recurring / already on balance sheet | lease rule | same | Proposed → Proposed | already on balance sheet → **no adjustment** | — | not decided |
| NVIDIA FY2026 | Inventory provisions 7.2 B$ | op / recurring / no adj. | — | same | To decide → To decide | add back → add back | inside (by nature) → same | op / non-recurring / add back |
| NVIDIA FY2026 | Provision release 1.5 B$ | op / recurring / no adj. | — | same | To decide → To decide | capitalise → **no adjustment** | — | op / recurring / no adj. (changed) |
| NVIDIA FY2026 | **Gains on equity securities 8.9 B$** | non-op / recurring / **remove** | **fires · XBRL** `us-gaap:GainLossOnInvestments` = 8,918 | non-op / recurring / **no adjustment** | Proposed → **To decide** (rule replaced the AI) | add back → **no adjustment** | **unclear → not adjusted** | not decided |
| NVIDIA FY2026 | **Impairments on non-marketable equity 101 M$** | non-op / recurring / **reclassify** | **fires · wording** (supporting quote): "Gains and losses on these investments, realized and unrealized, are recognized in Other income, net on our Consolidated Statements of Income." | non-op / recurring / **no adjustment** | To decide → To decide (+ rule replaced the AI) | add back → **no adjustment** | not adjusted → same | non-op / recurring / no adj. (changed) |
| NVIDIA FY2026 | Valuation allowance release (tax) | non-op / non-recurring / reclassify | tax rule | same | Proposed → Proposed | add back → no adjustment | — | same |
| NVIDIA FY2026 | Acquisition-related and other costs | non-op / non-recurring / add back | — | same | To decide → To decide | add back → **no adjustment** | inside (by nature) → same | same as AI (add back) |

Findings:
- **The rule fires on exactly the two items:**
  - the 8.9 B$ gain by its **XBRL** amount (no sentence places it);
  - the 101 M$ impairment by the **wording** of the AI's verified supporting quote. Its own quote is a table row, and its amount has no matching fact.

  It touches none of the other 16 items. No reference treatment of NVIDIA FY2015 or Symantec FY2015 changes, and no classification other than those two changes.
- **Queue:** one item newly lands in "To decide": the 8.9 B$ gain (the rule replaced the AI's "remove"). The impairment was already there.
- **Step 4:** the gain is no longer a location question (unclear → not adjusted). Under the AI's own "remove", an "inside" answer would have cut NOPAT by 8.9 B$. The impairment, which step 4 placed inside by nature, is no longer adjusted.
- **explain.v3** follows the classification in force on 13 of 18 items. v2 contradicted it on 8 (for example "add back" for the 8.9 B$ gain and for the impairment, "capitalise" for the provision release).
- **The 5 where v3 doesn't follow the classification:**
  - NVIDIA FY2026 acquisition-related costs: "no adjustment" against the add back in force. **One regression**, from one call: possibly noise, not tested for stability.
  - Apple's lease liabilities: "no adjustment" against "already on balance sheet – no adjustment". Same effect: nothing.
  - Three tax items (Symantec's IRS settlement, Apple's State Aid, NVIDIA's valuation allowance): "no adjustment" against "reclassify (tax)". The explanation schema has no reclassify option (it predates the tax category), so v3 can't name it.
- **Saved runs** keep their stored classifications and explanations. The rule and v3 apply to new classifications and new explanations.

## Evaluation on 50 filings (extract.v5, classify.v2, mapline.v2), 2026-11-22

Steps 1–7 with no analyst on 2 development + 48 unseen test filings: see [evaluation-50.md](evaluation-50.md). Test set: 48/48 runs completed, 275 items, 97% of quotes located, 98% of amounts equal to a figure in their quote, 59% of items in "To decide", 3.12 € in Scaleway tokens. Development set: NVIDIA 5/5 and Symantec 2/2 reference items found. Stability on 10 test filings: 40% of items found in both runs (strict, median), 79% of classifications identical; NVIDIA's acquisition-related costs went "add back" (demo run, classify.v1) → "no adjustment" (this run) → "add back" (second run). Independent judge (gpt-oss-120b, Scaleway, 0.33 €): 87% of test items judged genuine, 75% of classifications accepted; 60 of the 68 rejected classifications were already in "To decide". Human audit of the judge pending.
