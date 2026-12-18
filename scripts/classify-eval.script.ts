// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
// Classifier before / after on saved runs (docs/prompt-log.md): for every classified item, the stored
// classification (the prompt version it was made with, today's code without the recurrence rule) against
// the classifier in force (classify.v2 + the recurrence rule), each with the desk's review queue at the
// default threshold, and the analyst's decision when the run has one. Real model calls for the new
// version (cached per item and prompt version). The run files are only read.
//   CLASSIFY_EVAL="data/demo-runs/nvda-fy2015.json,data/demo-runs/symc-fy2015.json" npm run eval:classify
import "./env";
import { readFile, writeFile } from "node:fs/promises";
import { it } from "vitest";
import * as current from "@/lib/ai/prompts/classify";
import { classifyItem } from "@/lib/ai/server";
import type { ExtractedItem } from "@/lib/ai/verify";
import { classifyState, DEFAULT_THRESHOLD } from "@/lib/classify/decisions";
import type { Classification } from "@/lib/classify/verify";
import { reviewReasons, REVIEW_REASON_TEXT } from "@/lib/review";
import type { RunFile } from "@/lib/runFile";

const files = (process.env.CLASSIFY_EVAL ?? "").split(",").filter(Boolean);

const short = (c: { operating: string; recurring: string; treatment: string }) => `${c.operating} / ${c.recurring} / ${c.treatment.replace(" (e.g. tax, not operating)", " (tax)").replace(" (pre-ASC 842)", "").replace(" to operating income", "").replace(" from operating income", "")}`;
const queue = (item: ExtractedItem, c: Classification) => {
  const r = reviewReasons(item, c, DEFAULT_THRESHOLD);
  return r.length ? `To decide (${r.map((x) => REVIEW_REASON_TEXT[x]).join("; ")})` : "Proposed by AI";
};
const same = (a: { operating: string; recurring: string; treatment: string }, b: { operating: string; recurring: string; treatment: string }) => a.operating === b.operating && a.recurring === b.recurring && a.treatment === b.treatment;

it("classifier before / after", async () => {
  const out: string[] = ["| Filing | Item | Before: version · answer · conf. | Before: queue | After: classify.v2 · answer · conf. | Recurrence rule | After: queue | Analyst's decision | v2 vs analyst |", "|---|---|---|---|---|---|---|---|---|"];
  for (const path of files) {
    const file = JSON.parse(await readFile(path, "utf8")) as RunFile;
    const { run, filing } = file;
    for (const item of run.items) {
      const before = run.classifications?.[item.id];
      if (!before) continue;
      const after = (
        await classifyItem(filing.cik, filing.accession, filing.doc, { id: item.id, label: item.label, category: item.category, amountAsPrinted: item.amountAsPrinted, unit: item.unit, amountM: item.amountM, negative: item.negative, quote: item.quote, blockIndex: item.blockIndex!, page: item.page, proposedAdjustment: item.proposedAdjustment ?? null }, false, current)
      ).value;
      const st = classifyState(item.id, before, run.journal);
      const label = st.decided ? st.value : null;
      const vs = !label ? "—" : same(after, label) ? "agrees" : same(before, label) ? "**regression**" : "differs (v1 differed too)";
      out.push(
        `| ${filing.ticker} ${filing.fiscalYear} | ${item.label} | ${before.promptVersion} · ${short(before)} · ${Math.round(before.confidence * 100)}% | ${queue(item, before)} | ${short(after)} · ${Math.round(after.confidence * 100)}%${same(after, before) ? " (same)" : " (**changed**)"} | ${after.recurrence ? `yes: “${after.recurrence.text}”` : "—"} | ${queue(item, after)} | ${label ? `${short(label)}${st.changed ? " (changed by the analyst)" : ""}` : "not decided"} | ${vs} |`,
      );
    }
  }
  await writeFile(process.env.OUT ?? "classify-eval.md", out.join("\n") + "\n");
  console.log(out.join("\n"));
}, 3_600_000);
