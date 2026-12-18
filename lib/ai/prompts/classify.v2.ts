// Classifier prompt (tool 3), version 2: v1 (same schema, same item and filing text) plus two general
// rules on recurrence: an item the text reports for several fiscal years is a sign it recurs, unless
// the text ties it to a specific event; a release or recovery of a provision follows the provisions it
// reverses. Code also sends a "non-recurring" item reported in several years to the analyst
// (lib/classify/recurrence.ts). No company, reference item or answer appears here
// (lib/ai/prompts/leakage.test.ts).

import { CLASSIFY_SYSTEM as V1_SYSTEM } from "./classify.v1";

export { buildClassifyPrompt, ClassificationSchema, TREATMENTS, type ModelClassification, type Treatment } from "./classify.v1";

export const CLASSIFY_PROMPT_VERSION = "classify.v2";

export const CLASSIFY_SYSTEM = `${V1_SYSTEM}
5. An item the text reports for several fiscal years (amounts for the current and earlier years) is a sign that it recurs as part of the company's ordinary business: classify it "recurring" unless the text describes it as unusual or one-off. Items tied to a specific event (acquisition-related costs, restructuring, impairments, litigation, gains or losses on the sale of assets or investments) stay "non-recurring" when the text links them to that event, even if they are reported in several years.
6. A release, reversal or recovery of a provision or reserve (for example an inventory reserve) is classified consistently with the provisions it reverses: if those provisions arise every year as part of the company's ordinary business, so do their releases.`;
