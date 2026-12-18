// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
// The extractor in force (lib/ai/prompts/current.ts) on the reference filings, scored against the
// group's reference items (docs/prompt-log.md). Fresh model calls (the server's answer cache is
// skipped), chunk 60k, RUNS runs per filing.
//   RUNS=3 npm run eval:extract
import "./env";
import { writeFile } from "node:fs/promises";
import { it } from "vitest";
import { planChunks } from "@/lib/ai/chunks";
import { compareWithReference } from "@/lib/ai/evaluate";
import { PROMPT_VERSION } from "@/lib/ai/prompts/current";
import { extractChunk, filingContext } from "@/lib/ai/server";
import { mergeItems, type ExtractedItem } from "@/lib/ai/verify";
import { NVDA_FY2015, REFERENCE_ITEMS } from "@/lib/reference/nvda-fy2015";
import { SYMC_FY2015, SYMC_REFERENCE_ITEMS } from "@/lib/reference/symc-fy2015";

const FILINGS = [
  { name: "NVIDIA FY2015", cik: "1045810", accession: NVDA_FY2015.accession, doc: "nvda-2015x10k.htm", reference: REFERENCE_ITEMS },
  { name: "Symantec FY2015", cik: "849399", accession: SYMC_FY2015.accession, doc: SYMC_FY2015.primaryDocument, reference: SYMC_REFERENCE_ITEMS },
];
const runs = Number(process.env.RUNS ?? 3);

it(`extract ${PROMPT_VERSION} on the reference sets`, async () => {
  const out: unknown[] = [];
  for (const f of FILINGS) {
    const ctx = await filingContext(f.cik, f.accession, f.doc);
    const chunks = planChunks(ctx.doc, 60000);
    for (let run = 1; run <= runs; run++) {
      const t0 = Date.now();
      let items: ExtractedItem[] = [];
      let tokensIn = 0;
      let tokensOut = 0;
      const models = new Set<string>();
      for (const c of chunks) {
        const r = await extractChunk(60000, f.cik, f.accession, f.doc, c.ranges, true);
        items = mergeItems(items, r.items);
        tokensIn += r.usage.inputTokens;
        tokensOut += r.usage.outputTokens;
        models.add(`${r.provider}/${r.model}`);
      }
      const cmp = compareWithReference(items, f.reference);
      const row = {
        filing: f.name,
        run,
        prompt: PROMPT_VERSION,
        calls: chunks.length,
        found: cmp.found.length,
        references: f.reference.length,
        missed: cmp.missed.map((m) => m.label),
        extra: cmp.extra.map((e) => `${e.label} ${e.amountAsPrinted} (${e.category}, ${e.sectionId} p.${e.page})`),
        sourceAgree: cmp.found.filter((x) => x.sourceAgree).length,
        verified: items.filter((i) => i.status !== "unverified").length,
        items: items.length,
        tokens: `${tokensIn} + ${tokensOut}`,
        seconds: Math.round((Date.now() - t0) / 1000),
        models: [...models],
      };
      console.log(JSON.stringify(row));
      out.push(row);
    }
  }
  await writeFile(`scripts/out/extract-eval-${PROMPT_VERSION}.json`, JSON.stringify(out, null, 1));
});
