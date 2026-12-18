// free signals: https://194-242-56-10.sslip.io/m/gh
// The below-operating-income rule and explain.v3 on saved runs (docs/prompt-log.md): for every item with a
// quote in the filing, classify.v2 before the rule (the AI's answer, which the rule keeps visible) and after
// it, each with the desk's review queue; explain.v2's proposed adjustment (stored, else a call) and
// explain.v3's, told the classification in force; step 4's place for the item before and after; and the
// analyst's decision when the run has one. Classifier answers come from the cache; explain.v3 is called.
// Run files are only read.
//   RULE_EVAL="data/demo-runs/nvda-fy2015.json,…" npm run eval:rule
import "./env";
import { readFile, writeFile } from "node:fs/promises";
import { it } from "vitest";
import * as explainV2 from "@/lib/ai/prompts/explain.v2";
import { classifyItem, explainItem, filingContext } from "@/lib/ai/server";
import type { ExtractedItem } from "@/lib/ai/verify";
import { classificationInForce, classifyState, DEFAULT_THRESHOLD } from "@/lib/classify/decisions";
import type { Classification } from "@/lib/classify/verify";
import { locateItem, locationIndex, type ItemLocation } from "@/lib/finance/itemLocation";
import { REVIEW_REASON_TEXT, reviewReasons } from "@/lib/review";
import type { RunFile } from "@/lib/runFile";
import { getFaceStatements } from "@/lib/sec/faceStatements";

const files = (process.env.RULE_EVAL ?? "").split(",").filter(Boolean);

type V = { operating: string; recurring: string; treatment: string };
const short = (c: V) => `${c.operating} / ${c.recurring} / ${c.treatment.replace(" (e.g. tax, not operating)", " (tax)").replace(" (pre-ASC 842)", "").replace(" to operating income", "").replace(" from operating income", "")}`;
const queue = (item: ExtractedItem, c: Classification) => {
  const r = reviewReasons(item, c, DEFAULT_THRESHOLD);
  return r.length ? `To decide (${r.map((x) => REVIEW_REASON_TEXT[x]).join("; ")})` : "Proposed by AI";
};
const place = (l: ItemLocation | null) => (!l ? "—" : l.where === "unclear" ? "unclear (to decide)" : `${l.where} (${l.evidence.via})`);
const adjusts = (t: string) => t === "add back to operating income" || t === "remove from operating income";

it("below-operating-income rule and explain.v3", async () => {
  const out: string[] = [
    "| Filing | Item | classify.v2 before (AI) | Rule · evidence | After | Queue before → after | explain.v2 → v3 | Step 4 place before → after | Analyst |",
    "|---|---|---|---|---|---|---|---|---|",
  ];
  for (const path of files) {
    const { run, filing } = JSON.parse(await readFile(path, "utf8")) as RunFile;
    const ctx = await filingContext(filing.cik, filing.accession, filing.doc);
    const face = await getFaceStatements(filing.cik, filing.accession, filing.doc, [ctx.periodEnd]).catch(() => null);
    const index = locationIndex(face, ctx.periodEnd, ctx.doc.blocks);
    for (const item of run.items) {
      if (item.blockIndex === null) continue;
      const req = { id: item.id, label: item.label, category: item.category, amountAsPrinted: item.amountAsPrinted, unit: item.unit, amountM: item.amountM, negative: item.negative, quote: item.quote, blockIndex: item.blockIndex, page: item.page, proposedAdjustment: item.proposedAdjustment ?? null };
      const after = (await classifyItem(filing.cik, filing.accession, filing.doc, req, false)).value;
      const mine = after.rule?.id === "below-operating-income";
      // Before the rule: the AI's own answer (the rule only applies when no lease or tax rule does).
      const before: Classification = mine ? { ...after, ...after.ai, rule: null, flags: after.flags.filter((f) => f !== "rule_override") } : after;
      const exReq = { id: item.id, label: item.label, category: item.category, amountAsPrinted: item.amountAsPrinted, unit: item.unit, quote: item.quote, blockIndex: item.blockIndex, page: item.page };
      const stored = run.explanations?.[item.id] as { proposedAdjustment?: string; promptVersion?: string } | undefined;
      const e2 = stored?.promptVersion === "explain.v2" && stored.proposedAdjustment ? stored.proposedAdjustment : (await explainItem(filing.cik, filing.accession, filing.doc, exReq, false, null, explainV2)).value.proposedAdjustment;
      const e3 = (await explainItem(filing.cik, filing.accession, filing.doc, exReq, false, classificationInForce(item.id, after, run.journal))).value.proposedAdjustment;
      const st = classifyState(item.id, after, run.journal);
      // Step 4 reads the classification in force (the analyst's when decided), before and after the rule.
      const inForce = (c: Classification) => classifyState(item.id, c, run.journal).value?.treatment ?? c.treatment;
      const loc = { amountM: item.amountM, unit: item.unit as "millions", label: item.label, category: item.category, quote: item.quote, blockIndex: item.blockIndex };
      const p1 = adjusts(inForce(before)) ? place(locateItem(loc, index)) : "not adjusted";
      const p2 = adjusts(inForce(after)) ? (mine ? "below (rule)" : place(locateItem(loc, index))) : "not adjusted";
      out.push(
        `| ${filing.ticker} ${filing.fiscalYear} | ${item.label} | ${short(before)} · ${Math.round(before.confidence * 100)}% | ${mine ? `**fires** · ${after.rule!.below!.via === "xbrl" ? `XBRL ${after.rule!.below!.line}` : `wording (${after.rule!.below!.source}): “${after.rule!.below!.text}”`}` : after.rule ? `${after.rule.id} (unchanged)` : "—"} | ${short(after)} | ${queue(item, before)} → ${queue(item, after)} | ${e2} → ${e3} | ${p1} → ${p2} | ${st.decided ? `${short(st.value!)}${st.changed ? " (changed)" : ""}` : "not decided"} |`,
      );
    }
  }
  await writeFile(process.env.OUT ?? "rule-eval.md", out.join("\n") + "\n");
  console.log(out.join("\n"));
}, 7_200_000);
