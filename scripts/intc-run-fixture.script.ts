// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
// Writes test/fixtures/runs/intc-fy2025.json: an Intel FY2025 run transcribed by hand from the 10-K (quotes,
// pages, amounts) for the step-4 tests and screenshots: not AI output, not a demo run. Decisions are labelled test decisions.
//   npx vitest run --config scripts/vitest.config.mts scripts/intc-run-fixture.script.ts
import { writeFile } from "node:fs/promises";
import { it } from "vitest";
import type { ExtractedItem } from "@/lib/ai/verify";
import { confirmEntry } from "@/lib/classify/decisions";
import type { Classification } from "@/lib/classify/verify";
import { decideEntry } from "@/lib/decisions";
import type { JournalEntry } from "@/lib/journal";
import { exportRun, type StoredRun } from "@/lib/runFile";

const ACC = "0000050863-26-000011";
const SRC = "test fixture (hand-transcribed from the 10-K, not AI output)";
type T = "add back to operating income" | "remove from operating income";
const rows: { label: string; category: string; printed: string; amountM: number; negative?: boolean; quote: string; block: number; sectionId: string | null; title: string | null; page: string; sourceType: "table-row" | "sentence"; treatment: T; operating: "operating" | "non-operating" }[] = [
  { label: "Gain on divestiture of Altera", category: "gain_loss_sale", printed: "5,553", amountM: 5553, quote: "Gain on divestiture of Altera | 5,553 | — | —", block: 937, sectionId: "note-6", title: "Other Financial Statement Details", page: "81", sourceType: "table-row", treatment: "remove from operating income", operating: "non-operating" },
  { label: "Loss on mark-to-market of Escrowed Shares", category: "other", printed: "(1,796)", amountM: 1796, negative: true, quote: "Gain (loss) on mark-to-market of Escrowed Shares | (1,796) | — | —", block: 937, sectionId: "note-6", title: "Other Financial Statement Details", page: "81", sourceType: "table-row", treatment: "add back to operating income", operating: "non-operating" },
  { label: "Gains on equity investments, net", category: "gain_loss_sale", printed: "$514 million", amountM: 514, quote: "In 2025, we recognized net gains on equity investments of $514 million that were primarily driven by realized gains on sales of equity investments, partially offset by 2025 net unrealized losses on equity investments.", block: 394, sectionId: "item-7", title: "Management's Discussion and Analysis of Financial Condition and Results of Operations", page: "28", sourceType: "sentence", treatment: "remove from operating income", operating: "non-operating" },
  { label: "Employee severance and benefit arrangements", category: "restructuring", printed: "$1,790", amountM: 1790, quote: "Employee severance and benefit arrangements | $1,790 | $2,481 | $222", block: 943, sectionId: "note-7", title: "Restructuring and Other Charges", page: "81", sourceType: "table-row", treatment: "add back to operating income", operating: "operating" },
  { label: "Asset impairment charges", category: "impairment", printed: "522", amountM: 522, quote: "Asset impairment charges | 522 | 3,631 | 45", block: 943, sectionId: "note-7", title: "Restructuring and Other Charges", page: "81", sourceType: "table-row", treatment: "add back to operating income", operating: "operating" },
  { label: "Impairment of equipment not yet placed in service", category: "impairment", printed: "$494 million", amountM: 494, quote: "In 2025 and 2024, we determined certain property, plant and equipment, which had not yet been placed in service, exceeded our projected capacity requirements and incurred non-cash impairment charges of $494 million and $2.3 billion, respectively.", block: 484, sectionId: null, title: null, page: "35", sourceType: "sentence", treatment: "add back to operating income", operating: "operating" },
  { label: "Reduction of previously accrued EC fine", category: "litigation", printed: "$163 million", amountM: 163, quote: "Litigation charges and other includes a $163 million benefit recorded in 2025 from the reduction of the previously accrued EC-imposed fine recorded in 2023.", block: 950, sectionId: "note-7", title: "Restructuring and Other Charges", page: "82", sourceType: "sentence", treatment: "remove from operating income", operating: "operating" },
];

it("intc run", async () => {
  const items: ExtractedItem[] = rows.map((r) => ({
    id: `${ACC}:${r.block}:${r.category}:${r.amountM}`,
    label: r.label,
    category: r.category as ExtractedItem["category"],
    amountAsPrinted: r.printed,
    unit: "millions",
    amountM: r.amountM,
    negative: !!r.negative,
    conversion: `${r.amountM.toLocaleString("en-US")} M$`,
    sourceType: r.sourceType,
    quote: r.quote,
    blockIndex: r.block,
    sectionId: r.sectionId,
    sectionTitle: r.title,
    page: r.page,
    confidence: 0.9,
    rationale: SRC,
    summary: SRC,
    proposedAdjustment: r.treatment,
    effectOnNopat: r.treatment === "add back to operating income" ? "increase" : "decrease",
    effectOnInvestedCapital: "none",
    status: "ai",
    flags: [],
    provider: "test fixture",
    model: "hand-transcribed",
    promptVersion: "extract.v5",
    chunkTokens: 0,
  }) as unknown as ExtractedItem);
  const classifications: Record<string, Classification> = {};
  items.forEach((it, k) => {
    const r = rows[k];
    const v = { operating: r.operating, recurring: "non-recurring", treatment: r.treatment } as const;
    classifications[it.id] = { itemId: it.id, ...v, ai: v, rule: null, effectOnNopat: r.treatment === "add back to operating income" ? "increase" : "decrease", effectOnInvestedCapital: "none", confidence: 0.9, rationale: SRC, supportingQuote: r.quote, quoteVerified: true, blockIndex: r.block, page: r.page, sectionId: r.sectionId, flags: [], amountM: r.amountM, provider: "test fixture", model: "hand-transcribed", promptVersion: "classify.v1", usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 }, contextTokens: 0, computedAt: "2026-10-27T12:00:00.000Z" } as unknown as Classification;
  });
  const journal: JournalEntry[] = [];
  let t = Date.parse("2026-10-27T12:00:00.000Z");
  for (const it of items) journal.push({ ...decideEntry(it, journal, "accept", { reason: "Test decision (fixture): accepted as transcribed", now: new Date((t += 1000)) }) });
  for (const it of items) journal.push(confirmEntry({ ...it, status: "validated" }, classifications[it.id], journal, { reason: "Test decision (fixture): classification as transcribed", now: new Date((t += 1000)) }));
  const run = { chunkTokens: 60000, promptVersion: "extract.v5", chunks: [{ id: "test-fixture", ranges: [{ start: 0, end: 1245 }], status: "done" }], items, journal, usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 }, classifications, newSinceLastRun: [], dropped: [], filing: { ticker: "INTC", accession: ACC, company: "INTEL CORP", fiscalYear: "FY2025" } } as unknown as StoredRun;
  const file = exportRun({ ticker: "INTC", cik: "50863", accession: ACC, doc: "intc-20251227.htm", company: "INTEL CORP", fiscalYear: "FY2025" }, run, new Date("2026-10-27T12:30:00.000Z"));
  await writeFile("test/fixtures/runs/intc-fy2025.json", JSON.stringify(file, null, 1));
});
