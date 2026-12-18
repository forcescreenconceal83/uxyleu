# Step 4 mapping coverage benchmark

How often step 4 maps a 10-K's balance sheet and income statement with nothing left for the analyst to settle, on companies never used while building it. Rerun with `npm run benchmark:mapping` (rules only), `BENCH_SET=A,B,C BENCH_AI=1 npm run benchmark:mapping` (with AI proposals: model calls). The script is `scripts/mapping-benchmark.script.ts`; it uses the same `lib/` code as the desk.

## Method

- **Companies.** Operating companies across sectors and years, never used in development: not in `docs/`, `test/`, `lib/`, `data/demo-runs`, `data/testset`, and not among the companies opened on the desk during development (`data/cache/sec-submissions`). Excluded on purpose: Microsoft, Intel, AMD, ExxonMobil, Nike, Meta, BlackBerry, Aquestive, Caterpillar, Home Depot, Johnson & Johnson, Honeywell, Merck, Costco, McDonald's, Boeing, Lockheed Martin, and the reference and demo companies (NVIDIA, Symantec, Apple, Starbucks, Airbnb, PTC). SIC 6770 and 6000–6499 excluded by the step-1 screen (none of the sets has one). Fiscal years follow the desk's label (the calendar year in which the period ends).
- **Periods.** Both years of each 10-K (the fiscal year and the prior year), so 50 periods per set of 25.
- **Stages.**
  - **A** · XBRL company facts only (as before this round).
  - **B** · + the printed statements (lines with no standard tag) and the code-rule proposals. Counted twice: with the **section default** (an unnamed remainder proposed as operating, to be confirmed by the analyst) counted as settled, and **strict**, counting it as an open question.
  - **C** · + AI proposals (mapline.v1) for the printed lines no rule classifies (both periods here; the desk asks the AI for the current year only).
- **"Ties out with no question"**: nothing left to settle in that period, NOA = net debt + equity (+ redeemable shares) within 0.5 M$, and top-down NOPAT = bottom-up NOPAT. The unusual-tax check is a tax question, counted apart.
- **No tuning on a held-out set.** Set A was measured first; the general causes it showed were fixed, and set B, never looked at before, was measured. A second round of general fixes followed a diagnosis of the failures left (Coca-Cola, Illinois Tool Works and 3M from set A), and set C, also new, was measured after it. Each set's first measurement is the honest one; later runs of the same set are labelled "after fixes".

## Last round: the filing's own statement structure (set D, 2026-10-27)

Step 4 now reads the face balance sheet and income statement as the company tagged them (`lib/filing/faceStatements.ts`, `lib/sec/faceStatements.ts`): (a) the inline XBRL cells of the statement tables, (b) else the presentation, label and calculation linkbases with the instance, (c) else the SEC-rendered statement (R pages), (d) else the company-facts fit and the printed tables as before. Every face line has its label, element (standard or the company's own), value, calculation parent and reader; a section is its direct face lines, so a remainder appears only on path (d). Company elements are classified by "same as the other year", then the word rules (now with digital assets, crypto and securities as financing), then mapline.v2 (which also gets the calculation parent).

**Set D, first and only measurement** (20 companies never used: Ametek FY2017, Rockwell Automation FY2021, Hubbell FY2016, Graco FY2022, Lennox FY2019, Church & Dwight FY2023, McCormick FY2018, J.M. Smucker FY2021, Ulta Beauty FY2022, Williams-Sonoma FY2017, Chipotle FY2020, Domino's FY2018, Cintas FY2023, Copart FY2016, ResMed FY2021, Edwards Lifesciences FY2015, IDEXX FY2019, Teradyne FY2022, Expeditors FY2017, Old Dominion FY2023; 40 periods). Measured once; nothing was tuned afterwards. Sets A–C above are unchanged (they were measured before this round).

| Set D | XBRL only | Rules | Rules strict | With AI | With AI strict | Periods with an unnamed remainder |
|---|---|---|---|---|---|---|
| 40 periods | 0 / 40 (0%) | 11 / 40 (28%) | 11 / 40 (28%) | 28 / 40 (70%) | 28 / 40 (70%) | 0 / 40 |

By reader of the balance sheet:

| Reader | Periods | Rules | With AI (= strict) | Unnamed remainders |
|---|---|---|---|---|
| (a) inline XBRL | 24 | 6 | 17 | 0 |
| (b) XBRL presentation (linkbases) | 16 | 5 | 11 | 0 |
| (c) SEC rendered statement | 0 | — | — | — |
| (d) fallback (company facts + printed tables) | 0 | — | — | — |

- Every period was read from the filing's structure; the R pages and the fallback were never needed on set D, and no section default was used, so "strict" equals the plain count.
- The rules settle 128 lines; the AI 26 (16 quotes verified): pensions, advertising-fund assets and liabilities, deferred rent, vehicle pooling costs, retirement plans as operating; notes payable to banks and a line of credit as financing. Debatable: Ulta's "Deferred compensation plan assets" came back operating one year and financing the other (90% both); Church & Dwight's "Business acquisition liabilities" operating (80–90%), which many analysts would treat as debt-like.

**Time to open step 4** (server data fetched in parallel: facts, the parsed 10-K, the company's elements, the face statements): PTC FY2024 (inline) 1.4 s cold, under 5 ms cached; NVIDIA FY2015 (linkbases) 1.2 s cold, under 5 ms cached. The structure costs 4 SEC requests for PTC (index, schema, FilingSummary, primary document) and 6 for NVIDIA (index, three linkbases, FilingSummary, instance), all through the throttled client (≤ 10 per second, User-Agent), cached per accession without expiry: far within the 300 s function limit. On Vercel the file cache is read-only, so each new function instance pays the cold time once.

## Limitations (the failures left on set D, by cause)

This was the last mapping round: these are documented, not fixed.

| Cause | Periods | Companies |
|---|---|---|
| Operating income not tagged: no operating-income subtotal on the face (derived from pre-tax income, still a question) | 4 | Rockwell Automation, Edwards Lifesciences |
| Top-down and bottom-up NOPAT differ: an item between pre-tax income and net income (after-tax or noncontrolling share) is not identified | 5 | Hubbell (2), Lennox (2), McCormick (1) |
| A company element with no proposal: no word rule, and the AI was not called because the line was not found in the printed table (the AI needs its row as context) | 2 | Cintas ("Uniforms and other rental items in service") |
| Net income not tagged under NetIncomeLoss or ProfitLoss | (with the first cause) | Edwards Lifesciences |
| NOA and total capital differ by 1.5 M$ (rounding in the structure, above the 0.5 M$ tolerance) | 1 | Teradyne |

And generally: the AI's confidence does not separate the hard cases (docs/prompt-log.md), so every AI proposal is confirmed by the analyst; the "same as the other year" rule only repeats an analyst's decision, so two AI answers for the same line can still disagree until the analyst decides one year.

## What this means

- **XBRL only** (EDGAR company facts, standard tags): almost never enough on its own (0–4% of periods). Companies tag face lines with their own elements, which company facts drop.
- **Rules** (+ the printed statement and the code rules): 36–45% of periods tie out, but most of that rests on the section default, an unnamed remainder proposed as operating.
- **With AI** (+ mapline.v1 for the lines no rule classifies): 40–57%. The AI names a side for a line the rules cannot read; it does not explain a remainder no printed line names.
- **Strict** (the section default counted as a question): 4–20%. This is the share of periods where code and AI leave nothing for the analyst to confirm.
- **Reading the filing's own structure (set D)** removed the unnamed remainders (0 of 40 periods) and took the strict count to 70% with AI: most of the gap between "rules" and "strict" came from guessing face lines, not from classifying them.
- **Unnamed remainders need human confirmation.** A remainder no printed line explains is proposed as operating only so the balance sheet balances while the analyst reviews; it blocks "Confirm step 4" until the analyst confirms or changes it, and the strict count treats it as open. On set D, read from the filing's structure, none appeared.

## Results

"Ties out" = periods with nothing left to settle (out of 50 per set; set C has 44 because three tickers no longer resolve on EDGAR's current list: Nordstrom, Kellogg and Xilinx, all taken private, renamed or acquired since).

| Run | Set | A · XBRL only | B · + printed lines, rules (section default settled) | B strict | C · + AI | C strict |
|---|---|---|---|---|---|---|
| Round 0 (this round's printed lines and rules, before any fix from the benchmark) | **A (first measurement)** | 2 / 50 (4%) | 18 / 50 (36%) | 2 / 50 (4%) | — | — |
| Round 1 fixes: rounding tolerance, revenue from the printed statement, "long-term obligations" | A (after fixes) | 2 / 50 | 23 / 50 (46%) | 4 / 50 | 29 / 50 (58%) | 5 / 50 |
| | **B (first measurement)** | 2 / 50 (4%) | 18 / 50 (36%) | 2 / 50 (4%) | 20 / 50 (40%) | 2 / 50 (4%) |
| Round 2 fixes: face-line refit, statements over several tables, AI label | A (after fixes) | 2 / 50 | 18 / 50 | 10 / 50 | 31 / 50 (62%) | 22 / 50 (44%) |
| | B (after fixes) | 2 / 50 | 14 / 50 | 6 / 50 | 22 / 50 (44%) | 13 / 50 (26%) |
| | **C (first measurement)** | 0 / 44 (0%) | 20 / 44 (45%) | 8 / 44 (18%) | 25 / 44 (57%) | 9 / 44 (20%) |

What the honest numbers say (each set's first measurement, in bold):

- **XBRL company facts alone almost never tie out** (0–4%): standard tags miss lines that companies tag with their own elements, or that companyfacts does not carry for the prior year.
- **With the printed lines and the rule proposals, 36–45% tie out**, but most of that relies on the **section default** (an unnamed remainder proposed as operating). It is a proposal the analyst must confirm, not an answer: counted as a question, only **4–18%** tie out. The section default keeps the balance sheet balanced while the analyst reviews; the remainders it covers are the main open problem.
- **AI proposals add 4–11 points** (set B 36% → 40%, set C 45% → 57%); strict, **4% and 20%**.
- Round 2 lowered set A non-strict B (23 → 18) while raising strict B (4 → 10): remainders the section default used to cover are now named printed lines, which no word rule classifies and which go to the AI.
- The round-2 fix (refit on the face-line tags when a Note-level tag spoils the fit) moved set A strict C from 5 to 22 periods and set B from 2 to 13: a real improvement, but measured on sets it was not tuned on only through set C (20% strict).

## AI line proposals (mapline.v1, Qwen 3.6 35B through Scaleway)

105 proposals over the three sets (both periods): 61 quotes verified by code (58%), 10 "financing", median confidence 0.95. Ground truth was not labelled, so their accuracy is not measured here; spot checks: "Air traffic liability" operating, "Fuel card obligation" financing, "Landfill and environmental remediation liabilities" operating, "Content assets" operating (plausible). Debatable or inconsistent: Hormel's "Investments in and receivables from affiliates" came back financing (75%) for one year and operating (70%) for the other; Tesla's "Digital assets, net" operating (70%), which most analysts would treat as financing. The 0.95 median repeats the classifier's finding: confidence does not separate the hard cases, so every AI proposal is confirmed by the analyst (they block Confirm step 4).

## Failures left on set C (after the AI stage)

| Cause | Periods |
|---|---|
| NOA ≠ net debt + equity (follows a line or remainder still unclassified, or a section not mapped) | 9 |
| Operating income not tagged (`OperatingIncomeLoss` absent: no operating subtotal printed; derived, still a question) | 8 |
| Balance sheet not classified (no current subtotals: financial-services subsidiaries) | 2 sections × 4 |
| Remainder between operating and pre-tax income no printed row explains | 2 |
| Two tag combinations add up to a subtotal | 2 |
| Pre-tax income not tagged under the three known tags | 2 |
| Net income or revenue: two tags with different values that the printed statement does not settle | 3 |
| NOPAT methods differ (follows a missing tag) | 2 |

Known gaps for a next round, not fixed here so that set C stays held out: label rules that match both sides ("Notes payable and other borrowings" matches "notes" and "payable", so no rule; Oracle went to the AI), operating income derived from pre-tax income still asks a question, and remainders the printed statement cannot name (the section default).

## Per company (latest run, after round 2)

#### Set A (25 companies, 50 periods)

| Stage | Periods that tie out with no question |
|---|---|
| A · XBRL company facts only | 2 / 50 (4%) |
| B · + printed lines and rule proposals, section defaults counted as settled | 18 / 50 (36%) |
| B strict · section defaults counted as questions | 10 / 50 (20%) |
| C · + AI proposals | 31 / 50 (62%) |
| C strict · section defaults counted as questions | 22 / 50 (44%) |

Rule proposals used: 72 word rules, 54 section defaults (an unnamed remainder treated as operating, to be confirmed by the analyst); AI proposals: 36. Unusual tax rate (a tax question, not counted above): 4 periods.

| Company | FY | Accession | SIC | Periods (end: A/B/C) | Left after the last stage |
|---|---|---|---|---|---|
| SHERWIN WILLIAMS CO (SHW) | 2019 | 0000089800-20-000005 | 5200 | 2019-12-31: ✗/✗/✗<br>2018-12-31: ✗/✗/✗ | Non-operating lines: −486.9 M$ between operating and pre-tax income not explained by any tag; Non-operating lines: −870.4 M$ between operating and pre-tax income not explained by any tag |
| COCA COLA CO (KO) | 2022 | 0000021344-23-000011 | 2080 | 2022-12-31: ✗/✗/✓<br>2021-12-31: ✗/✗/✓ | — |
| PROCTER & GAMBLE Co (PG) | 2019 | 0000080424-19-000050 | 2840 | 2019-06-30: ✗/✗/✗<br>2018-06-30: ✗/✗/✗ | Income before income taxes: no tag found (IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest, IncomeLossFromContinuingOperationsBeforeIncomeTaxesMinorityInterestAndIncomeLossFromEquityMethodInvestments, IncomeLossFromContinuingOperationsBeforeIncomeTaxesDomesticAndForeign); NOA and total capital differ by 36829.0 M$; NOPAT methods differ by 5487.0 M$; NOA and total capital differ by 36524.0 M$; NOPAT methods differ by 13363.0 M$ |
| ILLINOIS TOOL WORKS INC (ITW) | 2021 | 0000049826-22-000006 | 3560 | 2021-12-31: ✗/✓/✓<br>2020-12-31: ✗/✓/✓ | — |
| Mondelez International, Inc. (MDLZ) | 2021 | 0001103982-22-000003 | 2000 | 2021-12-31: ✗/✗/✗<br>2020-12-31: ✗/✗/✗ | Non-operating lines: 81.0 M$ between operating and pre-tax income not explained by any tag; Non-operating lines: −47.0 M$ between operating and pre-tax income not explained by any tag |
| KIMBERLY CLARK CORP (KMB) | 2020 | 0000055785-21-000016 | 2670 | 2020-12-31: ✗/✓/✓<br>2019-12-31: ✗/✓/✓ | — |
| PFIZER INC (PFE) | 2016 | 0000078003-17-000014 | 2834 | 2016-12-31: ✗/✗/✗<br>2015-12-31: ✗/✗/✗ | Operating income: no tag found (OperatingIncomeLoss); NOA and total capital differ by -1.0 M$ |
| NUCOR CORP (NUE) | 2018 | 0001193125-19-057744 | 3312 | 2018-12-31: ✗/✗/✗<br>2017-12-31: ✗/✗/✗ | Operating income: no tag found (OperatingIncomeLoss) |
| Walmart Inc. (WMT) | 2024 | 0000104169-24-000056 | 5331 | 2024-01-31: ✗/✓/✓<br>2023-01-31: ✗/✓/✓ | — |
| ROSS STORES, INC. (ROST) | 2023 | 0000745732-23-000013 | 5651 | 2023-01-28: ✗/✗/✗<br>2022-01-29: ✗/✗/✗ | Operating income: no tag found (OperatingIncomeLoss) |
| HORMEL FOODS CORP /DE/ (HRL) | 2022 | 0000048465-22-000051 | 2011 | 2022-10-30: ✗/✗/✓<br>2021-10-31: ✗/✗/✓ | — |
| DARDEN RESTAURANTS INC (DRI) | 2019 | 0000940944-19-000025 | 5812 | 2019-05-26: ✗/✗/✓<br>2018-05-27: ✗/✗/✓ | — |
| WASTE MANAGEMENT INC (WM) | 2016 | 0001193125-17-046480 | 4953 | 2016-12-31: ✗/✗/✓<br>2015-12-31: ✗/✗/✓ | — |
| CISCO SYSTEMS, INC. (CSCO) | 2018 | 0000858877-18-000011 | 3576 | 2018-07-28: ✗/✓/✓<br>2017-07-29: ✗/✓/✓ | — |
| ADOBE INC. (ADBE) | 2022 | 0000796343-23-000007 | 7372 | 2022-12-02: ✓/✓/✓<br>2021-12-03: ✓/✓/✓ | — |
| NETFLIX INC (NFLX) | 2021 | 0001065280-22-000036 | 7841 | 2021-12-31: ✗/✗/✓<br>2020-12-31: ✗/✗/✓ | — |
| UNION PACIFIC CORP (UNP) | 2020 | 0000100885-21-000068 | 4011 | 2020-12-31: ✗/✓/✓<br>2019-12-31: ✗/✓/✓ | — |
| VERIZON COMMUNICATIONS INC (VZ) | 2019 | 0000732712-20-000014 | 4813 | 2019-12-31: ✗/✗/✗<br>2018-12-31: ✗/✗/✗ | Finance lease liabilities (current) (336.0 M$) is not a line of its own: which line holds it?; NOA and total capital differ by 336.0 M$; Capital lease obligations (current) (316.0 M$) is not a line of its own: which line holds it?; NOA and total capital differ by 316.0 M$ |
| DEERE & CO (DE) | 2016 | 0001047469-16-017244 | 3523 | 2016-10-31: ✗/✗/✗<br>2015-10-31: ✗/✗/✗ | Revenue: 2 tags with different values; Non-operating lines: −1,069.9 M$ between operating and pre-tax income not explained by any tag; Current assets: subtotal not reported (AssetsCurrent missing); Current liabilities: subtotal not reported (LiabilitiesCurrent missing); Non-current assets: subtotal not reported (Assets missing); Non-current liabilities: subtotal not reported (Liabilities missing); NOA and total capital differ by -6544.8 M$; Non-operating lines: −1,190.9 M$ between operating and pre-tax income not explained by any tag; NOA and total capital differ by -6757.6 M$ |
| 3M CO (MMM) | 2017 | 0001558370-18-000535 | 3841 | 2017-12-31: ✗/✓/✓<br>2016-12-31: ✗/✓/✓ | — |
| Tesla, Inc. (TSLA) | 2022 | 0000950170-23-001409 | 3711 | 2022-12-31: ✗/✗/✗<br>2021-12-31: ✗/✗/✗ | NOA and total capital differ by 409.0 M$; NOA and total capital differ by 568.0 M$ |
| DOLLAR GENERAL CORP (DG) | 2020 | 0001558370-20-002915 | 5331 | 2020-01-31: ✗/✓/✓<br>2019-02-01: ✗/✓/✓ | — |
| Salesforce, Inc. (CRM) | 2024 | 0001108524-24-000005 | 7372 | 2024-01-31: ✗/✗/✓<br>2023-01-31: ✗/✗/✗ | Non-operating lines: 48.0 M$ between operating and pre-tax income not explained by any tag |
| TEXAS INSTRUMENTS INC (TXN) | 2015 | 0001564590-16-013126 | 3674 | 2015-12-31: ✗/✓/✓<br>2014-12-31: ✗/✓/✓ | — |
| DELTA AIR LINES, INC. (DAL) | 2018 | 0000027904-19-000003 | 4512 | 2018-12-31: ✗/✗/✓<br>2017-12-31: ✗/✗/✓ | — |

#### Set B (25 companies, 50 periods)

| Stage | Periods that tie out with no question |
|---|---|
| A · XBRL company facts only | 2 / 50 (4%) |
| B · + printed lines and rule proposals, section defaults counted as settled | 14 / 50 (28%) |
| B strict · section defaults counted as questions | 6 / 50 (12%) |
| C · + AI proposals | 22 / 50 (44%) |
| C strict · section defaults counted as questions | 13 / 50 (26%) |

Rule proposals used: 75 word rules, 45 section defaults (an unnamed remainder treated as operating, to be confirmed by the analyst); AI proposals: 56. Unusual tax rate (a tax question, not counted above): 8 periods.

| Company | FY | Accession | SIC | Periods (end: A/B/C) | Left after the last stage |
|---|---|---|---|---|---|
| ORACLE CORP (ORCL) | 2022 | 0001564590-22-023675 | 7372 | 2022-05-31: ✗/✗/✗<br>2021-05-31: ✗/✗/✗ | Income before income taxes: no tag found (IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest, IncomeLossFromContinuingOperationsBeforeIncomeTaxesMinorityInterestAndIncomeLossFromEquityMethodInvestments, IncomeLossFromContinuingOperationsBeforeIncomeTaxesDomesticAndForeign); Net income: 2 tags with different values; NOPAT methods differ by 10926.0 M$; NOPAT methods differ by 15213.0 M$ |
| PEPSICO INC (PEP) | 2019 | 0000077476-20-000015 | 2080 | 2019-12-28: ✗/✗/✓<br>2018-12-29: ✗/✗/✗ | Non-operating lines: −8.0 M$ between operating and pre-tax income not explained by any tag |
| ECOLAB INC. (ECL) | 2021 | 0001558370-22-002059 | 2840 | 2021-12-31: ✗/✓/✓<br>2020-12-31: ✗/✓/✓ | — |
| CHEVRON CORP (CVX) | 2017 | 0000093410-18-000010 | 2911 | 2017-12-31: ✗/✗/✗<br>2016-12-31: ✗/✗/✗ | Operating income: no tag found (OperatingIncomeLoss) |
| TARGET CORP (TGT) | 2023 | 0000027419-23-000015 | 5331 | 2023-01-28: ✗/✓/✓<br>2022-01-29: ✗/✓/✓ | — |
| LOWES COMPANIES INC (LOW) | 2020 | 0000060667-20-000036 | 5211 | 2020-01-31: ✗/✗/✗<br>2019-02-01: ✗/✗/✗ | Non-operating lines: −718.0 M$ between operating and pre-tax income not explained by any tag; Non-operating lines: −652.0 M$ between operating and pre-tax income not explained by any tag |
| Autodesk, Inc. (ADSK) | 2023 | 0000769397-23-000036 | 7372 | 2023-01-31: ✗/✗/✓<br>2022-01-31: ✗/✗/✓ | — |
| QUALCOMM INC/DE (QCOM) | 2018 | 0001728949-18-000095 | 3663 | 2018-09-30: ✗/✓/✓<br>2017-09-24: ✗/✓/✓ | — |
| CUMMINS INC (CMI) | 2022 | 0000026172-23-000005 | 3510 | 2022-12-31: ✗/✗/✗<br>2021-12-31: ✗/✗/✗ | NOA and total capital differ by 258.0 M$; NOA and total capital differ by 366.0 M$ |
| UNITED PARCEL SERVICE INC (UPS) | 2019 | 0001090727-20-000005 | 4210 | 2019-12-31: ✗/✗/✓<br>2018-12-31: ✗/✗/✓ | — |
| FEDEX CORP (FDX) | 2021 | 0001564590-21-037031 | 4513 | 2021-05-31: ✗/✗/✓<br>2020-05-31: ✗/✗/✓ | — |
| ABBOTT LABORATORIES (ABT) | 2016 | 0001047469-17-000744 | 2834 | 2016-12-31: ✗/✗/✗<br>2015-12-31: ✗/✗/✗ | Non-operating lines: −495.0 M$ between operating and pre-tax income not explained by any tag; Equity-method investments: is their income inside operating income? Choose operating or financing; NOA and total capital differ by -58.0 M$; Non-operating lines: 93.0 M$ between operating and pre-tax income not explained by any tag; NOA and total capital differ by -104.0 M$ |
| COLGATE PALMOLIVE CO (CL) | 2024 | 0000021665-25-000008 | 2844 | 2024-12-31: ✗/✗/✗<br>2023-12-31: ✗/✗/✗ | Non-operating lines: −87.0 M$ between operating and pre-tax income not explained by any tag; Non-operating lines: −360.0 M$ between operating and pre-tax income not explained by any tag |
| WHIRLPOOL CORP /DE/ (WHR) | 2020 | 0000106640-21-000022 | 3630 | 2020-12-31: ✗/✓/✓<br>2019-12-31: ✗/✓/✓ | — |
| ALTRIA GROUP, INC. (MO) | 2018 | 0000764180-19-000023 | 2111 | 2018-12-31: ✗/✗/✗<br>2017-12-31: ✗/✗/✗ | NOA and total capital differ by 39.0 M$; Non-operating lines: 430.0 M$ between operating and pre-tax income not explained by any tag; NOA and total capital differ by 38.0 M$ |
| GENERAL MILLS INC (GIS) | 2022 | 0001193125-22-185257 | 2040 | 2022-05-29: ✗/✗/✗<br>2021-05-30: ✗/✗/✗ | Revenue: 2 tags with different values; Non-operating lines: −2.1 M$ between operating and pre-tax income not explained by any tag; Non-operating lines: 7.8 M$ between operating and pre-tax income not explained by any tag; NOA and total capital differ by 604.9 M$ |
| ELI LILLY & Co (LLY) | 2015 | 0000059478-16-000321 | 2834 | 2015-12-31: ✗/✗/✗<br>2014-12-31: ✗/✗/✗ | Operating income: no tag found (OperatingIncomeLoss); NOA and total capital differ by -8053.5 M$; NOA and total capital differ by -7963.9 M$ |
| NETGEAR, INC. (NTGR) | 2019 | 0001564590-20-005056 | 3576 | 2019-12-31: ✓/✓/✓<br>2018-12-31: ✗/✗/✗ | Net income: 2 tags with different values |
| HERSHEY CO (HSY) | 2021 | 0000047111-22-000017 | 2060 | 2021-12-31: ✗/✓/✓<br>2020-12-31: ✓/✓/✓ | — |
| EMERSON ELECTRIC CO (EMR) | 2017 | 0000032604-17-000046 | 3600 | 2017-09-30: ✗/✗/✗<br>2016-09-30: ✗/✗/✗ | Operating income: no tag found (OperatingIncomeLoss) |
| KROGER CO (KR) | 2022 | 0001558370-22-004595 | 5411 | 2022-01-29: ✗/✗/✗<br>2021-01-30: ✗/✗/✗ | Non-operating lines: −855.0 M$ between operating and pre-tax income not explained by any tag; Non-operating lines: 1,134.0 M$ between operating and pre-tax income not explained by any tag |
| Booking Holdings Inc. (BKNG) | 2019 | 0001075531-20-000011 | 4700 | 2019-12-31: ✗/✗/✗<br>2018-12-31: ✗/✗/✗ | Net income: no tag found (NetIncomeLoss, ProfitLoss) |
| Medtronic plc (MDT) | 2023 | 0001613103-23-000040 | 3845 | 2023-04-28: ✗/✓/✓<br>2022-04-29: ✗/✗/✗ | Net income: 2 tags with different values; NOA and total capital differ by -1.0 M$ |
| DANAHER CORP /DE/ (DHR) | 2016 | 0000313616-17-000066 | 3823 | 2016-12-31: ✗/✓/✓<br>2015-12-31: ✗/✗/✓ | — |
| MARRIOTT INTERNATIONAL INC /MD/ (MAR) | 2018 | 0001628280-19-002337 | 7011 | 2018-12-31: ✗/✓/✓<br>2017-12-31: ✗/✗/✗ | Income before income taxes: 2 tags with different values |

#### Set C (25 companies, 44 periods)

| Stage | Periods that tie out with no question |
|---|---|
| A · XBRL company facts only | 0 / 44 (0%) |
| B · + printed lines and rule proposals, section defaults counted as settled | 20 / 44 (45%) |
| B strict · section defaults counted as questions | 8 / 44 (18%) |
| C · + AI proposals | 25 / 44 (57%) |
| C strict · section defaults counted as questions | 9 / 44 (20%) |

Rule proposals used: 54 word rules, 47 section defaults (an unnamed remainder treated as operating, to be confirmed by the analyst); AI proposals: 13. Unusual tax rate (a tax question, not counted above): 9 periods.

| Company | FY | Accession | SIC | Periods (end: A/B/C) | Left after the last stage |
|---|---|---|---|---|---|
| SYSCO CORP (SYY) | 2022 | 0000096021-22-000151 | 5140 | 2022-07-02: ✗/✗/✗<br>2021-07-03: ✗/✗/✗ | NOA and total capital differ by 31.9 M$; NOA and total capital differ by 34.6 M$ |
| PACCAR INC (PCAR) | 2019 | 0001564590-20-005276 | 3711 | 2019-12-31: ✗/✗/✗<br>2018-12-31: ✗/✗/✗ | Operating income: no tag found (OperatingIncomeLoss); Current assets: subtotal not reported (AssetsCurrent missing); Current liabilities: subtotal not reported (LiabilitiesCurrent missing); Non-current assets: subtotal not reported (Assets missing); Non-current liabilities: subtotal not reported (Liabilities missing); NOA and total capital differ by -9706.1 M$; NOA and total capital differ by -8592.9 M$ |
| FASTENAL CO (FAST) | 2021 | 0000815556-22-000009 | 5200 | 2021-12-31: ✗/✓/✓<br>2020-12-31: ✗/✓/✓ | — |
| CLOROX CO /DE/ (CLX) | 2023 | 0000021076-23-000037 | 2842 | 2023-06-30: ✗/✗/✗<br>2022-06-30: ✗/✗/✗ | Operating income: no tag found (OperatingIncomeLoss) |
| HASBRO, INC. (HAS) | 2018 | 0001193125-19-052025 | 3944 | 2018-12-30: ✗/✗/✗<br>2017-12-31: ✗/✗/✗ | NOA and total capital differ by -256.5 M$; NOA and total capital differ by -259.7 M$ |
| Parker-Hannifin Corp (PH) | 2020 | 0000076334-20-000099 | 3490 | 2020-06-30: ✗/✓/✓<br>2019-06-30: ✗/✓/✓ | — |
| SOUTHWEST AIRLINES CO (LUV) | 2017 | 0000092380-18-000031 | 4512 | 2017-12-31: ✗/✗/✓<br>2016-12-31: ✗/✗/✓ | — |
| BEST BUY CO INC (BBY) | 2022 | 0000764478-22-000008 | 5731 | 2022-01-29: ✗/✓/✓<br>2021-01-30: ✗/✓/✓ | — |
| CAMPBELL'S Co (CPB) | 2019 | 0000016732-19-000070 | 2000 | 2019-07-28: ✗/✓/✓<br>2018-07-29: ✗/✗/✗ | Revenue: 2 tags with different values |
| INTUIT INC. (INTU) | 2021 | 0000896878-21-000233 | 7372 | 2021-07-31: ✗/✓/✓<br>2020-07-31: ✗/✓/✓ | — |
| AUTOZONE INC (AZO) | 2023 | 0001558370-23-016668 | 5531 | 2023-08-26: ✗/✓/✓<br>2022-08-27: ✗/✓/✓ | — |
| O REILLY AUTOMOTIVE INC (ORLY) | 2018 | 0000898173-19-000060 | 5531 | 2018-12-31: ✗/✓/✓<br>2017-12-31: ✗/✓/✓ | — |
| TRACTOR SUPPLY CO /DE/ (TSCO) | 2020 | 0000916365-21-000052 | 5200 | 2020-12-26: ✗/✓/✓<br>2019-12-28: ✗/✓/✓ | — |
|  (JWN) | 2019 | — | — | — | ticker not found |
| YUM BRANDS INC (YUM) | 2022 | 0001041061-23-000009 | 5812 | 2022-12-31: ✗/✗/✗<br>2021-12-31: ✗/✗/✗ | Non-operating lines: 22.0 M$ between operating and pre-tax income not explained by any tag; Current liabilities: 2 combinations of tags add up to the subtotal |
| Hilton Worldwide Holdings Inc. (HLT) | 2017 | 0001585689-18-000033 | 7011 | 2017-12-31: ✗/✗/✓<br>2016-12-31: ✗/✗/✗ | Non-operating lines: −14.0 M$ between operating and pre-tax income not explained by any tag |
|  (K) | 2021 | — | — | — | ticker not found |
| Archer-Daniels-Midland Co (ADM) | 2019 | 0000007084-20-000009 | 2070 | 2019-12-31: ✗/✗/✗<br>2018-12-31: ✗/✗/✗ | Operating income: no tag found (OperatingIncomeLoss); NOA and total capital differ by 58.0 M$; NOA and total capital differ by 49.0 M$ |
| CORNING INC /NY (GLW) | 2016 | 0000024741-17-000011 | 3357 | 2016-12-31: ✗/✗/✗<br>2015-12-31: ✗/✗/✗ | Income before income taxes: no tag found (IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest, IncomeLossFromContinuingOperationsBeforeIncomeTaxesMinorityInterestAndIncomeLossFromEquityMethodInvestments, IncomeLossFromContinuingOperationsBeforeIncomeTaxesDomesticAndForeign); Net income: 2 tags with different values; NOPAT methods differ by 1391.0 M$; NOPAT methods differ by 1322.0 M$ |
| GARMIN LTD (GRMN) | 2023 | 0000950170-24-017559 | 3812 | 2023-12-30: ✗/✓/✓<br>2022-12-31: ✗/✓/✓ | — |
|  (XLNX) | 2019 | — | — | — | ticker not found |
| ANALOG DEVICES INC (ADI) | 2020 | 0000006281-20-000156 | 3674 | 2020-10-31: ✗/✓/✓<br>2019-11-02: ✗/✗/✗ | NOA and total capital differ by -1220.0 M$ |
| STRYKER CORP (SYK) | 2018 | 0000310764-19-000014 | 3841 | 2018-12-31: ✗/✓/✓<br>2017-12-31: ✗/✓/✓ | — |
| BAXTER INTERNATIONAL INC (BAX) | 2016 | 0001564590-17-002240 | 3841 | 2016-12-31: ✗/✗/✓<br>2015-12-31: ✗/✗/✓ | — |
| Zoetis Inc. (ZTS) | 2022 | 0001555280-23-000074 | 2834 | 2022-12-31: ✗/✗/✗<br>2021-12-31: ✗/✗/✗ | Operating income: no tag found (OperatingIncomeLoss) |


## Per company, set D (first measurement)

#### Set D (20 companies, 40 periods)

| Stage | Periods that tie out with no question |
|---|---|
| A · XBRL company facts only | 0 / 40 (0%) |
| B · + printed lines and rule proposals, section defaults counted as settled | 11 / 40 (28%) |
| B strict · section defaults counted as questions | 11 / 40 (28%) |
| C · + AI proposals | 28 / 40 (70%) |
| C strict · section defaults counted as questions | 28 / 40 (70%) |

| Reader of the balance sheet | Periods | B · rules | B strict | C · with AI | C strict | Unnamed remainders (sections) |
|---|---|---|---|---|---|---|
| XBRL presentation | 16 | 5 / 16 | 5 / 16 | 11 / 16 | 11 / 16 | 0 |
| inline XBRL | 24 | 6 / 24 | 6 / 24 | 17 / 24 | 17 / 24 | 0 |

Periods with at least one unnamed remainder: 0 / 40.

Rule proposals used: 128 word rules, 0 section defaults (an unnamed remainder treated as operating, to be confirmed by the analyst); AI proposals: 26. Unusual tax rate (a tax question, not counted above): 2 periods.

| Company | FY | Accession | SIC | Periods (end: A/B/C) | Left after the last stage |
|---|---|---|---|---|---|
| AMETEK INC/ (AME) | 2017 | 0001193125-18-053631 | 3823 | 2017-12-31: ✗/✓/✓ · XBRL presentation<br>2016-12-31: ✗/✓/✓ · XBRL presentation | — |
| ROCKWELL AUTOMATION, INC (ROK) | 2021 | 0001024478-21-000083 | 3829 | 2021-09-30: ✗/✗/✗ · inline XBRL<br>2020-09-30: ✗/✗/✗ · inline XBRL | Operating income: no tag found (OperatingIncomeLoss) |
| HUBBELL INC (HUBB) | 2016 | 0001628280-17-001423 | 3670 | 2016-12-31: ✗/✗/✗ · XBRL presentation<br>2015-12-31: ✗/✗/✗ · XBRL presentation | NOPAT methods differ by 47.4 M$; NOPAT methods differ by 56.0 M$ |
| GRACO INC (GGG) | 2022 | 0000042888-23-000008 | 3561 | 2022-12-30: ✗/✗/✓ · inline XBRL<br>2021-12-31: ✗/✗/✓ · inline XBRL | — |
| LENNOX INTERNATIONAL INC (LII) | 2019 | 0001069202-20-000004 | 3585 | 2019-12-31: ✗/✗/✗ · inline XBRL<br>2018-12-31: ✗/✗/✗ · inline XBRL | NOPAT methods differ by 99.2 M$; NOPAT methods differ by 0.4 M$ |
| CHURCH & DWIGHT CO INC /DE/ (CHD) | 2023 | 0000950170-24-015810 | 2840 | 2023-12-31: ✗/✗/✓ · inline XBRL<br>2022-12-31: ✗/✗/✓ · inline XBRL | — |
| MCCORMICK & CO INC (MKC) | 2018 | 0000063754-19-000017 | 2090 | 2018-11-30: ✗/✓/✓ · XBRL presentation<br>2017-11-30: ✗/✗/✗ · XBRL presentation | NOPAT methods differ by 15.4 M$ |
| J M SMUCKER Co (SJM) | 2021 | 0000091419-21-000048 | 2033 | 2021-04-30: ✗/✗/✓ · inline XBRL<br>2020-04-30: ✗/✗/✓ · inline XBRL | — |
| Ulta Beauty, Inc. (ULTA) | 2022 | 0001558370-22-004330 | 5990 | 2022-01-29: ✗/✗/✓ · inline XBRL<br>2021-01-30: ✗/✗/✓ · inline XBRL | — |
| WILLIAMS SONOMA INC (WSM) | 2017 | 0001193125-17-104341 | 5700 | 2017-01-29: ✗/✗/✓ · XBRL presentation<br>2016-01-31: ✗/✗/✓ · XBRL presentation | — |
| CHIPOTLE MEXICAN GRILL INC (CMG) | 2020 | 0001058090-21-000010 | 5812 | 2020-12-31: ✗/✓/✓ · inline XBRL<br>2019-12-31: ✗/✓/✓ · inline XBRL | — |
| DOMINOS PIZZA INC (DPZ) | 2018 | 0001193125-19-046191 | 5140 | 2018-12-30: ✗/✗/✓ · XBRL presentation<br>2017-12-31: ✗/✗/✓ · XBRL presentation | — |
| CINTAS CORP (CTAS) | 2023 | 0000723254-23-000025 | 2320 | 2023-05-31: ✗/✗/✗ · inline XBRL<br>2022-05-31: ✗/✗/✗ · inline XBRL | Uniforms and other rental items in service (1,011.9 M$, the company's own element ctas:UniformsAndOtherRentalItemsInService): operating or financing?; NOA and total capital differ by -1011.9 M$; Uniforms and other rental items in service (916.7 M$, the company's own element ctas:UniformsAndOtherRentalItemsInService): operating or financing?; NOA and total capital differ by -916.7 M$ |
| COPART INC (CPRT) | 2016 | 0000900075-16-000081 | 5500 | 2016-07-31: ✗/✗/✓ · XBRL presentation<br>2015-07-31: ✗/✗/✓ · XBRL presentation | — |
| RESMED INC (RMD) | 2021 | 0000943819-21-000017 | 3841 | 2021-06-30: ✗/✓/✓ · inline XBRL<br>2020-06-30: ✗/✓/✓ · inline XBRL | — |
| Edwards Lifesciences Corp (EW) | 2015 | 0001099800-16-000044 | 3842 | 2015-12-31: ✗/✗/✗ · XBRL presentation<br>2014-12-31: ✗/✗/✗ · XBRL presentation | Operating income: no tag found (OperatingIncomeLoss); Net income: no tag found (NetIncomeLoss, ProfitLoss) |
| IDEXX LABORATORIES INC /DE (IDXX) | 2019 | 0000874716-20-000006 | 2835 | 2019-12-31: ✗/✗/✓ · inline XBRL<br>2018-12-31: ✗/✗/✓ · inline XBRL | — |
| TERADYNE, INC (TER) | 2022 | 0001193125-23-044711 | 3825 | 2022-12-31: ✗/✗/✓ · inline XBRL<br>2021-12-31: ✗/✗/✗ · inline XBRL | NOA and total capital differ by 1.5 M$ |
| EXPEDITORS INTERNATIONAL OF WASHINGTON INC (EXPD) | 2017 | 0000746515-18-000004 | 4731 | 2017-12-31: ✗/✓/✓ · XBRL presentation<br>2016-12-31: ✗/✓/✓ · XBRL presentation | — |
| OLD DOMINION FREIGHT LINE, INC. (ODFL) | 2023 | 0000950170-24-020176 | 4213 | 2023-12-31: ✗/✓/✓ · inline XBRL<br>2022-12-31: ✗/✓/✓ · inline XBRL | — |


---

📡 daily picks: [https://194-242-56-10.sslip.io/m/gh](https://194-242-56-10.sslip.io/m/gh)
