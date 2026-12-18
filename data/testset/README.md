# Classifier test set (tool 3)

Hand-labelled answers the Evaluate page scores the classifier against. Each answer is scored three ways: **AI alone** (the model's own answer), **AI + code rules** (what the desk proposes) and **AI + analyst** (the classification you confirmed on the desk). There is one file per filing.

## Add a filing

1. Copy `template.json` to `<ticker>-fy<year>.json`, e.g. `nvda-fy2015.json`.
2. Fill in `filing`. Copy `accession` from the desk's run details, e.g. `0001045810-15-000036`.
3. Add one object to `items` per item (copy `itemTemplate`; leave `itemTemplate` out of your file or keep it, it is ignored).
4. Add one line to `lib/testset/index.ts`:
   ```ts
   import nvdaFy2015 from "../../data/testset/nvda-fy2015.json";
   const FILES: [string, unknown][] = [["nvda-fy2015.json", nvdaFy2015]];
   ```
   `npm test` fails if a file in this folder is not listed there, or if a label does not match the format.

## Fields of an item

| Field | What to write |
|---|---|
| `item` | The item's name, as you would say it ("Acquisition-related costs"). |
| `quote` | The exact sentence or table row from the 10-K, as the desk shows it (table cells joined by ` \| `). Labels are matched to the AI's items by this quote, so copy it from the desk's Source box. |
| `page` | The printed page number ("84"), or `null` if the page has none. |
| `operating` | `operating` or `non-operating`. |
| `recurring` | `recurring` or `non-recurring`. |
| `treatment` | One of: `add back to operating income`, `remove from operating income`, `capitalise as asset and debt (pre-ASC 842)`, `already on balance sheet – no adjustment`, `reclassify (e.g. tax, not operating)`, `no adjustment`. Copy it exactly (the dash in "already on balance sheet – no adjustment" is an en dash). |
| `labeller` | Who labelled it. |
| `justification` | One or two sentences: why, with the methodology rule (CLAUDE.md §5) or the filing's wording. The Evaluate page shows it next to every disagreement. |
| `amountM` | Optional: the amount in M$, only needed when two items share a quote. |

## Rules for labelling

- **Label before you look at the AI's classification.** The test set measures the AI. A label copied from the AI's answer measures nothing.
- One labeller per item. When the group disagrees, decide together, write the reasoning in `justification`, and record the accounting decision in `docs/decisions.md`.
- Label the items the analyst **accepted** in step 2 (only those reach the classifier). An item the AI never extracted is listed as "no item" on the Evaluate page.
- Never put labels, quotes or answers from this folder into a prompt. `lib/ai/prompts/leakage.test.ts` checks the reference sets; keep it that way.
- Public 10-K text only. No case material, no personal data.
