// Evaluation on 50 10-K filings (docs/evaluation-50.md). Runs steps 1–7 of the desk on each filing
// of data/eval-50/sample.csv with the same server functions, prompts, model chain and code as the
// app, and NO analyst decision: each run is saved with an empty journal (footnote.run.v1, imports
// on /evaluate as fully open). Step 4 onwards is computed under four item scenarios held in memory
// (lib/eval50/scenarios.ts). Only public 10-K text is sent to the models. Keys are never printed.
//
//   EVAL_PHASE=sample     npm run eval:50   resolve the sample (SEC only, no model call)
//   EVAL_PHASE=run        npm run eval:50   steps 1–7 per filing (resumable; EVAL_ONLY=nvda-fy2015,ibm-fy2016)
//   EVAL_PHASE=stability  npm run eval:50   a second extraction on the 10 stability filings
//   EVAL_PHASE=judge      npm run eval:50   the independent judge (Gemini), stored apart
//   EVAL_PHASE=report     npm run eval:50   metrics.csv, judge.csv, summary, human-audit.xlsx
import "./env";
import { existsSync } from "node:fs";
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { it } from "vitest";
import { aiErrorResponse } from "@/app/api/ai/errors";
import { BACKOFF, backoffDelay } from "@/lib/ai/backoff";
import { geminiAdapter } from "@/lib/ai/adapters/gemini";
import { scalewayAdapter } from "@/lib/ai/adapters/scaleway";
import { ChainError } from "@/lib/ai/chain";
import { planChunks, splitChunk, type Chunk } from "@/lib/ai/chunks";
import { buildExplainContext } from "@/lib/ai/explainContext";
import { ZERO_USAGE, addUsage, completeJson, LlmRateLimitError, type LlmUsage } from "@/lib/ai/llm";
import { PROMPT_VERSION } from "@/lib/ai/prompts/current";
import { CLASSIFY_PROMPT_VERSION } from "@/lib/ai/prompts/classify";
import { JUDGE_PROMPT_VERSION, JUDGE_SYSTEM, JudgeSchema, buildJudgePrompt, type JudgeVerdict } from "@/lib/ai/prompts/judge.v1";
import { MAPLINE_PROMPT_VERSION } from "@/lib/ai/prompts/mapline.v2";
import { callTimeoutMs, chunkTokensFrom, classifyItem, extractChunk, filingContext, proposeLineSide, type FilingContext } from "@/lib/ai/server";
import { locateQuote, mergeItems, type ExtractedItem } from "@/lib/ai/verify";
import { runChecks, summarize } from "@/lib/checks/runChecks";
import type { Classification } from "@/lib/classify/verify";
import { amountMatchesQuote, costOf, looseMatch, median, parseCsv, priceFrom, quoteVerbatim, seededSample, share, stability, strictMatch, toCsv, type Cell } from "@/lib/eval50/metrics";
import { SCENARIOS, scenarioRows, type Scenario } from "@/lib/eval50/scenarios";
import { settledRowsFrom } from "@/lib/finance/adjustments";
import { applicability } from "@/lib/finance/applicability";
import type { FactSet } from "@/lib/finance/facts";
import type { PrintedInput } from "@/lib/finance/printedLines";
import { computeReformulation, type Reformulation } from "@/lib/finance/reformulation";
import { detectLeaseRegime } from "@/lib/filing/leaseRegime";
import { printedStatement } from "@/lib/filing/statementRows";
import { dgs10On } from "@/lib/fred";
import { getPeerFigures } from "@/lib/peers/load";
import { PEERS_BUDGET_MS, proposePeersFor } from "@/lib/peers/sec";
import { dataDefaults, type FredRate } from "@/lib/reformulate/defaults";
import { REFERENCE_ASSUMPTIONS } from "@/lib/reformulate/decisions";
import { needsAi, openLines, proposalsFor, toConfirm, withProposals, type StoredLineProposal } from "@/lib/reformulate/lineProposals";
import { roicOpen } from "@/lib/roic/decisions";
import { economicEarnings } from "@/lib/roic/economic";
import { computeRoicRatios } from "@/lib/roic/ratios";
import { highRoicSentence } from "@/lib/roic/scene";
import { computeWacc, roicDefaults } from "@/lib/roic/wacc";
import { exportRun, type ChunkState, type RunFile, type StoredRun } from "@/lib/runFile";
import { pickFiscalYear } from "@/lib/run";
import { findRelatedFiler, list10KFilings, lookupTicker } from "@/lib/sec/company";
import { getFaceStatements } from "@/lib/sec/faceStatements";
import { getRunFacts } from "@/lib/sec/facts";
import { getFilingDocument } from "@/lib/sec/filingDocument";
import { getExtensionFacts } from "@/lib/sec/instance";
import { getPublicFloat } from "@/lib/sec/publicFloat";
import { filingDocumentUrl } from "@/lib/sec/parse";
import { compareWithReference } from "@/lib/ai/evaluate";
import { REFERENCE_ITEMS } from "@/lib/reference/nvda-fy2015";
import { SYMC_REFERENCE_ITEMS } from "@/lib/reference/symc-fy2015";
import { ALTERNATES, AUDIT_N, AUDIT_SEED, DEV_SET, EXCLUDED, STABILITY_N, STABILITY_SEED, TEST_CANDIDATES, type Candidate } from "./eval50.config";

const DIR = "data/eval-50";
const LOG = "scripts/out/eval50.log";
const phase = process.env.EVAL_PHASE ?? "run";
const only = new Set((process.env.EVAL_ONLY ?? "").split(",").map((s) => s.trim()).filter(Boolean));
/** EUR per million tokens (Scaleway qwen3.6-35b-a3b, set in .env.local); Gemini tokens are reported, not priced. */
const PRICES = { inPerM: priceFrom(process.env.EVAL_PRICE_IN), outPerM: priceFrom(process.env.EVAL_PRICE_OUT) };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/\s+/g, " ").slice(0, 400);

async function log(...parts: unknown[]) {
  const line = `${new Date().toISOString()} ${parts.map(String).join(" ")}`;
  console.log(line);
  await appendFile(LOG, `${line}\n`);
}

// ---------- the fetch meter: counts model calls, tokens and SEC requests; changes nothing ----------

interface ModelUse {
  calls: number;
  rateLimited: number;
  failed: number;
  inputTokens: number;
  outputTokens: number;
}
interface Meter {
  models: Record<string, ModelUse>;
  sec: number;
  fred: number;
}
const newMeter = (): Meter => ({ models: {}, sec: 0, fred: 0 });
let meter = newMeter();
const realFetch = globalThis.fetch;
globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  let res: Response;
  try {
    res = await realFetch(input, init);
  } catch (e) {
    // A request that never got an answer (network error, abort): counted as a failed call of that model.
    const gemini = url.includes("generativelanguage.googleapis.com");
    if (gemini || url.includes("api.scaleway.ai")) {
      let model = "?";
      try {
        model = gemini ? `gemini/${decodeURIComponent(/models\/([^:]+):/.exec(url)?.[1] ?? "?")}` : `scaleway/${JSON.parse(String(init?.body ?? "{}")).model ?? "?"}`;
      } catch {
        // keep "?"
      }
      const m = (meter.models[model] ??= { calls: 0, rateLimited: 0, failed: 0, inputTokens: 0, outputTokens: 0 });
      m.calls++;
      m.failed++;
    }
    throw e;
  }
  try {
    const gemini = url.includes("generativelanguage.googleapis.com");
    if (gemini || url.includes("api.scaleway.ai")) {
      const model = gemini ? `gemini/${decodeURIComponent(/models\/([^:]+):/.exec(url)?.[1] ?? "?")}` : `scaleway/${JSON.parse(String(init?.body ?? "{}")).model ?? "?"}`;
      const m = (meter.models[model] ??= { calls: 0, rateLimited: 0, failed: 0, inputTokens: 0, outputTokens: 0 });
      m.calls++;
      if (res.status === 429) m.rateLimited++;
      else if (!res.ok) m.failed++;
      else {
        const body = await res.clone().json().catch(() => null);
        if (body?.usage) {
          m.inputTokens += body.usage.prompt_tokens ?? 0;
          m.outputTokens += body.usage.completion_tokens ?? 0;
        } else if (body?.usageMetadata) {
          m.inputTokens += body.usageMetadata.promptTokenCount ?? 0;
          m.outputTokens += (body.usageMetadata.candidatesTokenCount ?? 0) + (body.usageMetadata.thoughtsTokenCount ?? 0);
        }
      }
    } else if (url.includes("sec.gov")) meter.sec++;
    else if (url.includes("stlouisfed.org")) meter.fred++;
  } catch {
    // metering never breaks a call
  }
  return res;
};
const totals = (m: Meter) => Object.values(m.models).reduce((t, u) => ({ calls: t.calls + u.calls, inputTokens: t.inputTokens + u.inputTokens, outputTokens: t.outputTokens + u.outputTokens }), { calls: 0, inputTokens: 0, outputTokens: 0 });
/** Priced tokens: Scaleway only (the EVAL_PRICE_* values are Scaleway's); Gemini is reported as tokens. */
const scalewayUse = (m: Meter) => Object.entries(m.models).filter(([k]) => k.startsWith("scaleway/")).reduce((t, [, u]) => ({ inputTokens: t.inputTokens + u.inputTokens, outputTokens: t.outputTokens + u.outputTokens }), { inputTokens: 0, outputTokens: 0 });

// ---------- the sample ----------

export interface SampleRow {
  name: string;
  set: "development" | "test";
  ticker: string;
  cik: string;
  fiscal_year: string;
  period_end: string;
  accession: string;
  primary_doc: string;
  company: string;
  sic: string;
  sector: string;
  lease_regime: string;
  regime_basis: string;
  regime_evidence: string;
  stability: string;
  audit: string;
  replaces: string;
}
const SAMPLE_COLS: (keyof SampleRow)[] = ["name", "set", "ticker", "cik", "fiscal_year", "period_end", "accession", "primary_doc", "company", "sic", "sector", "lease_regime", "regime_basis", "regime_evidence", "stability", "audit", "replaces"];

async function readSample(): Promise<SampleRow[]> {
  return parseCsv(await readFile(`${DIR}/sample.csv`, "utf8")) as unknown as SampleRow[];
}

async function resolveCandidate(c: Candidate): Promise<SampleRow | string> {
  if (EXCLUDED.has(c.ticker)) return "seen in development";
  const match = await lookupTicker(c.ticker);
  if (!match) return "ticker not found";
  let company = await list10KFilings(match.cik);
  let cik = match.cik;
  // As step 1 does (app/api/sec/company): no 10-K under the ticker's registrant → the related filer's.
  if (!company.filings.length) {
    const related = await findRelatedFiler(match);
    if (related) {
      company = related.filings;
      cik = related.cik;
    }
  }
  const fit = applicability(company.sic);
  if (fit.kind !== "operating") return `SIC ${company.sic}: ${fit.badge}`;
  const filing = pickFiscalYear(company.filings, c.fy);
  if (!filing) return `no 10-K for FY${c.fy}`;
  try {
    await getRunFacts(cik, filing.accessionNumber);
  } catch (e) {
    return `no XBRL facts: ${errText(e)}`;
  }
  const doc = await getFilingDocument(String(cik), filing.accessionNumber, filing.primaryDocument);
  const regime = detectLeaseRegime(doc, filing.reportDate);
  const lease = regime.regime === "asc842" ? "asc842" : "pre-842";
  if (lease !== c.expected) return `lease regime ${lease} (${regime.basis}), expected ${c.expected}`;
  return {
    name: `${c.ticker.toLowerCase()}-fy${c.fy}`,
    set: "test",
    ticker: c.ticker,
    cik: String(cik),
    fiscal_year: `FY${c.fy}`,
    period_end: filing.reportDate,
    accession: filing.accessionNumber,
    primary_doc: filing.primaryDocument,
    company: company.name,
    sic: company.sic ?? "",
    sector: c.sector,
    lease_regime: lease,
    regime_basis: regime.basis,
    regime_evidence: regime.evidence ?? "",
    stability: "",
    audit: "",
    replaces: "",
  };
}

async function resolveDev(d: (typeof DEV_SET)[number]): Promise<SampleRow> {
  let accession = d.accession;
  let doc = "";
  if (!accession) {
    const run = JSON.parse(await readFile(`data/demo-runs/${d.ticker.toLowerCase()}-fy2015.json`, "utf8")) as RunFile;
    accession = run.filing.accession;
    doc = run.filing.doc;
  }
  const company = await list10KFilings(Number(d.cik));
  const filing = company.filings.find((f) => f.accessionNumber === accession)!;
  doc ||= filing.primaryDocument;
  const fdoc = await getFilingDocument(d.cik, accession, doc);
  const regime = detectLeaseRegime(fdoc, filing.reportDate);
  return {
    name: `${d.ticker.toLowerCase()}-fy2015`,
    set: "development",
    ticker: d.ticker,
    cik: d.cik,
    fiscal_year: "FY2015",
    period_end: filing.reportDate,
    accession,
    primary_doc: doc,
    company: company.name,
    sic: company.sic ?? "",
    sector: d.sector,
    lease_regime: regime.regime === "asc842" ? "asc842" : "pre-842",
    regime_basis: regime.basis,
    regime_evidence: regime.evidence ?? "",
    stability: "",
    audit: "",
    replaces: "",
  };
}

async function phaseSample() {
  const rows: SampleRow[] = [];
  for (const d of DEV_SET) rows.push(await resolveDev(d));
  const usedAlt = new Set<string>();
  const usedTicker = new Set<string>();
  const failures: string[] = [];
  for (const c of TEST_CANDIDATES) {
    let got = await resolveCandidate(c);
    let replaces = "";
    if (typeof got === "string") {
      failures.push(`${c.ticker} FY${c.fy}: ${got}`);
      replaces = `${c.ticker} FY${c.fy} (${got})`;
      for (const a of ALTERNATES.filter((x) => x.sector === c.sector && x.expected === c.expected)) {
        const key = `${a.ticker}-${a.fy}`;
        if (usedAlt.has(key) || usedTicker.has(a.ticker)) continue;
        usedAlt.add(key);
        const r = await resolveCandidate(a);
        if (typeof r !== "string") {
          got = r;
          break;
        }
        failures.push(`  alternate ${a.ticker} FY${a.fy}: ${r}`);
      }
    }
    if (typeof got === "string") {
      failures.push(`  no alternate left for ${c.ticker}`);
      continue;
    }
    usedTicker.add(got.ticker);
    rows.push({ ...got, replaces });
    await log("sample", got.name, got.accession, got.lease_regime, got.regime_basis, replaces);
  }
  const test = rows.filter((r) => r.set === "test").map((r) => r.name);
  const stab = new Set(seededSample(test, STABILITY_N, STABILITY_SEED));
  const audit = new Set(seededSample(test, AUDIT_N, AUDIT_SEED));
  for (const r of rows) {
    r.stability = stab.has(r.name) ? "yes" : "";
    r.audit = audit.has(r.name) ? "yes" : "";
  }
  await writeFile(`${DIR}/sample.csv`, toCsv(SAMPLE_COLS, rows.map((r) => SAMPLE_COLS.map((k) => r[k]))));
  await writeFile(`${DIR}/sample-failures.txt`, failures.join("\n") + "\n");
  await log("sample written:", rows.length, "filings;", failures.length, "failure lines");
}

// ---------- steps 1–7 for one filing ----------

interface ScenarioResult {
  scenario: Scenario;
  itemsApplied: number;
  itemsNotApplied: { label: string; reason: string }[];
  nopatM: number | null;
  noaM: number | null;
  netDebtM: number | null;
  equityM: number | null;
  roic: number | null;
  roicNm: string | null;
  reportedRoic: number | null;
  wacc: number | null;
  economicEarningsM: number | null;
  tieOutDifferenceM: number | null;
  tieOutOk: boolean | null;
  nopatCheckM: number | null;
  blocking: string[];
  checks: { pass: number; warn: number; fail: number; total: number; failed: { id: string; title: string; status: string; explanation: string }[] };
  roicOpen: string[];
  pendingLineProposals: number;
  assumptions: { taxRate: number | null; leaseRate: number | null; operatingCashShare: number | null };
}

export interface FilingResult {
  name: string;
  set: string;
  attempts: number;
  completed: boolean;
  failedStage: string | null;
  error: string | null;
  startedAt: string;
  seconds: number;
  stepSeconds: Record<string, number>;
  meter: Meter;
  promptVersions: { extract: string; classify: string; mapline: string };
  chunks: { id: string; status: string; producedBy?: string; error?: string }[];
  chunkRetries: ChunkRetry[];
  classifyErrors: { label: string; error: string }[];
  maplineErrors: { key: string; error: string }[];
  lineProposalsAi: number;
  items: {
    id: string;
    label: string;
    category: string;
    amountM: number | null;
    located: boolean;
    verbatim: boolean;
    amountMatch: boolean | null;
    flags: string[];
    model: string;
    status: string;
    reasons: string[];
    disagreement: boolean;
    ruleId: string | null;
    ruleOverrode: boolean;
    recurrence: boolean;
    aiTreatment: string | null;
    treatment: string | null;
    confidence: number | null;
    classifyModel: string | null;
  }[];
  leaseRegime: string | null;
  scenarios: ScenarioResult[];
  peers: { status: "ok" | "error" | "skipped"; proposed: number; figures: number; medianRoic: number | null; error?: string };
}

const fredCache = new Map<string, FredRate | null>();
async function fredOn(date: string): Promise<FredRate | null> {
  if (!process.env.FRED_API_KEY) return null;
  if (!fredCache.has(date)) fredCache.set(date, await dgs10On(date).then((d) => ({ rate: d.rate, date: d.date })).catch(() => null));
  return fredCache.get(date)!;
}

/** The status and body the desk's route would return for an error (app/api/ai/errors.ts). */
async function asRoute(e: unknown): Promise<{ status: number; body: { error?: string; retryAfterMs?: number | null } }> {
  try {
    const res = aiErrorResponse(e);
    return { status: res.status, body: await res.json() };
  } catch {
    return { status: 500, body: { error: errText(e) } };
  }
}

export interface ChunkRetry {
  chunk: string;
  sections: string;
  /** Why the first try failed (the route's message and each model's reason). */
  reason: string;
  outcome: "recovered" | "failed again" | "split";
  /** The retry's own result: items found, or its error. */
  detail: string;
}

/**
 * Step 2 as the desk runs it (useExtraction): sequential chunks, backoff on 429, split on 408/413.
 * Then, once, every chunk that ended in error is tried again after the others (the evaluation's
 * mechanical retry, reported per chunk; never a decision on content).
 */
async function extractAll(s: SampleRow, ctx: FilingContext, fresh: boolean) {
  const tokens = chunkTokensFrom(null);
  let queue: { chunk: Chunk; retry: boolean }[] = planChunks(ctx.doc, tokens).map((chunk) => ({ chunk, retry: false }));
  let items: ExtractedItem[] = [];
  let usage: LlmUsage = ZERO_USAGE;
  const states: ChunkState[] = [];
  const retries: ChunkRetry[] = [];
  let retried = false;
  for (let k = 0; k < queue.length || !retried; k++) {
    if (k >= queue.length) {
      // End of the first pass: queue each failed chunk once more.
      retried = true;
      const failed = states.filter((st) => st.status === "error");
      queue = [...queue, ...failed.map((st) => ({ chunk: { id: st.id, ranges: st.ranges, sectionIds: st.sectionIds, estTokens: st.estTokens } as Chunk, retry: true }))];
      if (k >= queue.length) break;
    }
    const { chunk, retry } = queue[k];
    const label = chunk.sectionIds.join(", ");
    const before = retry ? states.findIndex((st) => st.id === chunk.id && st.status === "error") : -1;
    const record = (state: ChunkState, outcome: ChunkRetry["outcome"], detail: string) => {
      if (retry && before >= 0) {
        retries.push({ chunk: chunk.id, sections: label, reason: states[before].error ?? "", outcome, detail });
        states.splice(before, 1, state);
      } else states.push(state);
    };
    if (retry) await log(s.name, "chunk", chunk.id, "retry after the other chunks");
    for (let attempt = 1; attempt <= BACKOFF.attempts; attempt++) {
      try {
        const r = await extractChunk(tokens, s.cik, s.accession, s.primary_doc, chunk.ranges, fresh);
        items = mergeItems(items, r.items);
        if (!r.cached) usage = addUsage(usage, r.usage);
        record({ id: chunk.id, ranges: chunk.ranges, sectionIds: chunk.sectionIds, estTokens: chunk.estTokens, label, status: r.cached ? "cached" : "done", items: r.items.length, usage: r.usage, producedBy: `${r.provider}/${r.model}` }, "recovered", `${r.items.length} items, ${r.provider}/${r.model}`);
        await log(s.name, "chunk", chunk.id, r.items.length, "items", `${r.provider}/${r.model}`, retry ? "(retry: recovered)" : "");
        break;
      } catch (e) {
        const { status, body } = await asRoute(e);
        if (status === 429 && attempt < BACKOFF.attempts) {
          const wait = backoffDelay(attempt, body.retryAfterMs ?? null);
          await log(s.name, "chunk", chunk.id, "rate-limited, waiting", Math.round(wait / 1000), "s");
          await sleep(wait);
          continue;
        }
        if (status === 408 || status === 413) {
          const halves = splitChunk(ctx.doc, chunk, tokens);
          if (halves) {
            const why = status === 413 ? "too large · split" : "too slow · split";
            record({ id: chunk.id, ranges: chunk.ranges, sectionIds: chunk.sectionIds, estTokens: chunk.estTokens, label, status: "split", error: why }, "split", why);
            queue = [...queue.slice(0, k + 1), ...halves.map((h) => ({ chunk: h, retry: false })), ...queue.slice(k + 1)];
            await log(s.name, "chunk", chunk.id, "split", status);
            break;
          }
        }
        // Each model's own reason (the chain's message lists outcomes only); no key ever appears in these messages.
        const detail = e instanceof ChainError ? ` [${e.attempts.map((a) => `${a.provider}/${a.model}: ${a.outcome}${a.message ? ` (${a.message.slice(0, 200)})` : ""}`).join("; ")}]` : "";
        const error = `${body.error ?? `HTTP ${status}`}${detail}`;
        record({ id: chunk.id, ranges: chunk.ranges, sectionIds: chunk.sectionIds, estTokens: chunk.estTokens, label, status: "error", error }, "failed again", error);
        await log(s.name, "chunk", chunk.id, "error", status, error, retry ? "(retry: failed again)" : "");
        break;
      }
    }
  }
  return { items, usage, states, retries };
}

/** Step 3 as the desk runs it (useReview): one call per located item, backoff on 429. */
async function classifyAll(s: SampleRow, items: ExtractedItem[]) {
  const classifications: Record<string, Classification> = {};
  const errors: { label: string; error: string }[] = [];
  for (const i of items.filter((x) => x.blockIndex !== null)) {
    for (let attempt = 1; attempt <= BACKOFF.attempts; attempt++) {
      try {
        const { value } = await classifyItem(s.cik, s.accession, s.primary_doc, { id: i.id, label: i.label, category: i.category, amountAsPrinted: i.amountAsPrinted, unit: i.unit, amountM: i.amountM, negative: i.negative, quote: i.quote, blockIndex: i.blockIndex!, page: i.page, proposedAdjustment: i.proposedAdjustment ?? null }, true);
        classifications[i.id] = value;
        await log(s.name, "classified", JSON.stringify(i.label), "→", value.treatment, value.rule?.id ?? "", value.model);
        break;
      } catch (e) {
        const { status, body } = await asRoute(e);
        if (status === 429 && attempt < BACKOFF.attempts) {
          await sleep(backoffDelay(attempt, body.retryAfterMs ?? null));
          continue;
        }
        errors.push({ label: i.label, error: body.error ?? `HTTP ${status}` });
        await log(s.name, "classify failed", JSON.stringify(i.label), body.error ?? status);
        break;
      }
    }
  }
  return { classifications, errors };
}

const ratioValue = (r: { ok: boolean; value?: number }) => (r.ok ? (r as { value: number }).value : null);

async function runFiling(s: SampleRow, attempts: number): Promise<FilingResult> {
  meter = newMeter();
  const t0 = Date.now();
  const stepSeconds: Record<string, number> = {};
  let stage = "1";
  const mark = (step: string, since: number) => (stepSeconds[step] = Math.round((Date.now() - since) / 100) / 10);
  const result: FilingResult = {
    name: s.name,
    set: s.set,
    attempts,
    completed: false,
    failedStage: null,
    error: null,
    startedAt: new Date(t0).toISOString(),
    seconds: 0,
    stepSeconds,
    meter,
    promptVersions: { extract: PROMPT_VERSION, classify: CLASSIFY_PROMPT_VERSION, mapline: MAPLINE_PROMPT_VERSION },
    chunks: [],
    chunkRetries: [],
    classifyErrors: [],
    maplineErrors: [],
    lineProposalsAi: 0,
    items: [],
    leaseRegime: null,
    scenarios: [],
    peers: { status: "skipped", proposed: 0, figures: 0, medianRoic: null },
  };
  try {
    // Step 1: the company and its 10-K (SPACs are blocked here, as on the desk).
    let t = Date.now();
    const ctx = await filingContext(s.cik, s.accession, s.primary_doc);
    const company = await list10KFilings(Number(s.cik));
    const fit = applicability(company.sic);
    if (fit.kind === "blocked") throw new Error(fit.text);
    mark("1", t);

    // Step 2: extraction, every planned chunk, fresh (no cached answer from development).
    stage = "2";
    t = Date.now();
    const ex = await extractAll(s, ctx, true);
    result.chunks = ex.states.map((c) => ({ id: c.id, status: c.status, producedBy: c.producedBy, error: c.error }));
    result.chunkRetries = ex.retries;
    if (!ex.states.some((c) => c.status === "done" || c.status === "cached")) throw new Error(`every chunk failed: ${ex.states.map((c) => c.error).join("; ")}`);
    mark("2", t);

    // Step 3: classification of each located item, fresh.
    stage = "3";
    t = Date.now();
    const cl = await classifyAll(s, ex.items);
    result.classifyErrors = cl.errors;
    mark("3", t);

    const stored: Record<string, StoredLineProposal> = {};
    const run: StoredRun = { chunkTokens: chunkTokensFrom(null), promptVersion: PROMPT_VERSION, chunks: ex.states, items: ex.items, journal: [], usage: ex.usage, classifications: cl.classifications, lineProposals: stored };
    const rows = settledRowsFrom(run);
    result.items = rows.map((r) => {
      const i = r.proposal;
      const c = r.c;
      return {
        id: i.id,
        label: i.label,
        category: i.category,
        amountM: i.amountM,
        located: i.blockIndex !== null,
        verbatim: i.blockIndex !== null && quoteVerbatim(ctx.doc.blocks[i.blockIndex], i.quote),
        amountMatch: amountMatchesQuote(i),
        flags: i.flags,
        model: `${i.provider}/${i.model}`,
        status: r.state.status,
        reasons: r.state.reasons,
        disagreement: !!r.state.disagreement,
        ruleId: c?.rule?.id ?? null,
        ruleOverrode: !!c?.rule?.overrode,
        recurrence: !!c?.recurrence,
        aiTreatment: c?.ai.treatment ?? null,
        treatment: c?.treatment ?? null,
        confidence: c?.confidence ?? null,
        classifyModel: c ? `${c.provider}/${c.model}` : null,
      };
    });

    // Step 4: the reformulation, as useReformulation composes it, under each scenario.
    stage = "4";
    t = Date.now();
    const facts: FactSet = await getRunFacts(Number(s.cik), s.accession);
    const ext = await getExtensionFacts(s.cik, s.accession).catch(() => ({ instance: null, facts: [], leaseLocations: [] }));
    const ends = [facts.periodEnd, ...(facts.priorEnd ? [facts.priorEnd] : [])];
    const face = await getFaceStatements(s.cik, s.accession, s.primary_doc, ends).catch(() => null);
    const printed: PrintedInput = { balance: printedStatement(ctx.doc, "balance"), income: printedStatement(ctx.doc, "income"), extensions: ext.facts, face: face ? { balance: face.balance, income: face.income } : null, text: ctx.doc };
    const years = { current: facts.periodEnd.slice(0, 4), prior: (facts.priorEnd ?? "").slice(0, 4) };
    const publicFloat = await getPublicFloat(Number(s.cik), s.accession).catch(() => null);
    const fredRoic = await fredOn(facts.periodEnd);
    const freshLines = new Set<string>();
    let rulesR: Reformulation | null = null;
    let rulesMarket: { riskFree: number; erp: number } | null = null;
    for (const scenario of SCENARIOS) {
      const srows = scenarioRows(rows, scenario);
      const probe = computeReformulation(facts, srows, REFERENCE_ASSUMPTIONS, [], printed);
      const defaultsIn = { facts, current: probe.current.statements, prior: probe.prior?.statements ?? null, regime: probe.current.lease.regime.regime, capitalise: !!probe.items.capitalise, reclassifiedTaxM: probe.items.reclassifiedTaxM };
      const wantsFred = dataDefaults({ ...defaultsIn, fred: null }).wantsFred;
      const defaults = dataDefaults({ ...defaultsIn, fred: wantsFred ? await fredOn(facts.periodEnd) : null });
      const first = computeReformulation(facts, srows, defaults.assumptions, [], printed);
      const open = openLines(first);
      // The AI line proposals the desk asks for (one call per current-year line no rule settles).
      for (const o of needsAi(open, stored)) {
        const pr = o.line.printed!;
        const SECTION: Record<string, string> = { ca: "current assets", cl: "current liabilities", nca: "non-current assets", ncl: "non-current liabilities" };
        try {
          const { value } = await proposeLineSide(s.cik, s.accession, s.primary_doc, { key: o.key, label: pr.label, section: SECTION[o.section], amountAsPrinted: pr.raw ?? String(o.valueM), unit: pr.scale, blockIndex: pr.blockIndex, page: pr.page, tag: o.tag, parent: o.line.face?.parentLabel ?? null }, !freshLines.has(o.key));
          freshLines.add(o.key);
          stored[o.key] = value;
          await log(s.name, "line", JSON.stringify(pr.label), "→", value.side, value.model);
        } catch (e) {
          if (!result.maplineErrors.some((x) => x.key === o.key)) result.maplineErrors.push({ key: o.key, error: errText(e) });
        }
      }
      const proposals = proposalsFor(open, stored, [], years);
      const r = computeReformulation(facts, srows, defaults.assumptions, withProposals([], proposals), printed);
      const pending = toConfirm(proposals, []);
      result.leaseRegime ??= r.current.lease.regime.regime;

      // Step 5: ratios, WACC and economic earnings on the defaults (no analyst change).
      const roicD = roicDefaults({ fyEnd: facts.periodEnd, sic: s.sic || null, current: r.current, priorStatements: r.prior?.statements ?? null, publicFloat, fred: fredRoic });
      const ratios = computeRoicRatios(r, facts, roicD.assumptions.balanceBasis);
      const wacc = computeWacc(roicD.assumptions, { current: r.current, publicFloat, betaFile: roicD.betaFile });
      const ee = economicEarnings(ratios.economic.current, wacc.wacc);
      const open5 = roicOpen(roicD.assumptions);

      // Step 7: the checks over this scenario (journal empty).
      const checks = runChecks({ sic: s.sic || null, facts, r, rows: srows, journal: [], pending, roic: { ratios, wacc, open: open5, highRoic: highRoicSentence(s.company, r.current, ratios.economic.current) } });
      const sum = summarize(checks);
      const roic = ratios.economic.current.alternative.roic;
      result.scenarios.push({
        scenario,
        itemsApplied: r.items.applied.length,
        itemsNotApplied: r.items.notApplied.map((n) => ({ label: n.label, reason: n.reason })),
        nopatM: ratios.economic.current.nopatM,
        noaM: r.current.bs.noaM,
        netDebtM: r.current.bs.netDebtM,
        equityM: r.current.bs.equityM,
        roic: ratioValue(roic),
        roicNm: roic.ok ? null : roic.nm,
        reportedRoic: ratioValue(ratios.reported.current.alternative.roic),
        wacc: ratioValue(wacc.wacc),
        economicEarningsM: ratioValue(ee.value),
        tieOutDifferenceM: r.current.bs.tieOut.differenceM,
        tieOutOk: r.current.bs.tieOut.ok,
        nopatCheckM: r.current.nopat.checkM,
        blocking: r.blocking,
        checks: { pass: sum.pass, warn: sum.warn, fail: sum.fail, total: sum.total, failed: checks.filter((c) => c.status !== "pass").map((c) => ({ id: c.id, title: c.title, status: c.status, explanation: c.explanation })) },
        roicOpen: open5,
        pendingLineProposals: pending.length,
        assumptions: { taxRate: r.current.nopat.taxRate ?? null, leaseRate: defaults.assumptions.leaseRate ?? null, operatingCashShare: defaults.assumptions.operatingCashPct ?? null },
      });
      if (scenario === "rulesAll") {
        rulesR = r;
        if (roicD.assumptions.riskFree !== null && roicD.assumptions.erp !== null) rulesMarket = { riskFree: roicD.assumptions.riskFree, erp: roicD.assumptions.erp };
      }
    }
    result.lineProposalsAi = Object.keys(stored).length;
    mark("4-5-7", t);

    // The run file: what the desk would save, with no decision (empty journal).
    const file = exportRun({ ticker: s.ticker, cik: s.cik, accession: s.accession, doc: s.primary_doc, company: ctx.company, fiscalYear: ctx.fiscalYear }, run);
    await writeFile(`${DIR}/runs/${s.name}.run.json`, JSON.stringify(file));

    // Step 6: the peers code proposes and their basic figures (no model call); it changes none of the filing's figures.
    stage = "6";
    t = Date.now();
    const revenueM = rulesR?.current.statements.revenue.valueM ?? null;
    if (s.sic && revenueM && revenueM > 0) {
      try {
        const proposal = await proposePeersFor({ cik: Number(s.cik), name: s.company, sic: s.sic, sicDescription: company.sicDescription ?? null, periodEnd: facts.periodEnd, revenueM }, { deadline: Date.now() + PEERS_BUDGET_MS });
        const market = rulesMarket ? { ...rulesMarket, source: "step 5 defaults of the run (evaluation, no analyst)" } : null;
        const roics: number[] = [];
        let figures = 0;
        for (const p of proposal.peers) {
          try {
            const f = await getPeerFigures({ cik: p.cik, accession: p.filing.accession, doc: p.filing.primaryDocument, sic: p.sic, name: p.name, ticker: p.ticker, market });
            figures++;
            const v = ratioValue(f.roic);
            if (v !== null) roics.push(v);
          } catch (e) {
            await log(s.name, "peer figures failed", p.name, errText(e));
          }
        }
        result.peers = { status: "ok", proposed: proposal.peers.length, figures, medianRoic: median(roics) };
      } catch (e) {
        result.peers = { status: "error", proposed: 0, figures: 0, medianRoic: null, error: errText(e) };
      }
    }
    mark("6", t);
    result.completed = true;
  } catch (e) {
    result.failedStage = stage;
    result.error = errText(e);
    await log(s.name, "FAILED at step", stage, result.error);
  }
  result.seconds = Math.round((Date.now() - t0) / 1000);
  result.meter = meter;
  await writeFile(`${DIR}/results/${s.name}.json`, JSON.stringify(result, null, 1));
  const tt = totals(meter);
  await log(s.name, result.completed ? "done" : "failed", `${result.seconds} s`, tt.calls, "model calls", tt.inputTokens, "+", tt.outputTokens, "tokens");
  return result;
}

async function readResult(name: string): Promise<FilingResult | null> {
  const p = `${DIR}/results/${name}.json`;
  return existsSync(p) ? (JSON.parse(await readFile(p, "utf8")) as FilingResult) : null;
}

// ---------- stability: a second fresh extraction ----------

export interface ClassStability {
  /** Items classified in both runs. */
  compared: number;
  /** Same operating / recurring / treatment, on the classification in force (after code rules). */
  same: number;
  /** Same on the model's own answer (before code rules). */
  sameAi: number;
  /** Same treatment only (what moves NOPAT). */
  sameTreatment: number;
  changes: { label: string; first: string; second: string; firstAi: string; secondAi: string }[];
}

const cv = (c: { operating: string; recurring: string; treatment: string }) => `${c.operating} / ${c.recurring} / ${c.treatment}`;

/**
 * Stability: on the stability filings (and the two development filings, reported apart), a second
 * fresh extraction compared with the run's items, and a second fresh classification of the run's own
 * items (same input) compared with the run's classifications.
 */
async function phaseStability(sample: SampleRow[]) {
  for (const s of sample.filter((r) => (r.stability === "yes" || r.set === "development") && (!only.size || only.has(r.name)))) {
    const out = `${DIR}/stability/${s.name}.json`;
    if (existsSync(out)) continue;
    const runPath = `${DIR}/runs/${s.name}.run.json`;
    if (!existsSync(runPath)) {
      await log(s.name, "stability skipped: no run file");
      continue;
    }
    const first = (JSON.parse(await readFile(runPath, "utf8")) as RunFile).run;
    meter = newMeter();
    const t0 = Date.now();
    const ctx = await filingContext(s.cik, s.accession, s.primary_doc);
    const ex = await extractAll(s, ctx, true);
    const strict = stability(first.items, ex.items, strictMatch);
    const loose = stability(first.items, ex.items, looseMatch);
    // Step 3 again, fresh, on the first run's items.
    const cl = await classifyAll(s, first.items);
    const cls: ClassStability = { compared: 0, same: 0, sameAi: 0, sameTreatment: 0, changes: [] };
    for (const i of first.items) {
      const a = first.classifications?.[i.id];
      const b = cl.classifications[i.id];
      if (!a || !b) continue;
      cls.compared++;
      if (cv(a) === cv(b)) cls.same++;
      else cls.changes.push({ label: i.label, first: cv(a), second: cv(b), firstAi: cv(a.ai), secondAi: cv(b.ai) });
      if (cv(a.ai) === cv(b.ai)) cls.sameAi++;
      if (a.treatment === b.treatment) cls.sameTreatment++;
    }
    await writeFile(out, JSON.stringify({ name: s.name, set: s.set, seconds: Math.round((Date.now() - t0) / 1000), meter, strict, loose, classification: cls, classifyErrors: cl.errors, chunks: ex.states.map((c) => ({ id: c.id, status: c.status, producedBy: c.producedBy, error: c.error })), chunkRetries: ex.retries, second: ex.items, secondClassifications: cl.classifications }, null, 1));
    await log(s.name, "stability", `extraction strict ${strict.both}/${strict.union}`, `loose ${loose.both}/${loose.union}`, `classification same ${cls.same}/${cls.compared}`);
  }
}

// ---------- the independent judge (stored apart; never changes a run) ----------

/** A judge: provider and model. Each judge's verdicts live in their own folder, data/eval-50/judge-<model>/. */
interface JudgeSpec {
  provider: "scaleway" | "gemini";
  model: string;
}
const parseJudge = (v: string): JudgeSpec => {
  const [provider, model] = v.split(":");
  if ((provider !== "scaleway" && provider !== "gemini") || !model) throw new Error(`EVAL_JUDGE must be scaleway:<model> or gemini:<model>, got ${v}`);
  return { provider, model };
};
/** The main judge: another model family than Qwen (which extracted and classified every item), on Scaleway (no daily quota). */
const PRIMARY_JUDGE: JudgeSpec = { provider: "scaleway", model: "gpt-oss-120b" };
/** The first judge, stopped by its daily quota after 20 items: kept as a cross-check. */
const CROSS_JUDGE: JudgeSpec = { provider: "gemini", model: "gemini-3.5-flash" };
const judgeDir = (j: JudgeSpec) => `${DIR}/judge-${j.model}`;
/** EUR per million tokens in / out (Scaleway prices, given by the group); Gemini is not priced. */
const JUDGE_PRICES: Record<string, { inPerM: number; outPerM: number }> = {
  "gpt-oss-120b": { inPerM: 0.15, outPerM: 0.6 },
  "mistral-small-3.2-24b-instruct-2506": { inPerM: 0.15, outPerM: 0.35 },
};

interface JudgeRecord {
  itemId: string;
  label: string;
  /** provider/model of the judge that answered. */
  model: string | null;
  verdict: JudgeVerdict | null;
  quoteVerified: boolean | null;
  usage: LlmUsage | null;
  seconds?: number;
  error: string | null;
  at: string;
}

class QuotaStop extends Error {}

async function judgeOne(judge: JudgeSpec, ctx: FilingContext, item: ExtractedItem, c: Classification | null): Promise<JudgeRecord> {
  const base = { itemId: item.id, label: item.label, at: new Date().toISOString() };
  // Independence: never the model that extracted or classified the item.
  if (judge.model === item.model || judge.model === c?.model) return { ...base, model: null, verdict: null, quoteVerified: null, usage: null, error: `no independent judge: ${judge.model} extracted or classified this item` };
  const context = item.blockIndex !== null ? buildExplainContext(ctx.doc, { label: item.label, amountAsPrinted: item.amountAsPrinted, quote: item.quote, blockIndex: item.blockIndex }) : null;
  const prompt = buildJudgePrompt({
    company: ctx.company,
    fiscalYear: ctx.fiscalYear,
    periodEnd: ctx.periodEnd,
    item: { label: item.label, category: item.category, amountAsPrinted: item.amountAsPrinted, unit: item.unit, quote: item.quote, page: item.page, sectionTitle: item.sectionTitle },
    classification: c ? { operating: c.operating, recurring: c.recurring, treatment: c.treatment } : null,
    context: context ? context.text : "(no excerpt: code could not find this quote in the 10-K)",
  });
  const adapter = judge.provider === "gemini" ? geminiAdapter({ apiKey: process.env.GEMINI_API_KEY, model: judge.model }) : scalewayAdapter({ apiKey: process.env.SCALEWAY_API_KEY, baseUrl: process.env.SCALEWAY_BASE_URL, model: judge.model });
  const name = `${judge.provider}/${judge.model}`;
  const t0 = Date.now();
  for (let attempt = 1; attempt <= BACKOFF.attempts; attempt++) {
    try {
      const r = await completeJson(adapter, { system: JUDGE_SYSTEM, prompt, schema: JudgeSchema, schemaName: "footnote_judge", signal: AbortSignal.timeout(callTimeoutMs()) });
      const found = context ? locateQuote(ctx.doc, context.ranges, r.data.blockId, r.data.supportingQuote) : null;
      return { ...base, model: name, verdict: r.data, quoteVerified: !!found, usage: r.usage, seconds: Math.round((Date.now() - t0) / 1000), error: null };
    } catch (e) {
      if (e instanceof LlmRateLimitError) {
        if (attempt === BACKOFF.attempts) throw new QuotaStop(`judge rate-limited on ${name}: ${errText(e)}`);
        await sleep(backoffDelay(attempt, e.retryAfterMs ?? null));
        continue;
      }
      return { ...base, model: name, verdict: null, quoteVerified: null, usage: null, seconds: Math.round((Date.now() - t0) / 1000), error: errText(e) };
    }
  }
  throw new QuotaStop("unreachable");
}

/** EVAL_JUDGE=scaleway:<model> | gemini:<model> (default: the main judge). Resumable; an item that errored is tried again. */
async function phaseJudge(sample: SampleRow[]) {
  const judge = process.env.EVAL_JUDGE ? parseJudge(process.env.EVAL_JUDGE) : PRIMARY_JUDGE;
  await mkdir(judgeDir(judge), { recursive: true });
  await log("judge:", `${judge.provider}/${judge.model}`);
  for (const s of sample.filter((r) => !only.size || only.has(r.name))) {
    const runPath = `${DIR}/runs/${s.name}.run.json`;
    if (!existsSync(runPath)) continue;
    const run = (JSON.parse(await readFile(runPath, "utf8")) as RunFile).run;
    const out = `${judgeDir(judge)}/${s.name}.json`;
    const prev: { records: Record<string, JudgeRecord> } = existsSync(out) ? JSON.parse(await readFile(out, "utf8")) : { records: {} };
    const todo = run.items.filter((i) => !prev.records[i.id]?.verdict && !prev.records[i.id]?.error?.startsWith("no independent judge"));
    if (!todo.length) continue;
    const ctx = await filingContext(s.cik, s.accession, s.primary_doc);
    const save = () => writeFile(out, JSON.stringify({ name: s.name, judge: `${judge.provider}/${judge.model}`, promptVersion: JUDGE_PROMPT_VERSION, ...prev }, null, 1));
    for (const item of todo) {
      try {
        prev.records[item.id] = await judgeOne(judge, ctx, item, run.classifications?.[item.id] ?? null);
      } catch (e) {
        await save();
        if (e instanceof QuotaStop) {
          await log("judge stopped (quota):", errText(e), "— run EVAL_PHASE=judge again later to resume");
          return;
        }
        throw e;
      }
      const v = prev.records[item.id];
      await log(s.name, "judge", JSON.stringify(item.label), v.verdict ? `${v.verdict.genuineUnusual}/${v.verdict.classificationCorrect}` : v.error, v.model ?? "", v.seconds !== undefined ? `${v.seconds} s` : "");
      await save();
    }
  }
}

// ---------- report: CSV files, summary, human audit ----------

const pct = (x: number | null) => (x === null ? "—" : `${(100 * x).toFixed(0)}%`);
const pp = (x: number | null) => (x === null ? "—" : `${(100 * x).toFixed(1)}%`);
const num = (x: number | null, d = 1) => (x === null ? "—" : x.toFixed(d));
const sc = (r: FilingResult, k: Scenario) => r.scenarios.find((x) => x.scenario === k) ?? null;

const METRIC_COLS = [
  "name", "set", "ticker", "fiscal_year", "sector", "lease_regime", "completed", "failed_stage", "error", "attempts", "seconds", "seconds_extract", "seconds_classify",
  "llm_calls", "llm_rate_limited", "llm_failed", "input_tokens", "output_tokens", "scaleway_input_tokens", "scaleway_output_tokens", "cost_eur", "models", "sec_requests",
  "chunks", "chunks_failed", "items", "quotes_located_pct", "quotes_verbatim_pct", "amount_match_pct", "flag_amount_not_in_quote", "flag_unit_conflict",
  "to_decide_pct", "rule_overrides", "recurrence_flags", "disagreements", "classify_errors", "line_proposals_ai", "mapline_errors",
  "checks_pass", "checks_warn", "checks_fail", "noa_minus_capital_m", "tie_out_ok",
  "roic_reported", "roic_ai_only", "roic_rules_all", "roic_rules_queue_out", "gap_ai_vs_rules_pts", "gap_rules_range_pts", "wacc",
  "nopat_ai_only_m", "nopat_rules_all_m", "noa_rules_all_m", "peers_status", "peers_proposed", "peers_figures",
  "stability_strict", "stability_loose", "stability_class_same", "stability_class_same_ai", "stability_treatment_same", "chunk_retries",
];

async function stabilityOf(name: string) {
  const p = `${DIR}/stability/${name}.json`;
  return existsSync(p) ? (JSON.parse(await readFile(p, "utf8")) as { strict: ReturnType<typeof stability>; loose: ReturnType<typeof stability>; classification: ClassStability; chunkRetries: ChunkRetry[]; meter: Meter; seconds: number }) : null;
}

function metricRow(s: SampleRow, r: FilingResult | null, st: Awaited<ReturnType<typeof stabilityOf>>): Cell[] {
  if (!r) return [s.name, s.set, s.ticker, s.fiscal_year, s.sector, s.lease_regime, "not run"];
  const tt = totals(r.meter);
  const sw = scalewayUse(r.meter);
  const it = r.items;
  const amounts = it.filter((i) => i.amountMatch !== null);
  const ruled = sc(r, "rulesAll");
  const ai = sc(r, "aiOnly");
  const out = sc(r, "rulesQueueOut");
  const rep = sc(r, "reported");
  const rate = (n: number, d: number) => share(n, d);
  const r4 = (x: number | null) => (x === null ? null : Math.round(x * 10000) / 10000);
  const gap = (a: number | null | undefined, b: number | null | undefined) => (a == null || b == null ? null : Math.round((a - b) * 10000) / 100);
  return [
    s.name, s.set, s.ticker, s.fiscal_year, s.sector, s.lease_regime, r.completed, r.failedStage, r.error, r.attempts, r.seconds, r.stepSeconds["2"] ?? null, r.stepSeconds["3"] ?? null,
    tt.calls, Object.values(r.meter.models).reduce((t, m) => t + m.rateLimited, 0), Object.values(r.meter.models).reduce((t, m) => t + m.failed, 0), tt.inputTokens, tt.outputTokens, sw.inputTokens, sw.outputTokens,
    costOf(sw, PRICES) === null ? "n/a" : costOf(sw, PRICES)!.toFixed(4), Object.keys(r.meter.models).join(" "), r.meter.sec,
    r.chunks.filter((c) => c.status !== "split").length, r.chunks.filter((c) => c.status === "error").length, it.length,
    r4(rate(it.filter((i) => i.located).length, it.length)), r4(rate(it.filter((i) => i.verbatim).length, it.length)), r4(rate(amounts.filter((i) => i.amountMatch).length, amounts.length)),
    it.filter((i) => i.flags.includes("amount_not_in_quote")).length, it.filter((i) => i.flags.includes("unit_conflict")).length,
    r4(rate(it.filter((i) => i.status === "to_decide").length, it.length)), it.filter((i) => i.ruleOverrode).length, it.filter((i) => i.recurrence).length, it.filter((i) => i.disagreement).length, r.classifyErrors.length, r.lineProposalsAi, r.maplineErrors.length,
    ruled?.checks.pass ?? null, ruled?.checks.warn ?? null, ruled?.checks.fail ?? null, ruled?.tieOutDifferenceM ?? null, ruled?.tieOutOk ?? null,
    r4(rep?.roic ?? null), r4(ai?.roic ?? null), r4(ruled?.roic ?? null), r4(out?.roic ?? null), gap(ai?.roic, ruled?.roic), gap(ruled?.roic, out?.roic), r4(ruled?.wacc ?? null),
    ai?.nopatM ?? null, ruled?.nopatM ?? null, ruled?.noaM ?? null, r.peers.status, r.peers.proposed, r.peers.figures,
    st ? r4(st.strict.share) : null, st ? r4(st.loose.share) : null,
    st ? r4(share(st.classification.same, st.classification.compared)) : null, st ? r4(share(st.classification.sameAi, st.classification.compared)) : null, st ? r4(share(st.classification.sameTreatment, st.classification.compared)) : null,
    (r.chunkRetries ?? []).map((x) => `${x.chunk}: ${x.outcome}`).join("; "),
  ];
}

interface JudgeFile {
  name: string;
  promptVersion: string;
  records: Record<string, JudgeRecord>;
}
async function judgeOf(name: string, judge: JudgeSpec = PRIMARY_JUDGE): Promise<JudgeFile | null> {
  const p = `${judgeDir(judge)}/${name}.json`;
  return existsSync(p) ? (JSON.parse(await readFile(p, "utf8")) as JudgeFile) : null;
}

function summaryTable(label: string, rs: FilingResult[], sts: (Awaited<ReturnType<typeof stabilityOf>>)[]): string[] {
  const done = rs.filter((r) => r.completed);
  const items = done.flatMap((r) => r.items);
  const amounts = items.filter((i) => i.amountMatch !== null);
  const calls = rs.map((r) => totals(r.meter).calls);
  const tok = rs.reduce((t, r) => ({ i: t.i + totals(r.meter).inputTokens, o: t.o + totals(r.meter).outputTokens }), { i: 0, o: 0 });
  const cost = rs.reduce<number | null>((t, r) => {
    const c = costOf(scalewayUse(r.meter), PRICES);
    return t === null || c === null ? null : t + c;
  }, 0);
  const roics = (k: Scenario) => done.map((r) => sc(r, k)?.roic).filter((x): x is number => x != null);
  const gaps = done.map((r) => (sc(r, "aiOnly")?.roic != null && sc(r, "rulesAll")?.roic != null ? Math.abs(sc(r, "aiOnly")!.roic! - sc(r, "rulesAll")!.roic!) : null)).filter((x): x is number => x !== null);
  const range = done.map((r) => (sc(r, "rulesAll")?.roic != null && sc(r, "rulesQueueOut")?.roic != null ? Math.abs(sc(r, "rulesAll")!.roic! - sc(r, "rulesQueueOut")!.roic!) : null)).filter((x): x is number => x !== null);
  const ruled = done.map((r) => sc(r, "rulesAll")!).filter(Boolean);
  const stab = sts.filter((x): x is NonNullable<typeof x> => !!x);
  const sum = (f: (x: NonNullable<typeof stab[number]>) => number) => stab.reduce((t, x) => t + f(x), 0);
  return [
    `### ${label} (${rs.length} filings)`,
    "",
    "| Metric | Total | Median per filing |",
    "|---|---|---|",
    `| Runs completed (steps 1–7) | ${done.length} / ${rs.length} | — |`,
    `| Time | ${num(rs.reduce((t, r) => t + r.seconds, 0) / 3600, 2)} h | ${num(median(rs.map((r) => r.seconds)), 0)} s |`,
    `| LLM calls (incl. retries and fallbacks) | ${calls.reduce((a, b) => a + b, 0)} | ${num(median(calls), 0)} |`,
    `| Tokens in + out | ${tok.i.toLocaleString("en-US")} + ${tok.o.toLocaleString("en-US")} | — |`,
    `| Cost, EUR (Scaleway tokens × EVAL_PRICE_* in EUR per M tokens; Gemini not priced) | ${cost === null ? "n/a" : `${cost.toFixed(2)} €`} | ${cost === null ? "n/a" : `${num(median(rs.map((r) => costOf(scalewayUse(r.meter), PRICES) ?? 0)), 3)} €`} |`,
    `| Items extracted | ${items.length} | ${num(median(done.map((r) => r.items.length)), 0)} |`,
    `| Quotes located by code | ${pct(share(items.filter((i) => i.located).length, items.length))} | ${pct(median(done.map((r) => share(r.items.filter((i) => i.located).length, r.items.length) ?? Number.NaN)))} |`,
    `| Quotes verbatim (strict) | ${pct(share(items.filter((i) => i.verbatim).length, items.length))} | ${pct(median(done.map((r) => share(r.items.filter((i) => i.verbatim).length, r.items.length) ?? Number.NaN)))} |`,
    `| Amounts matching their quote | ${pct(share(amounts.filter((i) => i.amountMatch).length, amounts.length))} | — |`,
    `| Items sent to "To decide" | ${pct(share(items.filter((i) => i.status === "to_decide").length, items.length))} | ${pct(median(done.map((r) => share(r.items.filter((i) => i.status === "to_decide").length, r.items.length) ?? Number.NaN)))} |`,
    `| Code-rule overrides | ${items.filter((i) => i.ruleOverrode).length} | — |`,
    `| Extraction / classification disagreements | ${items.filter((i) => i.disagreement).length} | — |`,
    `| Checks pass / warn / fail (AI + rules, To-decide applied) | ${ruled.reduce((t, x) => t + x.checks.pass, 0)} / ${ruled.reduce((t, x) => t + x.checks.warn, 0)} / ${ruled.reduce((t, x) => t + x.checks.fail, 0)} | — |`,
    `| NOA = total capital within 0.5 M$ | ${ruled.filter((x) => x.tieOutOk).length} / ${ruled.length} | — |`,
    `| ROIC reported | — | ${pp(median(roics("reported")))} |`,
    `| ROIC AI only | — | ${pp(median(roics("aiOnly")))} |`,
    `| ROIC AI + rules, To-decide applied | — | ${pp(median(roics("rulesAll")))} |`,
    `| ROIC AI + rules, To-decide left out | — | ${pp(median(roics("rulesQueueOut")))} |`,
    `| |ROIC AI only − AI + rules| | — | ${pp(median(gaps))} (max ${pp(gaps.length ? Math.max(...gaps) : null)}) |`,
    `| Range covered by To-decide items | — | ${pp(median(range))} (max ${pp(range.length ? Math.max(...range) : null)}) |`,
    `| Stability (items in both runs / union), strict | ${stab.length ? `${sum((x) => x.strict.both)} / ${sum((x) => x.strict.union)} (${stab.length} filings)` : "—"} | ${pct(median(stab.map((x) => x.strict.share ?? Number.NaN)))} |`,
    `| Stability, loose (same category and amount) | ${stab.length ? `${sum((x) => x.loose.both)} / ${sum((x) => x.loose.union)}` : "—"} | ${pct(median(stab.map((x) => x.loose.share ?? Number.NaN)))} |`,
    `| Classification stability: same operating / recurring / treatment (in force) | ${stab.length ? `${sum((x) => x.classification.same)} / ${sum((x) => x.classification.compared)}` : "—"} | ${pct(median(stab.map((x) => share(x.classification.same, x.classification.compared) ?? Number.NaN)))} |`,
    `| Classification stability, model's own answer | ${stab.length ? `${sum((x) => x.classification.sameAi)} / ${sum((x) => x.classification.compared)}` : "—"} | — |`,
    `| Classification stability, treatment only | ${stab.length ? `${sum((x) => x.classification.sameTreatment)} / ${sum((x) => x.classification.compared)}` : "—"} | — |`,
    "",
  ];
}

async function writeAudit(sample: SampleRow[]) {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "Footnote evaluation (eval-50)";
  const ws = wb.addWorksheet("Human audit");
  ws.columns = [
    { header: "Filing", key: "filing", width: 18 },
    { header: "Company", key: "company", width: 26 },
    { header: "10-K link", key: "url", width: 30 },
    { header: "Item", key: "label", width: 40 },
    { header: "Category", key: "category", width: 18 },
    { header: "Amount as printed", key: "printed", width: 16 },
    { header: "Amount (M$, code)", key: "amountM", width: 14 },
    { header: "Section", key: "section", width: 28 },
    { header: "Page", key: "page", width: 8 },
    { header: "Quote (from the 10-K)", key: "quote", width: 70 },
    { header: "Quote located by code", key: "located", width: 12 },
    { header: "AI classification (model's own)", key: "ai", width: 40 },
    { header: "Code rule", key: "rule", width: 22 },
    { header: "In force after rules", key: "inforce", width: 40 },
    { header: "Queue", key: "queue", width: 12 },
    { header: "Judge model", key: "judgeModel", width: 22 },
    { header: "Judge: genuine unusual item?", key: "jGenuine", width: 14 },
    { header: "Judge: classification right?", key: "jClass", width: 14 },
    { header: "Judge: expected treatment", key: "jTreat", width: 34 },
    { header: "Judge: rationale", key: "jWhy", width: 60 },
    { header: "Cross-check judge (Gemini 3.5 Flash, first 20 items only): genuine / classification right / treatment", key: "gemini", width: 40 },
    { header: "HUMAN: genuine unusual item? (yes/no/unsure)", key: "hGenuine", width: 18 },
    { header: "HUMAN: classification right? (yes/no/unsure)", key: "hClass", width: 18 },
    { header: "HUMAN: expected treatment", key: "hTreat", width: 30 },
    { header: "HUMAN: agrees with judge? (yes/no)", key: "hAgree", width: 16 },
    { header: "Checked by / date / note", key: "hNote", width: 40 },
  ];
  ws.getRow(1).font = { bold: true };
  ws.views = [{ state: "frozen", ySplit: 1 }];
  for (const s of sample.filter((r) => r.audit === "yes")) {
    const runPath = `${DIR}/runs/${s.name}.run.json`;
    if (!existsSync(runPath)) continue;
    const run = (JSON.parse(await readFile(runPath, "utf8")) as RunFile).run;
    const judge = await judgeOf(s.name);
    const gem = await judgeOf(s.name, CROSS_JUDGE);
    const res = await readResult(s.name);
    for (const i of run.items) {
      const c = run.classifications?.[i.id];
      const v = judge?.records[i.id];
      const g = gem?.records[i.id]?.verdict;
      const st = res?.items.find((x) => x.id === i.id);
      ws.addRow({
        filing: s.name,
        company: s.company,
        url: { text: "open 10-K", hyperlink: filingDocumentUrl(Number(s.cik), s.accession, s.primary_doc) },
        label: i.label,
        category: i.category,
        printed: `${i.amountAsPrinted} (${i.unit})`,
        amountM: i.amountM,
        section: i.sectionTitle ?? "",
        page: i.page ?? "",
        quote: i.quote,
        located: i.blockIndex !== null ? "yes" : "no",
        ai: c ? `${c.ai.operating} / ${c.ai.recurring} / ${c.ai.treatment}` : "not classified",
        rule: c?.rule ? `${c.rule.id}${c.rule.overrode ? " (overrode)" : ""}` : "",
        inforce: c ? `${c.operating} / ${c.recurring} / ${c.treatment}` : "",
        queue: st?.status === "to_decide" ? "To decide" : st?.status ?? "",
        judgeModel: v?.model ?? "",
        jGenuine: v?.verdict?.genuineUnusual ?? (v?.error ? "error" : "pending"),
        jClass: v?.verdict?.classificationCorrect ?? "",
        jTreat: v?.verdict?.expectedTreatment ?? "",
        jWhy: v?.verdict?.rationale ?? v?.error ?? "",
        gemini: g ? `${g.genuineUnusual} / ${g.classificationCorrect} / ${g.expectedTreatment}` : "",
      });
    }
  }
  ws.eachRow((row, n) => {
    if (n > 1) row.alignment = { wrapText: true, vertical: "top" };
  });
  const about = wb.addWorksheet("About");
  about.addRows([
    ["Footnote — human audit of the AI judge (evaluation on 50 filings)"],
    [`Filings drawn from the test set with a fixed seed (${AUDIT_SEED}); every extracted item of each filing is listed.`],
    [`Columns before HUMAN: produced by the extraction and classification model (Qwen 3.6, Scaleway), code rules and the judge (${PRIMARY_JUDGE.model}, another model family, Scaleway). Gemini 3.5 Flash judged the first 20 items only, shown as a cross-check. No judge ever changed the run.`],
    ["Fill the HUMAN columns from the 10-K (link in column C). This audit measures how far the judge can be trusted; it is not an analyst decision on the run."],
    ["Quotes are from public SEC filings."],
  ]);
  await writeFile(`${DIR}/human-audit.xlsx`, Buffer.from(await wb.xlsx.writeBuffer()));
}

async function phaseReport(sample: SampleRow[]) {
  const results = new Map<string, FilingResult | null>();
  const stabs = new Map<string, Awaited<ReturnType<typeof stabilityOf>>>();
  for (const s of sample) {
    results.set(s.name, await readResult(s.name));
    stabs.set(s.name, await stabilityOf(s.name));
  }
  await writeFile(`${DIR}/metrics.csv`, toCsv(METRIC_COLS, sample.map((s) => metricRow(s, results.get(s.name)!, stabs.get(s.name)!))));

  // judge.csv: one row per item.
  const jrows: Cell[][] = [];
  let judgeUse = { inputTokens: 0, outputTokens: 0 };
  let crossUse = { inputTokens: 0, outputTokens: 0 };
  for (const s of sample) {
    const j = await judgeOf(s.name);
    const gj = await judgeOf(s.name, CROSS_JUDGE);
    const r = results.get(s.name);
    if (!r) continue;
    for (const i of r.items) {
      const v = j?.records[i.id];
      const g = gj?.records[i.id];
      if (v?.usage) judgeUse = { inputTokens: judgeUse.inputTokens + v.usage.inputTokens, outputTokens: judgeUse.outputTokens + v.usage.outputTokens };
      if (g?.usage) crossUse = { inputTokens: crossUse.inputTokens + g.usage.inputTokens, outputTokens: crossUse.outputTokens + g.usage.outputTokens };
      jrows.push([s.name, s.set, i.id, i.label, i.category, i.located, i.classifyModel, i.aiTreatment, i.treatment, i.status, v?.model ?? null, v?.verdict?.genuineUnusual ?? null, v?.verdict?.classificationCorrect ?? null, v?.verdict?.expectedTreatment ?? null, v?.verdict ? v.verdict.expectedTreatment === i.treatment : null, v?.quoteVerified ?? null, v?.verdict?.rationale ?? v?.error ?? "pending", g?.model ?? null, g?.verdict?.genuineUnusual ?? null, g?.verdict?.classificationCorrect ?? null, g?.verdict?.expectedTreatment ?? null]);
    }
  }
  await writeFile(`${DIR}/judge.csv`, toCsv(["name", "set", "item_id", "label", "category", "quote_located", "classify_model", "ai_treatment", "treatment_in_force", "queue_status", "judge_model", "judge_genuine", "judge_classification_correct", "judge_expected_treatment", "judge_agrees_with_treatment_in_force", "judge_quote_verified", "judge_rationale_or_error", "cross_judge_model", "cross_judge_genuine", "cross_judge_classification_correct", "cross_judge_expected_treatment"], jrows));

  // The generated summary (docs/evaluation-50.md quotes it).
  const lines: string[] = [`Generated ${new Date().toISOString()} by \`EVAL_PHASE=report npm run eval:50\` from data/eval-50/results, stability and judge.`, ""];
  for (const set of ["test", "development"] as const) {
    const ss = sample.filter((s) => s.set === set);
    const rs = ss.map((s) => results.get(s.name)).filter((r): r is FilingResult => !!r);
    lines.push(...summaryTable(set === "test" ? "Test set" : "Development set", rs, ss.map((s) => stabs.get(s.name)!)));
  }
  for (const key of ["sector", "lease_regime"] as const) {
    lines.push(`### Test set by ${key === "sector" ? "sector" : "lease regime"}`, "", "| Group | Filings | Completed | Items | Located | To decide | Median ROIC AI only | Median ROIC AI + rules | Tie-out ok |", "|---|---|---|---|---|---|---|---|---|");
    const test = sample.filter((s) => s.set === "test");
    for (const g of [...new Set(test.map((s) => s[key]))]) {
      const rs = test.filter((s) => s[key] === g).map((s) => results.get(s.name)).filter((r): r is FilingResult => !!r);
      const done = rs.filter((r) => r.completed);
      const items = done.flatMap((r) => r.items);
      lines.push(`| ${g} | ${rs.length} | ${done.length} | ${items.length} | ${pct(share(items.filter((i) => i.located).length, items.length))} | ${pct(share(items.filter((i) => i.status === "to_decide").length, items.length))} | ${pp(median(done.map((r) => sc(r, "aiOnly")?.roic ?? Number.NaN)))} | ${pp(median(done.map((r) => sc(r, "rulesAll")?.roic ?? Number.NaN)))} | ${done.filter((r) => sc(r, "rulesAll")?.tieOutOk).length} / ${done.length} |`);
    }
    lines.push("");
  }
  // Development set: the hand-checked reference items (lib/reference), scored as in docs/prompt-log.md.
  lines.push("### Development set: reference items", "", "| Filing | Found | Missed | Extra (to review) | Source agreement |", "|---|---|---|---|---|");
  for (const s of sample.filter((x) => x.set === "development")) {
    const runPath = `${DIR}/runs/${s.name}.run.json`;
    if (!existsSync(runPath)) continue;
    const items = (JSON.parse(await readFile(runPath, "utf8")) as RunFile).run.items;
    const ref = s.ticker === "NVDA" ? REFERENCE_ITEMS : SYMC_REFERENCE_ITEMS;
    const cmp = compareWithReference(items, ref);
    const extra = items.filter((i) => !cmp.found.some((f) => f.item.id === i.id));
    lines.push(`| ${s.name} | ${cmp.found.length}/${ref.length} | ${cmp.missed.map((m) => m.short).join("; ") || "—"} | ${extra.length}${extra.length ? ` (${extra.map((i) => `${i.label} ${i.amountAsPrinted}`).join("; ").replace(/\|/g, "/")})` : ""} | ${cmp.found.filter((f) => f.sourceAgree).length}/${cmp.found.length} |`);
  }
  lines.push("");
  // Chunk retries (main run and stability runs).
  lines.push("### Chunk retries", "", "| Filing | Run | Chunk | Sections | Reason of the first failure | Outcome |", "|---|---|---|---|---|---|");
  for (const s of sample) {
    const r = results.get(s.name);
    for (const x of r?.chunkRetries ?? []) lines.push(`| ${s.name} | steps 1–7 | ${x.chunk} | ${x.sections} | ${x.reason.replace(/\|/g, "/")} | ${x.outcome}: ${x.detail.replace(/\|/g, "/")} |`);
    for (const x of stabs.get(s.name)?.chunkRetries ?? []) lines.push(`| ${s.name} | stability | ${x.chunk} | ${x.sections} | ${x.reason.replace(/\|/g, "/")} | ${x.outcome}: ${x.detail.replace(/\|/g, "/")} |`);
  }
  lines.push("");
  // Classification changes between the two runs (stability filings and development set).
  lines.push("### Classification changes between two runs (same items, same prompt)", "", "| Filing | Item | Run 1 (in force) | Run 2 (in force) | Run 1 AI | Run 2 AI |", "|---|---|---|---|---|---|");
  for (const s of sample) for (const c of stabs.get(s.name)?.classification.changes ?? []) lines.push(`| ${s.name} | ${c.label.replace(/\|/g, "/")} | ${c.first} | ${c.second} | ${c.firstAi} | ${c.secondAi} |`);
  lines.push("");
  // Development set against the classifications stored in the demo runs (earlier runs, docs/prompt-log.md).
  lines.push("### Development set: this run's classifications against the earlier demo runs", "", "| Filing | Item | Earlier run (data/demo-runs, AI's own answer) | This run (AI's own answer) | This run (in force) |", "|---|---|---|---|---|");
  for (const s of sample.filter((x) => x.set === "development")) {
    const runPath = `${DIR}/runs/${s.name}.run.json`;
    const demoPath = `data/demo-runs/${s.name}.json`;
    if (!existsSync(runPath) || !existsSync(demoPath)) continue;
    const now = (JSON.parse(await readFile(runPath, "utf8")) as RunFile).run;
    const before = (JSON.parse(await readFile(demoPath, "utf8")) as RunFile).run;
    for (const i of now.items) {
      const c = now.classifications?.[i.id];
      const match = before.items.find((b) => b.amountM !== null && i.amountM !== null && Math.abs(b.amountM - i.amountM) <= 0.15 && b.category === i.category);
      const old = match ? before.classifications?.[match.id] : undefined;
      lines.push(`| ${s.name} | ${i.label.replace(/\|/g, "/")} | ${old ? `${cv(old.ai)} (${old.promptVersion})` : "not in the earlier run"} | ${c ? `${cv(c.ai)} (${c.promptVersion})` : "—"} | ${c ? cv(c) : "—"} |`);
    }
  }
  lines.push("");
  // Judge agreement (main judge), then the cross-check against the first judge.
  const all = jrows.filter((r) => r[11] !== null);
  const cnt = (col: number, v: string, rows = all) => rows.filter((r) => r[col] === v).length;
  const jp = JUDGE_PRICES[PRIMARY_JUDGE.model];
  const jcost = jp ? costOf(judgeUse, jp) : null;
  lines.push(`### Judge: ${PRIMARY_JUDGE.provider}/${PRIMARY_JUDGE.model} (${JUDGE_PROMPT_VERSION})`, "", `Tokens in + out: ${judgeUse.inputTokens.toLocaleString("en-US")} + ${judgeUse.outputTokens.toLocaleString("en-US")}; cost ${jcost === null ? "n/a" : `${jcost.toFixed(2)} €`} (${jp ? `${jp.inPerM} € / ${jp.outPerM} € per M tokens` : "no price"}). Cross-check judge ${CROSS_JUDGE.provider}/${CROSS_JUDGE.model}: ${crossUse.inputTokens.toLocaleString("en-US")} + ${crossUse.outputTokens.toLocaleString("en-US")} tokens (not priced).`, "");
  for (const set of ["test", "development"]) {
    const rows = all.filter((r) => r[1] === set);
    lines.push(`### Judge (${set} set): ${rows.length} items judged of ${jrows.filter((r) => r[1] === set).length}`, "", "| Question | yes | no | unsure |", "|---|---|---|---|");
    lines.push(`| Genuine unusual item | ${cnt(11, "yes", rows)} | ${cnt(11, "no", rows)} | ${cnt(11, "unsure", rows)} |`);
    lines.push(`| Classification right | ${cnt(12, "yes", rows)} | ${cnt(12, "no", rows)} | ${cnt(12, "unsure", rows)} |`);
    lines.push(`| Judge's treatment = treatment in force | ${rows.filter((r) => r[14] === true).length} | ${rows.filter((r) => r[14] === false).length} | — |`, "");
  }
  // By the judge: genuine "no" items, and classification "no" items, listed for the doc.
  lines.push("### Items the judge does not consider genuine, or whose classification it rejects", "", "| Filing | Item | Treatment in force | Judge: genuine / classification right / expected treatment | Judge's rationale |", "|---|---|---|---|---|");
  for (const r of all.filter((x) => x[11] === "no" || x[12] === "no")) lines.push(`| ${r[0]} | ${String(r[3]).replace(/\|/g, "/")} | ${r[8] ?? "—"} | ${r[11]} / ${r[12]} / ${r[13]} | ${String(r[16]).replace(/\|/g, "/")} |`);
  lines.push("");
  const both = jrows.filter((r) => r[11] !== null && r[18] !== null);
  const agree = (a: number, b: number) => both.filter((r) => r[a] === r[b]).length;
  lines.push(`### Cross-check: ${PRIMARY_JUDGE.model} against ${CROSS_JUDGE.model} on the ${both.length} items both judged`, "", "| Question | Same answer | Different |", "|---|---|---|");
  lines.push(`| Genuine unusual item | ${agree(11, 18)} | ${both.length - agree(11, 18)} |`);
  lines.push(`| Classification right | ${agree(12, 19)} | ${both.length - agree(12, 19)} |`);
  lines.push(`| Expected treatment | ${agree(13, 20)} | ${both.length - agree(13, 20)} |`, "");
  lines.push("| Filing | Item | " + PRIMARY_JUDGE.model + " | " + CROSS_JUDGE.model + " |", "|---|---|---|---|");
  for (const r of both) lines.push(`| ${r[0]} | ${String(r[3]).replace(/\|/g, "/")} | ${r[11]} / ${r[12]} / ${r[13]} | ${r[18]} / ${r[19]} / ${r[20]} |`);
  lines.push("");
  // Failures.
  lines.push("### Failures and partial runs", "", "| Filing | Set | Stage | Cause |", "|---|---|---|---|");
  for (const s of sample) {
    const r = results.get(s.name);
    if (!r) lines.push(`| ${s.name} | ${s.set} | — | not run |`);
    else if (!r.completed) lines.push(`| ${s.name} | ${s.set} | ${r.failedStage} | ${(r.error ?? "").replace(/\|/g, "/")} |`);
    else {
      const notes = [
        ...r.chunks.filter((c) => c.status === "error").map((c) => `chunk ${c.id}: ${c.error}`),
        ...r.classifyErrors.map((e) => `classify “${e.label}”: ${e.error}`),
        ...(r.maplineErrors.length ? [`${r.maplineErrors.length} line proposal(s) failed`] : []),
        ...(sc(r, "rulesAll")?.tieOutOk === false ? [`NOA − capital = ${num(sc(r, "rulesAll")!.tieOutDifferenceM)} M$`] : []),
        ...(sc(r, "rulesAll")?.roic == null ? [`ROIC n/m: ${sc(r, "rulesAll")?.roicNm ?? "—"}`] : []),
        ...(r.peers.status === "error" ? [`peers: ${r.peers.error}`] : []),
      ];
      if (notes.length) lines.push(`| ${s.name} | ${s.set} | partial | ${notes.join("; ").replace(/\|/g, "/")} |`);
    }
  }
  lines.push("");
  await writeFile(`${DIR}/summary.generated.md`, lines.join("\n"));
  await writeAudit(sample);
  await log("report written: metrics.csv, judge.csv, summary.generated.md, human-audit.xlsx");
}

// ---------- entry ----------

it(`eval-50 · ${phase}`, async () => {
  for (const d of ["runs", "results", "stability"]) await mkdir(`${DIR}/${d}`, { recursive: true });
  await mkdir("scripts/out", { recursive: true });
  if (phase === "sample") return phaseSample();
  const sample = await readSample();
  if (phase === "stability") return phaseStability(sample);
  if (phase === "judge") return phaseJudge(sample);
  if (phase === "report") return phaseReport(sample);
  if (phase !== "run") throw new Error(`Unknown EVAL_PHASE ${phase}`);

  const chosen = sample.filter((s) => !only.size || only.has(s.name));
  await log("run:", chosen.length, "filings", only.size ? `(EVAL_ONLY)` : "");
  // First pass, then one retry of each failed filing (a filing restarts from scratch).
  for (const pass of [1, 2]) {
    for (const s of chosen) {
      const prev = await readResult(s.name);
      if (prev?.completed || (prev && prev.attempts >= pass)) continue;
      await log(s.name, `start (attempt ${(prev?.attempts ?? 0) + 1})`);
      await runFiling(s, (prev?.attempts ?? 0) + 1);
    }
  }
  if (!only.size) await phaseReport(sample);
}, 7 * 24 * 3_600_000);
