// Regenerates the demo runs (data/demo-runs) with the extraction prompt in force and the classifier,
// real model calls (fresh extraction). Every analyst decision that still applies is kept: an item with
// the same quote and amount (lib/decisions.ts sameProposal) keeps its journal entries (same id) or
// inherits them (a "carry_over" entry for step 2, its step-3 entries copied). A decided item keeps the
// classification the analyst validated; new and undecided items get the classifier's answer. Nothing
// new is decided here. Prints the items that appear and disappear.
//   REGEN="nvda-fy2015,symc-fy2015,aapl-fy2024,abnb-fy2023" npm run demo:regen
import "./env";
import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { it } from "vitest";
import { planChunks } from "@/lib/ai/chunks";
import { ZERO_USAGE, addUsage } from "@/lib/ai/llm";
import { PROMPT_VERSION } from "@/lib/ai/prompts/current";
import { classifyItem, extractChunk, filingContext } from "@/lib/ai/server";
import { mergeItems, type ExtractedItem } from "@/lib/ai/verify";
import type { Classification } from "@/lib/classify/verify";
import { carryOver, itemState, sameProposal } from "@/lib/decisions";
import type { JournalEntry } from "@/lib/journal";
import { exportRun, type ChunkState, type RunFile, type StoredRun } from "@/lib/runFile";

const NEW_RUNS: Record<string, RunFile["filing"]> = {
  "abnb-fy2023": { ticker: "ABNB", cik: "1559720", accession: "0001559720-24-000006", doc: "abnb-20231231.htm", company: "Airbnb, Inc.", fiscalYear: "FY2023" },
};

const names = (process.env.REGEN ?? "").split(",").filter(Boolean);

it.each(names)("regenerate %s", async (name) => {
  const path = `data/demo-runs/${name}.json`;
  const old: RunFile | null = existsSync(path) ? JSON.parse(await readFile(path, "utf8")) : null;
  const filing = old?.filing ?? NEW_RUNS[name];
  const prev: StoredRun = old?.run ?? { chunkTokens: 60000, chunks: [], items: [], journal: [], usage: ZERO_USAGE };
  const ctx = await filingContext(filing.cik, filing.accession, filing.doc);

  // Fresh extraction, every planned chunk.
  let items: ExtractedItem[] = [];
  let usage = ZERO_USAGE;
  const chunks: ChunkState[] = [];
  for (const c of planChunks(ctx.doc, 60000)) {
    const r = await extractChunk(60000, filing.cik, filing.accession, filing.doc, c.ranges, true);
    items = mergeItems(items, r.items);
    usage = addUsage(usage, r.usage);
    chunks.push({ id: c.id, ranges: c.ranges, sectionIds: c.sectionIds, estTokens: c.estTokens, label: c.sectionIds.join(", "), status: "done", items: r.items.length, usage: r.usage, producedBy: `${r.provider}/${r.model}` });
  }

  // Decisions that still apply: same id folds as is; a matched item with a new id inherits them.
  const now = new Date();
  const carry = carryOver(prev.items, prev.journal, items, now);
  const copied: JournalEntry[] = [];
  const classifications: Record<string, Classification> = {};
  for (const item of items) {
    const match = prev.items.find((p) => sameProposal(p, item));
    const oldC = match ? prev.classifications?.[match.id] : undefined;
    const decided = match ? prev.journal.some((e) => e.itemId === match.id && e.tool === "3-classify" && e.decision !== "explain") : false;
    if (match && match.id !== item.id) {
      prev.journal.filter((e) => e.itemId === match.id && e.tool === "3-classify").forEach((e, k) => copied.push({ ...e, id: `${now.toISOString()}:${item.id}:carry3:${k}`, itemId: item.id, reason: e.reason }));
    }
    if (match && oldC && decided) {
      classifications[item.id] = { ...oldC, itemId: item.id };
      continue;
    }
    if (item.blockIndex === null) continue;
    const { value } = await classifyItem(filing.cik, filing.accession, filing.doc, { id: item.id, label: item.label, category: item.category, amountAsPrinted: item.amountAsPrinted, unit: item.unit, amountM: item.amountM, negative: item.negative, quote: item.quote, blockIndex: item.blockIndex, page: item.page, proposedAdjustment: item.proposedAdjustment ?? null }, false);
    classifications[item.id] = value;
  }

  const journal = [...prev.journal, ...carry.entries, ...copied];
  const keep = new Set(items.map((i) => i.id));
  const run: StoredRun = {
    ...prev,
    chunkTokens: 60000,
    promptVersion: PROMPT_VERSION,
    chunks,
    items,
    journal,
    usage,
    classifications,
    explanations: Object.fromEntries(Object.entries(prev.explanations ?? {}).filter(([id]) => keep.has(id))),
    newSinceLastRun: carry.newSinceLastRun,
    dropped: carry.dropped,
  };
  await writeFile(path, JSON.stringify(exportRun(filing, run, now), null, 1));

  const fmt = (i: ExtractedItem) => `${i.label} · ${i.amountAsPrinted} (${i.category}, ${i.sectionId} p.${i.page})`;
  console.log(`== ${name}: ${items.length} items (was ${prev.items.length}, ${prev.promptVersion ?? "—"}), ${carry.entries.length + copied.length} decisions carried to new ids`);
  for (const i of items) console.log(`   ${carry.newSinceLastRun.includes(i.id) ? "NEW " : "kept"} ${fmt(i)} · ${itemState(i, journal).decided ? "decided" : "open"}`);
  for (const d of carry.dropped) console.log(`   GONE ${fmt(d)}`);
});
