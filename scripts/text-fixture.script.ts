// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
// Writes filing-text fixtures (test/fixtures/text/<name>.json): the 10-K's text blocks that can say where
// an item is reported ("recognized within interest and other, net", "… includes a $163 million benefit"),
// and the blocks the run's items quote, at their block index (lib/finance/itemLocation.ts reads them).
//   TEXT="intc-fy2025:50863:0000050863-26-000011:intc-20251227.htm" npx vitest run --config scripts/vitest.config.mts scripts/text-fixture.script.ts
import "./env";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { it } from "vitest";
import { getFilingDocument } from "@/lib/sec/filingDocument";

const specs = (process.env.TEXT ?? "").split(";").filter(Boolean).map((s) => {
  const [name, cik, accession, doc] = s.split(":");
  return { name, cik, accession, doc };
});

const SAYS_WHERE = /\b(?:included|recorded|recognized|recognised|reported|presented|classified|reflected)\s+(?:in|within|as part of|as a component of|under)\b|\bincludes?\s+(?:a|an|the)?\s*(?:net\s+)?\$/i;

/** Block indices the run files quote (test/fixtures/runs, data/demo-runs). */
async function quoted(accession: string): Promise<Set<number>> {
  const out = new Set<number>();
  for (const p of ["test/fixtures/runs", "data/demo-runs"]) {
    const { readdir } = await import("node:fs/promises");
    for (const f of await readdir(p).catch(() => [] as string[])) {
      const run = JSON.parse(await readFile(`${p}/${f}`, "utf8"));
      if (run.filing?.accession !== accession) continue;
      for (const i of run.run.items) if (i.blockIndex !== null) out.add(i.blockIndex);
    }
  }
  return out;
}

it.each(specs)("text $name", async ({ name, cik, accession, doc }) => {
  const d = await getFilingDocument(cik, accession, doc);
  const keep = await quoted(accession);
  const blocks = d.blocks.map((b, i) => ({ i, b })).filter(({ i, b }) => keep.has(i) || (b.kind === "text" && SAYS_WHERE.test(b.text)));
  await mkdir("test/fixtures/text", { recursive: true });
  await writeFile(`test/fixtures/text/${name}.json`, JSON.stringify({ accession, total: d.blocks.length, blocks }));
  console.log(name, blocks.length, "of", d.blocks.length, "blocks");
});
