// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
// Builds a desk run for one 10-K the way the desk does it, with the same
// server functions: read every planned chunk (extract prompt in force), then
// classify each verified item. Real model calls. Writes a footnote.run.v1 file
// (scripts/out/<name>.run.json) that "Import runs" on /evaluate loads; no
// decision is taken here, so the analyst settles every item on the desk.
//
//   DEMO="abnb-fy2023:1559720:0001559720-24-000006:abnb-20231231.htm:ABNB" npm run demo:run
import "./env";
import { writeFile } from "node:fs/promises";
import { it } from "vitest";
import { planChunks } from "@/lib/ai/chunks";
import { classifyItem, extractChunk, filingContext } from "@/lib/ai/server";
import { PROMPT_VERSION } from "@/lib/ai/prompts/current";
import { mergeItems, type ExtractedItem } from "@/lib/ai/verify";
import { ZERO_USAGE, addUsage } from "@/lib/ai/llm";
import type { Classification } from "@/lib/classify/verify";
import { exportRun, type ChunkState, type StoredRun } from "@/lib/runFile";

const [name, cik, accession, doc, ticker] = (process.env.DEMO ?? "").split(":");

it(`demo run ${name}`, async () => {
  const ctx = await filingContext(cik, accession, doc);
  const chunks = planChunks(ctx.doc, 60000);
  let items: ExtractedItem[] = [];
  let usage = ZERO_USAGE;
  const states: ChunkState[] = [];
  for (const c of chunks) {
    const t0 = Date.now();
    const r = await extractChunk(60000, cik, accession, doc, c.ranges);
    items = mergeItems(items, r.items);
    if (!r.cached) usage = addUsage(usage, r.usage);
    states.push({ id: c.id, ranges: c.ranges, sectionIds: c.sectionIds, estTokens: c.estTokens, label: c.sectionIds.join(", "), status: r.cached ? "cached" : "done", items: r.items.length, usage: r.usage, producedBy: `${r.provider}/${r.model}` });
    console.log(name, c.id, r.items.length, "items", `${Math.round((Date.now() - t0) / 1000)} s`, r.cached ? "(cached)" : "");
  }
  const classifications: Record<string, Classification> = {};
  for (const i of items.filter((x) => x.blockIndex !== null)) {
    try {
      const { value } = await classifyItem(cik, accession, doc, { id: i.id, label: i.label, category: i.category, amountAsPrinted: i.amountAsPrinted, unit: i.unit, amountM: i.amountM, negative: i.negative, quote: i.quote, blockIndex: i.blockIndex!, page: i.page, proposedAdjustment: i.proposedAdjustment ?? null }, false);
      classifications[i.id] = value;
      console.log(name, "classified", i.label, "→", value.treatment, value.rule?.id ?? "");
    } catch (e) {
      console.log(name, "classify failed", i.label, (e as Error).message);
    }
  }
  for (const i of items) console.log(name, "ITEM", i.category, "|", i.label, "|", i.amountAsPrinted, i.unit, "|", i.sectionId, "p.", i.page, "|", i.status);
  const run: StoredRun = { chunkTokens: 60000, promptVersion: PROMPT_VERSION, chunks: states, items, journal: [], usage, classifications };
  const file = exportRun({ ticker, cik, accession, doc, company: ctx.company, fiscalYear: ctx.fiscalYear }, run);
  await writeFile(`scripts/out/${name}.run.json`, JSON.stringify(file));
});
