// Hand-labelled test set for the classifier (tool 3), kept by the group in
// data/testset/ (see its README). One file per filing; each item is matched
// to the AI's item by its quote. Pure, unit-tested.

import { z } from "zod";
import { TREATMENTS } from "../ai/prompts/classify";

export const TESTSET_SCHEMA = "footnote.testset.v1";

export const TestsetItem = z.object({
  /** The item as the labeller names it. */
  item: z.string().min(1),
  /** Exact sentence or table row from the 10-K (cells joined by " | "), as the desk shows it. */
  quote: z.string().min(12),
  /** Printed page number, as in the filing ("62", "F-12"); null if the page has none. */
  page: z.string().nullable(),
  operating: z.enum(["operating", "non-operating"]),
  recurring: z.enum(["recurring", "non-recurring"]),
  treatment: z.enum(TREATMENTS),
  labeller: z.string().min(1),
  justification: z.string().min(1),
  /** Optional: amount in M$, to tell apart two items with the same quote. */
  amountM: z.number().nullable().optional(),
});
export type TestsetItem = z.infer<typeof TestsetItem>;

export const TestsetFile = z.object({
  schema: z.literal(TESTSET_SCHEMA),
  filing: z.object({
    company: z.string().min(1),
    ticker: z.string().min(1),
    accession: z.string().regex(/^\d{10}-\d{2}-\d{6}$/),
    fiscalYear: z.string().min(1),
  }),
  items: z.array(TestsetItem),
});
export type TestsetFile = z.infer<typeof TestsetFile>;

/** Parse one test-set file; the error names the file and the field. */
export function parseTestset(name: string, json: unknown): TestsetFile {
  const parsed = TestsetFile.safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new Error(`data/testset/${name}: ${issue.path.join(".") || "file"} ${issue.message.toLowerCase()}`);
  }
  return parsed.data;
}
