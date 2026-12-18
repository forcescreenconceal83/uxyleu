Generated 2026-11-22T18:39:23.637Z by `EVAL_PHASE=report npm run eval:50` from data/eval-50/results, stability and judge.

### Test set (48 filings)

| Metric | Total | Median per filing |
|---|---|---|
| Runs completed (steps 1–7) | 48 / 48 | — |
| Time | 2.19 h | 151 s |
| LLM calls (incl. retries and fallbacks) | 362 | 7 |
| Tokens in + out | 4,932,863 + 1,260,926 | — |
| Cost, EUR (Scaleway tokens × EVAL_PRICE_* in EUR per M tokens; Gemini not priced) | 3.12 € | 0.058 € |
| Items extracted | 275 | 5 |
| Quotes located by code | 97% | 100% |
| Quotes verbatim (strict) | 96% | 100% |
| Amounts matching their quote | 98% | — |
| Items sent to "To decide" | 59% | 58% |
| Code-rule overrides | 16 | — |
| Extraction / classification disagreements | 88 | — |
| Checks pass / warn / fail (AI + rules, To-decide applied) | 807 / 85 / 68 | — |
| NOA = total capital within 0.5 M$ | 25 / 48 | — |
| ROIC reported | — | 18.1% |
| ROIC AI only | — | 19.1% |
| ROIC AI + rules, To-decide applied | — | 19.1% |
| ROIC AI + rules, To-decide left out | — | 17.6% |
| |ROIC AI only − AI + rules| | — | 0.0% (max 4.9%) |
| Range covered by To-decide items | — | 0.1% (max 15.2%) |
| Stability (items in both runs / union), strict | 33 / 88 (10 filings) | 40% |
| Stability, loose (same category and amount) | 42 / 79 | 63% |
| Classification stability: same operating / recurring / treatment (in force) | 44 / 56 | 92% |
| Classification stability, model's own answer | 43 / 56 | — |
| Classification stability, treatment only | 48 / 56 | — |

### Development set (2 filings)

| Metric | Total | Median per filing |
|---|---|---|
| Runs completed (steps 1–7) | 2 / 2 | — |
| Time | 0.09 h | 161 s |
| LLM calls (incl. retries and fallbacks) | 11 | 6 |
| Tokens in + out | 134,111 + 40,422 | — |
| Cost, EUR (Scaleway tokens × EVAL_PRICE_* in EUR per M tokens; Gemini not priced) | 0.09 € | 0.047 € |
| Items extracted | 9 | 5 |
| Quotes located by code | 100% | 100% |
| Quotes verbatim (strict) | 100% | 100% |
| Amounts matching their quote | 100% | — |
| Items sent to "To decide" | 44% | 43% |
| Code-rule overrides | 0 | — |
| Extraction / classification disagreements | 4 | — |
| Checks pass / warn / fail (AI + rules, To-decide applied) | 38 / 2 / 0 | — |
| NOA = total capital within 0.5 M$ | 2 / 2 | — |
| ROIC reported | — | 35.4% |
| ROIC AI only | — | 32.8% |
| ROIC AI + rules, To-decide applied | — | 32.8% |
| ROIC AI + rules, To-decide left out | — | 32.6% |
| |ROIC AI only − AI + rules| | — | 0.0% (max 0.0%) |
| Range covered by To-decide items | — | 0.2% (max 0.5%) |
| Stability (items in both runs / union), strict | 8 / 12 (2 filings) | 66% |
| Stability, loose (same category and amount) | 9 / 11 | 86% |
| Classification stability: same operating / recurring / treatment (in force) | 6 / 9 | 65% |
| Classification stability, model's own answer | 6 / 9 | — |
| Classification stability, treatment only | 7 / 9 | — |

### Test set by sector

| Group | Filings | Completed | Items | Located | To decide | Median ROIC AI only | Median ROIC AI + rules | Tie-out ok |
|---|---|---|---|---|---|---|---|---|
| Tech | 9 | 9 | 42 | 100% | 52% | 35.1% | 35.1% | 6 / 9 |
| Consumer | 10 | 10 | 44 | 91% | 59% | 25.6% | 28.1% | 5 / 10 |
| Industrials | 9 | 9 | 42 | 93% | 57% | 14.8% | 14.8% | 4 / 9 |
| Health | 8 | 8 | 63 | 97% | 71% | 18.0% | 18.0% | 5 / 8 |
| Energy | 5 | 5 | 38 | 100% | 45% | 15.5% | 15.5% | 1 / 5 |
| Materials | 4 | 4 | 30 | 100% | 53% | 7.1% | 7.1% | 1 / 4 |
| Communication | 3 | 3 | 16 | 100% | 75% | 21.1% | 21.1% | 3 / 3 |

### Test set by lease regime

| Group | Filings | Completed | Items | Located | To decide | Median ROIC AI only | Median ROIC AI + rules | Tie-out ok |
|---|---|---|---|---|---|---|---|---|
| pre-842 | 22 | 22 | 145 | 99% | 55% | 18.5% | 18.5% | 15 / 22 |
| asc842 | 26 | 26 | 130 | 94% | 63% | 26.5% | 26.5% | 10 / 26 |

### Development set: reference items

| Filing | Found | Missed | Extra (to review) | Source agreement |
|---|---|---|---|---|
| nvda-fy2015 | 5/5 | — | 0 | 5/5 |
| symc-fy2015 | 2/2 | — | 2 (Tax benefit from IRS audit settlement $59; Litigation settlement 30) | 2/2 |

### Chunk retries

| Filing | Run | Chunk | Sections | Reason of the first failure | Outcome |
|---|---|---|---|---|---|

### Classification changes between two runs (same items, same prompt)

| Filing | Item | Run 1 (in force) | Run 2 (in force) | Run 1 AI | Run 2 AI |
|---|---|---|---|---|---|
| nvda-fy2015 | Acquisition-related costs, net | operating / recurring / no adjustment | non-operating / non-recurring / add back to operating income | operating / recurring / no adjustment | non-operating / non-recurring / add back to operating income |
| symc-fy2015 | Restructuring, separation, and transition costs | non-operating / non-recurring / add back to operating income | operating / non-recurring / add back to operating income | non-operating / non-recurring / add back to operating income | operating / non-recurring / add back to operating income |
| symc-fy2015 | Litigation settlement | non-operating / non-recurring / add back to operating income | non-operating / non-recurring / remove from operating income | non-operating / non-recurring / add back to operating income | non-operating / non-recurring / remove from operating income |
| ibm-fy2016 | Acquisition-related charges | non-operating / non-recurring / reclassify (e.g. tax, not operating) | non-operating / non-recurring / add back to operating income | non-operating / non-recurring / reclassify (e.g. tax, not operating) | non-operating / non-recurring / add back to operating income |
| ibm-fy2016 | Real estate capacity charges | non-operating / non-recurring / reclassify (e.g. tax, not operating) | non-operating / non-recurring / no adjustment | non-operating / non-recurring / reclassify (e.g. tax, not operating) | non-operating / non-recurring / no adjustment |
| ibm-fy2016 | Foreign currency devaluation loss (Venezuela) | non-operating / non-recurring / reclassify (e.g. tax, not operating) | non-operating / non-recurring / add back to operating income | non-operating / non-recurring / reclassify (e.g. tax, not operating) | non-operating / non-recurring / add back to operating income |
| ibm-fy2016 | Net (gain)/loss on asset sales and other | non-operating / non-recurring / add back to operating income | non-operating / non-recurring / remove from operating income | non-operating / non-recurring / add back to operating income | non-operating / non-recurring / remove from operating income |
| ibm-fy2016 | Acquisition-related charges | operating / recurring / no adjustment | non-operating / non-recurring / add back to operating income | operating / recurring / no adjustment | non-operating / non-recurring / add back to operating income |
| xyl-fy2024 | Special charges | operating / non-recurring / add back to operating income | non-operating / non-recurring / add back to operating income | operating / non-recurring / add back to operating income | non-operating / non-recurring / add back to operating income |
| xyl-fy2024 | Restructuring and realignment | non-operating / non-recurring / remove from operating income | non-operating / non-recurring / reclassify (e.g. tax, not operating) | non-operating / non-recurring / remove from operating income | non-operating / non-recurring / reclassify (e.g. tax, not operating) |
| jnj-fy2017 | This | non-operating / non-recurring / no adjustment | non-operating / non-recurring / reclassify (e.g. tax, not operating) | non-operating / non-recurring / no adjustment | non-operating / non-recurring / reclassify (e.g. tax, not operating) |
| jnj-fy2017 | Litigation expense | non-operating / non-recurring / reclassify (e.g. tax, not operating) | non-operating / recurring / reclassify (e.g. tax, not operating) | non-operating / non-recurring / reclassify (e.g. tax, not operating) | non-operating / recurring / reclassify (e.g. tax, not operating) |
| apd-fy2018 | Gain on sale of assets and investments | non-operating / non-recurring / remove from operating income | non-operating / recurring / reclassify (e.g. tax, not operating) | non-operating / non-recurring / remove from operating income | non-operating / recurring / reclassify (e.g. tax, not operating) |
| cmcsa-fy2018 | Sky transaction-related costs | non-operating / non-recurring / add back to operating income | operating / non-recurring / add back to operating income | non-operating / non-recurring / add back to operating income | operating / non-recurring / add back to operating income |
| cmcsa-fy2018 | Income tax benefit related to Sky acquisition deferred tax liability reduction | non-operating / recurring / reclassify (e.g. tax, not operating) | non-operating / non-recurring / reclassify (e.g. tax, not operating) | non-operating / recurring / reclassify (e.g. tax, not operating) | non-operating / non-recurring / reclassify (e.g. tax, not operating) |

### Development set: this run's classifications against the earlier demo runs

| Filing | Item | Earlier run (data/demo-runs, AI's own answer) | This run (AI's own answer) | This run (in force) |
|---|---|---|---|---|
| nvda-fy2015 | Charges to cost of sales for inventory provisions | operating / recurring / no adjustment (classify.v1) | operating / recurring / no adjustment (classify.v2) | operating / recurring / no adjustment |
| nvda-fy2015 | Sales of inventory that was previously written-off or written-down | operating / recurring / no adjustment (classify.v1) | operating / recurring / no adjustment (classify.v2) | operating / recurring / no adjustment |
| nvda-fy2015 | Net gain on sale and disposal of long-lived assets and investments | non-operating / non-recurring / remove from operating income (classify.v1) | non-operating / non-recurring / remove from operating income (classify.v2) | non-operating / non-recurring / remove from operating income |
| nvda-fy2015 | Operating leases | operating / recurring / capitalise as asset and debt (pre-ASC 842) (classify.v1) | operating / recurring / capitalise as asset and debt (pre-ASC 842) (classify.v2) | operating / recurring / capitalise as asset and debt (pre-ASC 842) |
| nvda-fy2015 | Acquisition-related costs, net | non-operating / non-recurring / add back to operating income (classify.v1) | operating / recurring / no adjustment (classify.v2) | operating / recurring / no adjustment |
| symc-fy2015 | Restructuring, separation, and transition costs | operating / non-recurring / add back to operating income (classify.v1) | non-operating / non-recurring / add back to operating income (classify.v2) | non-operating / non-recurring / add back to operating income |
| symc-fy2015 | Total minimum future lease payments | operating / recurring / capitalise as asset and debt (pre-ASC 842) (classify.v1) | operating / recurring / capitalise as asset and debt (pre-ASC 842) (classify.v2) | operating / recurring / capitalise as asset and debt (pre-ASC 842) |
| symc-fy2015 | Tax benefit from IRS audit settlement | operating / recurring / no adjustment (classify.v1) | non-operating / non-recurring / reclassify (e.g. tax, not operating) (classify.v2) | non-operating / non-recurring / reclassify (e.g. tax, not operating) |
| symc-fy2015 | Litigation settlement | operating / non-recurring / add back to operating income (classify.v1) | non-operating / non-recurring / add back to operating income (classify.v2) | non-operating / non-recurring / add back to operating income |

### Judge: scaleway/gpt-oss-120b (judge.v1)

Tokens in + out: 1,190,979 + 254,919; cost 0.33 € (0.15 € / 0.6 € per M tokens). Cross-check judge gemini/gemini-3.5-flash: 82,600 + 8,975 tokens (not priced).

### Judge (test set): 275 items judged of 275

| Question | yes | no | unsure |
|---|---|---|---|
| Genuine unusual item | 240 | 30 | 5 |
| Classification right | 206 | 68 | 1 |
| Judge's treatment = treatment in force | 185 | 90 | — |

### Judge (development set): 9 items judged of 9

| Question | yes | no | unsure |
|---|---|---|---|
| Genuine unusual item | 9 | 0 | 0 |
| Classification right | 6 | 3 | 0 |
| Judge's treatment = treatment in force | 6 | 3 | — |

### Items the judge does not consider genuine, or whose classification it rejects

| Filing | Item | Treatment in force | Judge: genuine / classification right / expected treatment | Judge's rationale |
|---|---|---|---|---|
| nvda-fy2015 | Charges to cost of sales for inventory provisions | no adjustment | yes / no / add back to operating income | Inventory provisions are write‑downs of inventory to lower of cost or market, a non‑recurring charge that reduces reported operating income and should be added back when calculating economic earnings. |
| nvda-fy2015 | Sales of inventory that was previously written-off or written-down | no adjustment | yes / no / remove from operating income | The item is a recovery of previously written‑off inventory, which is a non‑recurring gain that favorably impacts gross margin. Analysts typically treat such gains as non‑operating and remove them from operating income when normalizing earnings. |
| nvda-fy2015 | Acquisition-related costs, net | no adjustment | yes / no / add back to operating income | Acquisition‑related costs are non‑recurring expenses associated with acquisitions and are disclosed separately in the “All Other” segment reconciliation. They are not part of the core recurring operating earnings and should be added back when converting reported operating income to economic earnings. |
| ibm-fy2016 | Acquisition-related charges | reclassify (e.g. tax, not operating) | yes / no / add back to operating income | Acquisition-related charges are listed under “Non‑operating adjustments (net of tax)” and are presented separately from operating earnings, indicating they are non‑recurring, non‑operating items that should be added back when converting reported earnings to economic earnings. |
| ibm-fy2016 | Workforce rebalancing charges | no adjustment | yes / no / add back to operating income | Workforce rebalancing charges are a restructuring expense, which is a non‑recurring, non‑core cost that analysts typically add back when converting GAAP earnings to economic earnings. |
| ibm-fy2016 | Real estate capacity charges | reclassify (e.g. tax, not operating) | yes / no / no adjustment | The charge is a one‑time restructuring expense (real estate capacity charges) that is disclosed under ‘Other (income) and expense’, i.e., outside operating income. It is therefore a genuine unusual item to review, but it is already classified as non‑operating, so no re‑classification or add‑back to operating income is needed. |
| ibm-fy2016 | Foreign currency devaluation loss (Venezuela) | reclassify (e.g. tax, not operating) | yes / no / no adjustment | The $48 million loss is described as a pre‑tax loss recorded in “other (income) and expense” due to the devaluation of the Venezuelan currency, a one‑off, non‑recurring event that is already presented outside operating income. Therefore it is a genuine unusual item that analysts should consider, but no adjustment to operating income is required because it is not part of operating results. |
| ibm-fy2016 | Net (gain)/loss on asset sales and other | add back to operating income | no / no / remove from operating income | The quoted line shows a net gain on asset sales of $62 million, which is a non‑operating, non‑recurring gain that should be subtracted from operating income. The assistant’s proposed classification to “add back” is opposite to the appropriate treatment. |
| ibm-fy2016 | Acquisition-related charges | no adjustment | yes / no / add back to operating income | Acquisition-related charges are a non‑recurring expense associated with acquisitions and are shown as a deduction in the reconciliation of segment pre‑tax income to total pre‑tax income. Analysts typically add back such charges when converting reported earnings to economic earnings. |
| adp-fy2018 | Transformation initiatives | no adjustment | yes / no / add back to operating income | Transformation initiatives are described as special termination benefit charges, VERP charges, and severance costs – all non‑recurring restructuring expenses that management excludes from adjusted operating measures. They should therefore be added back to operating income when calculating economic earnings. |
| adp-fy2018 | Realized gains on available-for-sale securities | reclassify (e.g. tax, not operating) | yes / no / remove from operating income | Realized gains on available‑for‑sale securities are non‑operating gains that should be excluded from operating earnings when calculating economic earnings. |
| adp-fy2018 | Realized losses on available-for-sale securities | reclassify (e.g. tax, not operating) | yes / no / no adjustment | Realized losses on available‑for‑sale securities are a non‑operating gain/loss on investment securities, a classic example of an item analysts adjust when moving from GAAP earnings to economic earnings. The 10‑K places the loss in the "Other expense/(income), net" table, i.e., below operating income, so it is already excluded from operating profit. The proposed classification to "reclassify (e.g., tax, not operating)" implies an adjustment, which is unnecessary because the loss is already outside operating income. |
| klac-fy2017 | Asset impairment charges | no adjustment | yes / no / add back to operating income | Asset impairment charges are a non‑recurring, non‑cash expense that is disclosed in the cash‑flow reconciliation. Analysts typically add back such charges when converting reported earnings to economic earnings. |
| cdns-fy2016 | Gain on investments, net | no adjustment | yes / no / add back to operating income | The line shows a non‑cash gain on investments that is subtracted in the reconciliation of net income to cash provided by operating activities. Such gains are non‑operating and should be removed from operating income (i.e., added back) when converting reported earnings to economic earnings. |
| now-fy2022 | Change in accounting estimate for data center equipment useful life | no adjustment | yes / no / add back to operating income | The change in accounting estimate for data‑center equipment useful life altered depreciation expense, a non‑recurring accounting adjustment that materially affected operating income. Analysts should adjust for this to obtain economic earnings. The proposal of “no adjustment” is incorrect; the proper treatment is to add back the depreciation reduction (i.e., treat it as an add‑back to operating income). |
| now-fy2022 | Total operating lease payments | already on balance sheet – no adjustment | no / no / no adjustment | The disclosed total operating lease payments of $895 million is a routine cash‑flow disclosure for recurring operating leases. It is not a one‑off gain, loss, impairment, or other unusual item that requires special review when converting reported earnings to economic earnings. The figure represents cash outflows, not an item that is already reflected as a right‑of‑use asset or lease liability on the balance sheet, so the proposed classification of “already on balance sheet – no adjustment” is inaccurate. The appropriate treatment is to make no adjustment, as lease expense is already included in operating income. |
| anet-fy2021 | Total undiscounted operating lease payments (excluding non-lease components) | already on balance sheet – no adjustment | no / no / no adjustment | The disclosed total undiscounted operating lease payments are a regular commitment figure, not a one‑off gain or loss, and therefore not a genuine unusual item that requires adjustment when converting reported earnings to economic earnings. The proposed classification says the item is “already on balance sheet – no adjustment,” but the undiscounted payment amount is presented only in a footnote commitment table, not on the balance sheet; the correct approach is simply to make no adjustment to operating income. |
| acn-fy2022 | Total lease payments (receipts) | already on balance sheet – no adjustment | no / no / no adjustment | The total lease payments (receipts) line is a routine cash‑flow disclosure for operating leases, not a one‑off gain, loss, or other unusual item that requires special review when converting reported earnings to economic earnings. It is a recurring operating‑lease cash flow and does not appear in the income statement, so it does not need to be added back to or removed from operating income. The lease liabilities and right‑of‑use assets are already reflected on the balance sheet, so no further adjustment is required for invested capital. |
| akam-fy2024 | Loss (gain) on cost method investments | no adjustment | yes / no / add back to operating income | The loss on cost‑method investments is a non‑operating, non‑recurring item that should be removed from operating income when converting GAAP earnings to economic earnings. |
| akam-fy2024 | Operating lease obligations | already on balance sheet – no adjustment | no / yes / already on balance sheet – no adjustment | Operating lease obligations are a recurring balance‑sheet liability that is already reflected under ASC 842. They are not a one‑off gain or loss, nor a non‑operating item, so they are not a genuine unusual item for adjusting reported earnings to economic earnings. The MD&A quote explicitly states the total lease obligation, confirming the amount is already recognized on the balance sheet, so the proposed classification of “already on balance sheet – no adjustment” is appropriate. |
| hd-fy2016 | Future minimum payments under operating leases | — | yes / no / capitalise as asset and debt (pre-ASC 842) | Future minimum payments under operating leases represent off‑balance‑sheet lease commitments that analysts adjust for when converting reported earnings to economic earnings and when computing invested capital. The proposed classification of “none” fails to capture the required treatment. Under pre‑ASC 842 accounting (FY‑2016), these commitments should be capitalised as a lease asset and corresponding liability. |
| el-fy2023 | Change in fair value of acquisition-related stock options | add back to operating income | yes / no / add back to operating income | The change in fair‑value of the DECIEM stock‑option liability is a non‑cash compensation expense recorded in SG&A (an operating expense). It is therefore appropriate to add it back to operating income, but it is not a non‑operating or non‑recurring item. |
| khc-fy2021 | Loss on debt extinguishment | reclassify (e.g. tax, not operating) | yes / no / no adjustment | The loss on extinguishment of debt is a non‑operating, non‑recurring financing charge that is already recorded within interest expense, i.e., below operating income. Therefore it does not need to be removed from operating income or re‑classified; it requires no adjustment for NOPAT or invested capital calculations. |
| khc-fy2021 | Total future undiscounted lease payments | already on balance sheet – no adjustment | no / yes / already on balance sheet – no adjustment | The disclosed total future undiscounted lease payments are a standard lease commitment disclosure. Under ASC 842 the related lease liabilities are already reflected on the balance sheet, and the lease expense is included in operating income. Therefore it is not a one‑off or unusual item that requires adjustment to NOPAT, and no re‑classification is needed. |
| khc-fy2021 | Losses/(gains) on sale of business | remove from operating income | yes / no / no adjustment | Loss/(gain) on sale of business is a classic non‑operating, non‑recurring item that analysts normally adjust when moving from GAAP earnings to economic earnings. The 10‑K places it in the “Other expense/(income)” line, which is reported below operating income, so it is already excluded from operating income. Therefore the proposal to “remove from operating income” is inappropriate; the correct treatment is to make no further adjustment. |
| lulu-fy2023 | Operating leases (minimum rent) | already on balance sheet – no adjustment | no / yes / already on balance sheet – no adjustment | Future minimum lease payments are a recurring operating‑lease commitment that is already reflected on the balance sheet as lease liabilities. They are not a one‑off gain or loss, nor a non‑operating tax or restructuring item, so they are not an unusual item requiring separate adjustment when moving from reported to economic earnings. |
| tjx-fy2024 | Loss on property disposals and impairment charges | no adjustment | yes / no / add back to operating income | The line represents a loss on property disposals and impairment charges, which is a non‑recurring, non‑operating, non‑cash expense that should be added back when converting reported earnings to economic earnings. Classifying it as an operating, recurring item with no adjustment is therefore incorrect. |
| tjx-fy2024 | Total lease payments | already on balance sheet – no adjustment | no / yes / no adjustment | The “Total lease payments” figure is a routine cash‑flow summary of operating‑lease payments, not a one‑off gain, loss, or non‑recurring charge. Lease expense is already included in operating income and the related lease liabilities are presented on the balance sheet under ASC 842, so no adjustment to operating income or invested capital is required. |
| mnst-fy2019 | Distributor termination costs | no adjustment | yes / no / add back to operating income | Distributor termination costs are one‑time restructuring expenses that are charged to operating expenses but are not part of the core recurring operations. An analyst should add them back when normalizing earnings. |
| mnst-fy2019 | Intellectual property claim provision | add back to operating income | yes / no / add back to operating income | The note discloses an accrued loss contingency for litigation, a non‑recurring charge that analysts typically adjust for when converting reported earnings to economic earnings. The amount appears in the quoted line. While the assistant correctly suggests adding it back, labeling it as “non‑operating” is inaccurate because litigation expenses are part of operating SG&A, not non‑operating items. |
| mnst-fy2019 | Gain on disposal of property and equipment | — | yes / no / remove from operating income | A gain on disposal of property and equipment is a non‑recurring gain that should be subtracted from operating income when converting reported earnings to economic earnings. |
| mnst-fy2019 | Operating Leases | — | unsure / no / capitalise as asset and debt (pre-ASC 842) | Operating lease commitments are typically an adjustment when converting reported earnings to economic earnings, but the provided excerpt does not contain a tagged line from the 10‑K to confirm the amount or context. Without a verifiable source, we cannot be certain the item is unusual in this filing. The assistant did not assign any classification, so the proposed classification cannot be judged correct. The appropriate treatment for operating lease commitments (pre‑ASC 842) would be to capitalize them as an asset and a corresponding lease liability for invested‑capital calculations. |
| mnst-fy2019 | Valuation allowance | — | unsure / no / reclassify (e.g. tax, not operating) | The item is a valuation allowance, a tax‑balance‑sheet adjustment that affects income tax expense rather than operating performance. It should be re‑classified out of operating income when calculating NOPAT. The assistant left it unadjusted, which is not appropriate. However, the provided excerpts do not contain the quoted line, so we cannot verify the amount or context, leading to an "unsure" rating for genuine unusualness. |
| hon-fy2017 | Repositioning charge | no adjustment | yes / no / add back to operating income | The repositioning charge consists of severance, asset impairments, exit costs and reserve adjustments—typical restructuring items that are non‑recurring and should be excluded from operating earnings when converting to economic earnings. |
| csx-fy2016 | Personal injury reserve reduction | no adjustment | yes / no / add back to operating income | The $28 million reduction in personal‑injury reserves is a change‑in‑estimate (a reserve release) that lowered operating expenses. Such reserve adjustments are non‑recurring and should be added back to operating income when converting reported earnings to economic earnings. |
| lmt-fy2022 | Pension settlement charge | reclassify (e.g. tax, not operating) | yes / no / add back to operating income | The pension settlement charge is a non‑cash, non‑operating, one‑time expense related to transferring pension obligations to an insurer. It is not part of recurring operating performance and should be added back when converting GAAP earnings to economic earnings. The assistant’s proposal to “reclassify (e.g. tax, not operating)” mislabels the item as a tax adjustment, which is inaccurate. |
| lmt-fy2022 | Severance and other charges | no adjustment | yes / no / add back to operating income | Severance and other charges are identified as a restructuring expense, which is typically a non‑recurring or irregular charge that analysts adjust out of operating earnings to arrive at economic earnings. The assistant classified it as a recurring operating item with no adjustment, which is inconsistent with standard practice. |
| lmt-fy2022 | Operating lease obligations | already on balance sheet – no adjustment | no / yes / no adjustment | The item is a schedule of future minimum operating‑lease payments, a normal recurring obligation that is already reflected in the lease liability balance under ASC 842. It is not a one‑off gain or loss, nor an unusual charge, so it does not require special review as an unusual item. Since the lease liability is already on the balance sheet and the expense is recorded in operating income, no further adjustment to operating income or invested capital is needed. |
| lmt-fy2022 | Loss on early extinguishment of debt | reclassify (e.g. tax, not operating) | no / yes / reclassify (e.g. tax, not operating) | The quoted line is a foreign income tax expense line, not a loss on early extinguishment of debt. Tax expense is a non‑operating item that should be excluded from operating income, so the suggested treatment of reclassifying it as a tax item (i.e., no adjustment to operating income) is appropriate. |
| lmt-fy2022 | Settlement charge | reclassify (e.g. tax, not operating) | yes / no / no adjustment | The settlement charge is a non‑cash, non‑operating pension settlement charge related to the transfer of pension obligations to an insurer. It is disclosed as a non‑operating component of FAS expense and appears as a positive adjustment in the cash‑flow reconciliation, indicating it is already excluded from operating income. Therefore, no further re‑classification or adjustment to operating income is needed. |
| noc-fy2021 | Mark-to-market pension and OPB (benefit) expense | remove from operating income | no / no / add back to operating income | Mark‑to‑market pension and OPB expense is a recurring non‑cash accounting adjustment that appears each year. It is not a one‑off gain/loss, acquisition cost, or other unusual item, so it is not a genuine unusual item for economic‑earnings adjustments. In the cash‑flow reconciliation it is subtracted from net earnings, meaning it should be added back to operating income (or to cash earnings), not removed as a gain. |
| noc-fy2021 | Transaction costs | — | yes / no / add back to operating income | Transaction costs are acquisition‑related expenses that are non‑recurring and should be added back to operating income when converting reported earnings to economic earnings. The assistant left the item unclassified, which is incorrect. |
| noc-fy2021 | Make-whole premium | — | unsure / no / no adjustment | The quote provided is a single table row with a make‑whole premium of $54 million. Without the surrounding context it is unclear whether this amount represents a one‑off, non‑recurring expense (e.g., debt extinguishment cost) or a routine financing charge. Such a premium is generally a financing expense, not part of operating income, so it would not be added back to or removed from operating income. Because the assistant gave no classification, the proposal cannot be judged correct. |
| dov-fy2022 | Total lease payments | already on balance sheet – no adjustment | no / no / no adjustment | The quoted line shows a schedule of future lease cash‑flows (Total lease payments) which is a recurring operating commitment, not a one‑off or unusual item such as an impairment or gain. It is not an expense line in the income statement, and while lease liabilities appear on the balance sheet, the total lease payment amount itself is not reported on the balance sheet. Therefore it is not an unusual item to adjust, and the proposal that it is “already on balance sheet – no adjustment” does not match the text; the correct approach is to make no adjustment to operating income for this cash‑flow figure. |
| dov-fy2022 | Loss (gain) on dispositions | remove from operating income | yes / no / add back to operating income | Loss (gain) on dispositions is a non‑recurring gain/loss on asset sales, which analysts normally adjust when moving from reported earnings to economic earnings. The 10‑K shows the amount as a separate line (194 k) and notes it includes working‑capital adjustments related to dispositions, indicating it is not part of core operating profit. The assistant’s proposal to “remove from operating income” would treat the loss as a gain, which is the opposite of the appropriate adjustment; the loss should be added back to operating income. |
| otis-fy2023 | Total restructuring costs | no adjustment | no / yes / no adjustment | The quoted line shows amortization of intangible assets, a routine, recurring operating expense, not a one‑off or unusual item such as restructuring or impairment. Therefore it is not a genuine unusual item and the appropriate classification is to leave it as is (no adjustment). |
| otis-fy2023 | Future minimum operating lease payments | already on balance sheet – no adjustment | no / no / no adjustment | The disclosed figure is the total undiscounted future operating‑lease payments, a routine disclosure of lease commitments. It is not a one‑off gain, loss, or expense that needs to be added back or removed from operating income, nor is it a balance‑sheet item that is missing (the discounted lease liability is already reported). Therefore it is not a genuine unusual item, and the proposed classification of “already on balance sheet – no adjustment” is inaccurate because the undiscounted amount itself is not on the balance sheet. |
| xyl-fy2024 | Gain on remeasurement of previously held equity interest | no adjustment | yes / no / remove from operating income | The gain on remeasurement of previously held equity interest is a non‑operating, one‑time gain that is reported as a separate line item in the cash‑flow reconciliation. It should be removed from operating income when calculating economic earnings. |
| xyl-fy2024 | Restructuring and realignment | remove from operating income | no / no / no adjustment | The quoted passage reports the cash proceeds from a divestiture that was sold at fair value (price equal to fair value less costs to sell). No gain or loss is disclosed, so the $91 million is not a charge or gain that appears in operating income. Therefore it is not a genuine unusual earnings item that requires adjustment, and the proposed classification to 'remove from operating income' is incorrect. The appropriate treatment is no adjustment to operating income. |
| xyl-fy2024 | Operating lease commitments | already on balance sheet – no adjustment | no / yes / already on balance sheet – no adjustment | Operating lease commitments are a recurring, standard component of the balance sheet under ASC 842 and are already reflected in accrued liabilities and ROU assets. They are not a one‑off or non‑recurring item that requires adjustment when moving from GAAP earnings to economic earnings. |
| xyl-fy2024 | Tax-related special items | reclassify (e.g. tax, not operating) | no / no / no adjustment | The quoted text describes the notional amounts of foreign‑currency forward contracts ($19 million and $10 million). It is not a tax‑related charge or gain, nor does it represent a gain, loss, expense, or other item that impacts operating income. Consequently it is not a genuine unusual item that requires adjustment when converting reported earnings to economic earnings, and the proposed classification as a tax‑related reclassification is incorrect. |
| jnj-fy2017 | Asset impairment charge | reclassify (e.g. tax, not operating) | yes / no / add back to operating income | The asset impairment charge is a non‑recurring expense that is included in operating results but does not reflect core operating performance, so it should be added back when normalizing earnings. |
| jnj-fy2017 | Future minimum operating lease payments | capitalise as asset and debt (pre-ASC 842) | no / no / no adjustment | The extracted label refers to future operating‑lease payments, but the quoted text actually describes $839 million of in‑process research and development (IPR&D) intangible assets from acquisitions. This amount is not an operating‑lease commitment and therefore is not the type of unusual lease item the analyst should adjust for NOPAT. Consequently, the proposed classification as a pre‑ASC 842 lease capitalisation is incorrect; the item is already recorded as an intangible asset on the balance sheet and does not affect operating income, so the appropriate treatment is no adjustment. |
| mrk-fy2016 | Restructuring costs | no adjustment | yes / no / add back to operating income | Restructuring costs are explicitly listed as a non‑recurring, unusual expense that management excludes from non‑GAAP measures, indicating they should be added back when converting GAAP operating income to economic earnings. |
| mrk-fy2016 | Acquisition and divestiture-related costs | no adjustment | yes / no / add back to operating income | Acquisition and divestiture-related costs are specifically excluded from non‑GAAP earnings because they are not part of core, recurring operations. They consist of integration, transaction, severance and other one‑off items related to M&A activity, which analysts typically add back when converting GAAP earnings to economic earnings. |
| mrk-fy2016 | Other | remove from operating income | unsure / no / add back to operating income | The line "Other / (67) / (34) / (9)" appears in the reconciliation of GAAP to non‑GAAP earnings and is grouped under “Other items” that the company states are evaluated individually because they are unusual or not indicative of future results. This suggests the amount is a non‑operating, non‑recurring expense that should be excluded from operating income, meaning it should be added back, not removed. |
| mrk-fy2016 | Intangible asset impairment charges | no adjustment | yes / no / add back to operating income | Intangible asset impairment charges are non‑recurring, non‑core expenses that should be added back when converting reported earnings to economic earnings. The assistant’s classification as “operating / recurring / no adjustment” is incorrect. |
| mrk-fy2016 | Restructuring costs | no adjustment | yes / no / add back to operating income | Restructuring costs are a classic non‑recurring, non‑core expense that analysts typically add back when converting GAAP earnings to economic earnings. |
| bdx-fy2017 | Financing costs | reclassify (e.g. tax, not operating) | no / yes / reclassify (e.g. tax, not operating) | The financing costs are described as fees recorded in interest expense, i.e., a non‑operating item. They are acquisition‑related financing fees, not a charge embedded in operating income, so they do not need to be added back to EBIT for NOPAT. The assistant’s suggestion to treat them as a non‑operating, non‑recurring reclassification is appropriate. |
| bdx-fy2017 | Transaction costs | capitalise as asset and debt (pre-ASC 842) | no / yes / capitalise as asset and debt (pre-ASC 842) | The item is a disclosure of future minimum rental commitments for operating leases, a normal recurring obligation rather than a one‑off or unusual charge. It should be treated as an operating‑lease commitment that, for FY‑2017 (pre‑ASC 842), is added to invested capital as both an asset and a liability. |
| bdx-fy2017 | Losses on debt extinguishment | reclassify (e.g. tax, not operating) | yes / no / no adjustment | Losses on debt extinguishment are a non‑operating, non‑recurring financing loss that should be excluded from operating income, but they are already presented below operating income in the 'Other Income (Expense), Net' line. Therefore no adjustment to operating income is required. |
| tmo-fy2022 | Restructuring and other costs | — | yes / no / add back to operating income | Restructuring costs are a classic non‑recurring, unusual expense that analysts typically add back when converting GAAP earnings to economic earnings. The assistant did not classify the item at all, which is incorrect because an adjustment is required. |
| tmo-fy2022 | Charge for valuation allowance on foreign tax credits | — | yes / no / reclassify (e.g. tax, not operating) | A valuation allowance against foreign tax credits is a tax‑related, non‑operating charge that is not part of core operating performance and therefore should be removed from operating income (reclassified). The assistant did not classify the item, so the proposed classification is incomplete. |
| isrg-fy2021 | Loss on investment in Broncus Holding Corporation | reclassify (e.g. tax, not operating) | yes / no / no adjustment | The loss on the Broncus investment is a non‑operating, non‑recurring gain/loss on an equity investment, which is a typical unusual item that analysts adjust when moving from reported to economic earnings. However, the loss is reported under “Interest and other income, net,” i.e., below operating income, so no adjustment to operating income is required; it is already excluded from EBIT. The assistant’s proposal to “reclassify (e.g. tax, not operating)” is not the appropriate treatment. |
| isrg-fy2021 | Future minimum lease payments under non-cancelable operating leases | already on balance sheet – no adjustment | no / yes / already on balance sheet – no adjustment | Future minimum lease payments for non‑cancellable operating leases are a standard recurring operating‑lease commitment that is already reflected on the balance sheet as right‑of‑use assets and lease liabilities under ASC 842. They are not a one‑off gain, loss, or other unusual item requiring adjustment to operating income. |
| isrg-fy2021 | One-time tax charge related to Ninth Circuit Court of Appeals opinion on share-based compensation | reclassify (e.g. tax, not operating) | no / no / no adjustment | The quoted text describes a deferred cash payment portion of the purchase consideration for the Schölly acquisition, not a one‑time tax charge. Therefore the item is not a tax‑related unusual expense that should be reviewed for NOPAT adjustments, and the proposed classification as a tax re‑classifying item is incorrect. |
| isrg-fy2021 | Gain on conversion of preferred shares to common stock in Broncus Holding Corporation | remove from operating income | no / no / no adjustment | The quoted text describes a stock repurchase transaction that reduced common stock and additional paid‑in capital by $8 million and charged retained earnings. This is an equity‑financing activity, not a gain or loss from the sale of assets, restructuring, impairment, or other typical operating‑adjustment items. Consequently it is not a genuine unusual item that should be reviewed when converting reported earnings to economic earnings, and no adjustment to operating income is required. |
| vrtx-fy2023 | Acquired in-process research and development expenses | no adjustment | yes / no / add back to operating income | Acquired in‑process research and development (AIPR&D) expenses are costs incurred to acquire R&D assets that have no alternative future use. They are treated as acquisition‑related, non‑recurring charges and should be added back to operating income when converting GAAP earnings to economic earnings. |
| vrtx-fy2023 | Losses (gains) on equity securities | no adjustment | yes / no / add back to operating income | The line reports a loss on equity securities, a non‑operating, non‑recurring item that is included in net income and therefore should be added back when deriving operating income (NOPAT). |
| hca-fy2020 | Future minimum operating lease payments | already on balance sheet – no adjustment | no / yes / no adjustment | Future minimum operating lease payments are a normal, recurring operating lease commitment. The amount shown (2,702 million) is the undiscounted minimum lease payment, which is already reflected in the balance‑sheet right‑of‑use lease liability (present value 2,052 million). Since lease expense is already included in operating income and the lease liability is on the balance sheet under ASC 842, no adjustment to operating income or invested capital is required. |
| xom-fy2016 | asset impairment charge | reclassify (e.g. tax, not operating) | yes / no / add back to operating income | The $3.3 billion impairment is a non‑recurring, non‑cash charge recognized in the “Depreciation and depletion” line of operating income. Analysts typically add back such impairments when converting reported earnings to economic earnings. |
| xom-fy2016 | Net (gain) on asset sales | remove from operating income | no / no / reclassify (e.g. tax, not operating) | The quoted line is the "Effect of equity method of accounting" shown in the tax reconciliation table, not a net gain on asset sales. The amount (1,682) appears as a tax‑related adjustment, not as a gain from selling assets, so the item is mis‑labelled and not a genuine unusual operating item to adjust. Moreover, because this line is part of the tax reconciliation it is already outside operating income, so the proposed treatment of "remove from operating income" is unnecessary; the correct approach is to treat it as a tax‑related non‑operating item (i.e., reclassify). |
| cop-fy2017 | Impairment of equity method investments (APLNG) | add back to operating income | yes / no / no adjustment | The $2,384 million before‑tax charge is an impairment of an equity‑method investment (APLNG). Impairments of equity‑method investments are non‑recurring, non‑operating items that are normally reported below operating income. Therefore they do not need to be added back to operating income; the operating income figure is already free of this charge. |
| eog-fy2023 | Net gains on mark-to-market financial commodity derivative contracts | no adjustment | yes / no / remove from operating income | The gain on mark‑to‑market financial commodity derivative contracts is reported as a separate line item within operating revenues, but it is a financial (non‑core) item that can be volatile and is not part of the recurring operating performance of an oil‑and‑gas producer. For NOPAT calculations analysts typically exclude such gains, i.e., remove them from operating income. |
| eog-fy2023 | Future minimum lease payments under non-cancellable operating leases | already on balance sheet – no adjustment | no / no / already on balance sheet – no adjustment | Future minimum lease payments are a standard operating‑lease commitment disclosed under ASC 842. They are not a one‑off gain or loss and are already reflected (in discounted form) as lease liabilities on the balance sheet. The extracted amount (1,126 million) is the undiscounted total of future payments, not the liability amount, so it should not be added back to or removed from operating income. The correct approach is to rely on the lease liability already presented (the discounted $1,001 million), i.e., no adjustment to operating income and no separate addition to invested capital. |
| eog-fy2023 | Impairments | no adjustment | yes / no / add back to operating income | Impairments are non‑cash, non‑recurring write‑downs of oil‑ and‑gas assets that are typically added back to operating income when converting reported earnings to economic earnings. |
| psx-fy2019 | Inventory write-downs at CPChem | no adjustment | no / yes / no adjustment | The quoted line describes a non‑recurring equity transaction involving the issuance of 65 million DCP Partners common units. It is not an inventory write‑down, nor is it an item that appears in operating income; therefore it is not a typical unusual operating item that requires adjustment to NOPAT. The proposed classification of “non‑operating / non‑recurring / no adjustment” matches the nature of the item. |
| psx-fy2019 | Impairments | no adjustment | yes / no / add back to operating income | Impairments are non‑recurring, non‑operating charges that should be removed from operating earnings when converting reported earnings to economic earnings. |
| fcx-fy2016 | Metals inventory adjustments | no adjustment | yes / no / add back to operating income | Metals inventory adjustments are non‑cash write‑downs of inventory values, a classic example of an inventory write‑down that analysts typically adjust out of operating earnings because they are not part of core recurring operations. |
| fcx-fy2016 | Net gain on sales of assets | remove from operating income | yes / no / add back to operating income | Net (gain) loss on sales of assets is a non‑recurring gain/loss on disposals, a classic unusual item that should be excluded from operating earnings. Because the line reports a loss, the correct adjustment is to add it back (remove the loss) rather than to remove a gain. |
| lin-fy2021 | Total future undiscounted lease payments | already on balance sheet – no adjustment | no / no / no adjustment | The disclosed total future undiscounted lease payments are a standard lease‑commitment disclosure, not a one‑off gain, loss, impairment, or other unusual item that would require adjustment to reported earnings. The amount is not recorded on the balance sheet (it is undiscounted), so the proposal that it is “already on balance sheet – no adjustment” is inaccurate. The appropriate treatment for NOPAT is to make no adjustment to operating income, while the present‑value lease liability already appears on the balance sheet for invested‑capital calculations. |
| lin-fy2021 | Pension settlement charges | reclassify (e.g. tax, not operating) | no / no / no adjustment | The quoted line describes components of deferred tax assets (tax credits) and does not refer to a pension settlement charge. It is a routine tax balance‑sheet item, not a one‑off or unusual expense that should be adjusted when converting reported earnings to economic earnings. Consequently, the proposed classification as a non‑operating, recurring tax re‑classification is inappropriate; the item requires no adjustment to operating income. |
| mlm-fy2022 | Pension settlement charge | reclassify (e.g. tax, not operating) | yes / no / no adjustment | The settlement charge is a one‑time pension expense that is reported as part of net periodic benefit cost and, per the filing, is included in the line item "Other nonoperating income, net". Because it is already classified outside operating income, no re‑classification or add‑back is needed; the proposed treatment to reclassify it is unnecessary. |
| cmcsa-fy2018 | Severance costs | no adjustment | yes / no / add back to operating income | Severance costs are a restructuring charge that is not part of the core recurring operations and are typically adjusted out when converting reported earnings to economic earnings. |
| chtr-fy2022 | Tax rate changes | reclassify (e.g. tax, not operating) | no / yes / reclassify (e.g. tax, not operating) | The line “Tax rate changes / 47 / 191 / 33” is a component of the income‑tax reconciliation, not a gain or loss within operating income. Tax rate changes are a normal, recurring tax provision item rather than a one‑off or unusual operating event, so it is not a genuine unusual item. For NOPAT calculations the amount should be treated as a non‑operating tax item and therefore re‑classified out of operating income. |

### Cross-check: gpt-oss-120b against gemini-3.5-flash on the 20 items both judged

| Question | Same answer | Different |
|---|---|---|
| Genuine unusual item | 19 | 1 |
| Classification right | 18 | 2 |
| Expected treatment | 16 | 4 |

| Filing | Item | gpt-oss-120b | gemini-3.5-flash |
|---|---|---|---|
| nvda-fy2015 | Charges to cost of sales for inventory provisions | yes / no / add back to operating income | no / yes / no adjustment |
| nvda-fy2015 | Sales of inventory that was previously written-off or written-down | yes / no / remove from operating income | yes / no / remove from operating income |
| nvda-fy2015 | Net gain on sale and disposal of long-lived assets and investments | yes / yes / remove from operating income | yes / yes / remove from operating income |
| nvda-fy2015 | Operating leases | yes / yes / capitalise as asset and debt (pre-ASC 842) | yes / yes / capitalise as asset and debt (pre-ASC 842) |
| nvda-fy2015 | Acquisition-related costs, net | yes / no / add back to operating income | yes / no / add back to operating income |
| symc-fy2015 | Restructuring, separation, and transition costs | yes / yes / add back to operating income | yes / yes / add back to operating income |
| symc-fy2015 | Total minimum future lease payments | yes / yes / capitalise as asset and debt (pre-ASC 842) | yes / yes / capitalise as asset and debt (pre-ASC 842) |
| symc-fy2015 | Tax benefit from IRS audit settlement | yes / yes / reclassify (e.g. tax, not operating) | yes / yes / reclassify (e.g. tax, not operating) |
| symc-fy2015 | Litigation settlement | yes / yes / add back to operating income | yes / yes / add back to operating income |
| ibm-fy2016 | Acquisition-related charges | yes / no / add back to operating income | yes / no / add back to operating income |
| ibm-fy2016 | Workforce rebalancing charges | yes / no / add back to operating income | yes / no / add back to operating income |
| ibm-fy2016 | Real estate capacity charges | yes / no / no adjustment | yes / no / add back to operating income |
| ibm-fy2016 | Foreign currency devaluation loss (Venezuela) | yes / no / no adjustment | yes / yes / reclassify (e.g. tax, not operating) |
| ibm-fy2016 | Operating lease commitments | yes / yes / capitalise as asset and debt (pre-ASC 842) | yes / yes / capitalise as asset and debt (pre-ASC 842) |
| ibm-fy2016 | Bargain purchase gain | yes / yes / remove from operating income | yes / yes / remove from operating income |
| ibm-fy2016 | Impairment of property, plant and equipment | yes / yes / add back to operating income | yes / yes / add back to operating income |
| ibm-fy2016 | Japan tax matter resolution benefit | yes / yes / reclassify (e.g. tax, not operating) | yes / yes / reclassify (e.g. tax, not operating) |
| ibm-fy2016 | Net (gain)/loss on asset sales and other | no / no / remove from operating income | no / no / no adjustment |
| ibm-fy2016 | Operating lease commitments | yes / yes / capitalise as asset and debt (pre-ASC 842) | yes / yes / capitalise as asset and debt (pre-ASC 842) |
| ibm-fy2016 | Acquisition-related charges | yes / no / add back to operating income | yes / no / add back to operating income |

### Failures and partial runs

| Filing | Set | Stage | Cause |
|---|---|---|---|
| adp-fy2018 | test | partial | NOA − capital = -1992.1 M$ |
| anet-fy2021 | test | partial | NOA − capital = 20.3 M$ |
| acn-fy2022 | test | partial | NOA − capital = 1692.2 M$ |
| cost-fy2018 | test | partial | NOA − capital = 7.0 M$ |
| el-fy2023 | test | partial | NOA − capital = -10265.0 M$ |
| khc-fy2021 | test | partial | NOA − capital = 749.0 M$ |
| lulu-fy2023 | test | partial | NOA − capital = 251.5 M$ |
| mnst-fy2019 | test | partial | NOA − capital = 4.3 M$ |
| hon-fy2017 | test | partial | NOA − capital = -155.0 M$ |
| lmt-fy2022 | test | partial | NOA − capital = 916.0 M$ |
| dov-fy2022 | test | partial | NOA − capital = 45.2 M$ |
| otis-fy2023 | test | partial | NOA − capital = 135.0 M$ |
| xyl-fy2024 | test | partial | NOA − capital = 553.0 M$ |
| bdx-fy2017 | test | partial | NOA − capital = -4140.0 M$ |
| vrtx-fy2023 | test | partial | NOA − capital = 83.7 M$ |
| hca-fy2020 | test | partial | NOA − capital = 1993.0 M$ |
| xom-fy2016 | test | partial | NOA − capital = -35102.0 M$ |
| cop-fy2017 | test | partial | NOA − capital = 2662.0 M$ |
| slb-fy2021 | test | partial | NOA − capital = -2044.0 M$ |
| psx-fy2019 | test | partial | NOA − capital = -10298.0 M$ |
| apd-fy2018 | test | partial | NOA − capital = -1090.8 M$ |
| lin-fy2021 | test | partial | NOA − capital = 13.0 M$ |
| mlm-fy2022 | test | partial | NOA − capital = -401.6 M$ |
| chtr-fy2022 | test | partial | ROIC n/m: Net operating assets are zero or negative (suppliers and customers fund the business): a return on them is not meaningful. |


---

📡 free trading signals — daily picks → [https://194-242-56-10.sslip.io/m/gh](https://194-242-56-10.sslip.io/m/gh)
