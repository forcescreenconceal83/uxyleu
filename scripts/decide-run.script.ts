// Accepts the items of a run file built by demo:run, as an analyst would in step 3, for the
// before/after screenshots of a demo: only the one-off tax items (ACCEPT=tax-only), or none
// (ACCEPT=none). Debatable items are never decided by script: they stay open for the analyst. Each acceptance is a journal entry with the reason given; unverified
// items need it (CLAUDE.md rule 3). Writes <out>.run.json next to the input.
//   RUNFILE=scripts/out/abnb-fy2023.run.json ACCEPT=tax-only OUT=abnb-after REASON="…" npm run demo:decide
import { readFile, writeFile } from "node:fs/promises";
import { it } from "vitest";
import { isTaxItem } from "@/lib/classify/rules";
import { acceptBothEntries } from "@/lib/review";
import type { RunFile } from "@/lib/runFile";

it("decide", async () => {
  const file = JSON.parse(await readFile(process.env.RUNFILE!, "utf8")) as RunFile;
  const run = file.run;
  const reason = process.env.REASON ?? "Reviewed against the 10-K for the demo";
  const mode = process.env.ACCEPT ?? "none";
  if (mode !== "tax-only" && mode !== "none") throw new Error("ACCEPT is tax-only or none: debatable items are left to the analyst");
  const journal = [...run.journal];
  let t = Date.parse(file.exportedAt);
  for (const item of run.items) {
    const c = run.classifications?.[item.id] ?? null;
    if (!c) continue;
    if (mode === "none" || !isTaxItem({ category: item.category, label: item.label, quote: item.quote, sectionTitle: item.sectionTitle })) continue;
    t += 1000;
    journal.push(...acceptBothEntries(item, c, journal, { reason, now: new Date(t) }));
  }
  const out = { ...file, run: { ...run, journal } };
  await writeFile(process.env.RUNFILE!.replace(/[^/]+\.run\.json$/, `${process.env.OUT}.run.json`), JSON.stringify(out));
  console.log("accepted", journal.length - run.journal.length, "entries");
});
