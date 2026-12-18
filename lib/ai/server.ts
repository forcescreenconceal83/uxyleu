import "server-only";
import type { FilingDocument } from "@/lib/filing/document";
import { list10KFilings, nameAt } from "@/lib/sec/company";
import { getNonoperatingFacts } from "@/lib/sec/facts";
import { PARSER_VERSION, getFilingDocument } from "@/lib/sec/filingDocument";
import { fyLabel } from "@/lib/run";
import { geminiAdapter } from "./adapters/gemini";
import { scalewayAdapter } from "./adapters/scaleway";
import { buildChain, chainKey, completeWithFallback, type Attempt } from "./chain";
import { CHUNK_SIZES, DEFAULT_CHUNK_TOKENS, hash, renderChunk, type BlockRange } from "./chunks";
import { cachedExplanation, explainCacheKey, verifyExplanation, type CheckedExplanation } from "./explain";
import { buildExplainContext } from "./explainContext";
import * as currentExplain from "./prompts/explain";
import type { ExplainClassification, ExplainPrompts, Explanation } from "./prompts/explain";
import { REQUIRED_ENV, type LlmAdapter, type LlmUsage } from "./llm";
import { ExtractOutputSchema, PROMPT_VERSION, SYSTEM, buildPrompt, buildRegeneratePrompt, type Category } from "./prompts/current";
import { getCached, setCached } from "@/lib/serverCache";
import { sectionAt } from "@/lib/filing/document";
import { detectLeaseRegime } from "@/lib/filing/leaseRegime";
import { contextBefore } from "@/lib/format";
import { verifyClassification, type Classification } from "@/lib/classify/verify";
import * as currentClassify from "./prompts/classify";
import type { ClassifyPrompts, ModelClassification } from "./prompts/classify";
import { VERIFY_VERSION, locateQuote, mergeItems, preferNoteSource, quoteInBlock, verifyItem, type ExtractedItem } from "./verify";
import { buildMapLineContext } from "./maplineContext";
import { MAPLINE_PROMPT_VERSION, MAPLINE_SYSTEM, MapLineSchema, buildMapLinePrompt, type ModelMapLine } from "./prompts/mapline.v2";

const FACTORIES = { scaleway: scalewayAdapter, gemini: geminiAdapter };

// Keys and the endpoint are read here only, on the server (CLAUDE.md rule 1).
export function chainFromServerEnv(): LlmAdapter[] {
  return buildChain(process.env, FACTORIES);
}

export function providerStatus() {
  const chain = chainFromServerEnv();
  const configured = chain.filter((a) => a.configured);
  const missing = [...new Set(chain.filter((a) => !a.configured).map((a) => REQUIRED_ENV[a.provider]))];
  return {
    chain: chain.map((a) => ({ provider: a.provider, model: a.model, configured: a.configured })),
    configured: configured.length > 0,
    message: configured.length ? null : `Provider not configured: set ${missing.join(" or ")} in the server environment.`,
  };
}

/** Chunk size: an allowed experiment value, else EXTRACT_CHUNK_TOKENS, else 60k. */
export function chunkTokensFrom(param: string | number | null | undefined): number {
  const n = Number(param);
  if ((CHUNK_SIZES as readonly number[]).includes(n)) return n;
  const env = Number(process.env.EXTRACT_CHUNK_TOKENS);
  return Number.isFinite(env) && env >= 2000 ? env : DEFAULT_CHUNK_TOKENS;
}

/** The AI routes declare maxDuration = 300 s; all model calls of a request must end before this. */
export const REQUEST_BUDGET_MS = 270000;
/**
 * One model call; a slow chunk is split by the desk rather than waited on.
 * Qwen 3.6 reasons before answering: a 60k NVIDIA chunk took 105 s (2026-10-21).
 */
export const callTimeoutMs = () => Math.min(240000, Number(process.env.LLM_CALL_TIMEOUT_MS) || 180000);

export interface FilingContext {
  doc: FilingDocument;
  company: string;
  fiscalYear: string;
  periodEnd: string;
}

/** Parsed filing + company and period, all from EDGAR (never from the client). */
export async function filingContext(cik: string, accession: string, primaryDocument: string): Promise<FilingContext> {
  const [doc, company] = await Promise.all([getFilingDocument(cik, accession, primaryDocument), list10KFilings(Number(cik))]);
  const filing = company.filings.find((f) => f.accessionNumber === accession);
  if (!filing) throw new Error(`Accession ${accession} is not a 10-K of CIK ${cik}`);
  // The name the company used when it filed (EDGAR keeps former names), never a later one.
  return { doc, company: nameAt(company, filing.filingDate || filing.reportDate), fiscalYear: fyLabel(filing), periodEnd: filing.reportDate || "unknown" };
}

export interface ChunkResult {
  items: ExtractedItem[];
  usage: LlmUsage;
  attempts: number;
  /** The provider and model that produced this chunk's items. */
  provider: string;
  model: string;
  tried: Attempt[];
  computedAt: string;
}

/**
 * Extract one chunk through the fallback chain. Cached per accession + chain +
 * prompt version + chunk size + block ranges, so a processed chunk is never
 * sent twice. Errors keep their type and are never cached.
 */
export async function extractChunk(
  chunkTokens: number,
  cik: string,
  accession: string,
  primaryDocument: string,
  ranges: BlockRange[],
  /** "Read again": skip the cached answer and overwrite it with a new call. */
  fresh = false,
): Promise<ChunkResult & { cached: boolean }> {
  const startedAt = Date.now();
  const chain = chainFromServerEnv();
  const key = ["extract", PARSER_VERSION, VERIFY_VERSION, chainKey(chain), PROMPT_VERSION, chunkTokens, cik, accession, primaryDocument, rangesKey(ranges)].join("|");
  const hit = fresh ? null : await getCached<ChunkResult>("ai", key);
  if (hit) return { ...hit, cached: true };

  const ctx = await filingContext(cik, accession, primaryDocument);
  const result = await completeWithFallback(
    chain,
    {
      system: SYSTEM,
      prompt: buildPrompt({ company: ctx.company, fiscalYear: ctx.fiscalYear, periodEnd: ctx.periodEnd, excerpt: renderChunk(ctx.doc, ranges) }),
      schema: ExtractOutputSchema,
      schemaName: "footnote_extract",
    },
    { callTimeoutMs: callTimeoutMs(), deadline: startedAt + REQUEST_BUDGET_MS },
  );
  const meta = { provider: result.provider, model: result.model, promptVersion: PROMPT_VERSION, chunkTokens, accession };
  // Code checks the quote, then prefers a Note that discloses the same figure (extract v2).
  const items = mergeItems([], result.data.items.map((raw) => preferNoteSource(ctx.doc, verifyItem(ctx.doc, ranges, raw, meta))));
  const value: ChunkResult = {
    items,
    usage: result.usage,
    attempts: result.attempts,
    provider: result.provider,
    model: result.model,
    tried: result.tried,
    computedAt: new Date().toISOString(),
  };
  await setCached("ai", key, value);
  return { ...value, cached: false };
}

/** Re-examine one item in its chunk (explicit analyst request: not cached). */
export async function regenerateItem(
  cik: string,
  accession: string,
  primaryDocument: string,
  ranges: BlockRange[],
  chunkTokens: number,
  item: { label: string; blockId: string },
) {
  const startedAt = Date.now();
  const ctx = await filingContext(cik, accession, primaryDocument);
  const result = await completeWithFallback(
    chainFromServerEnv(),
    {
      system: SYSTEM,
      prompt: buildRegeneratePrompt({ company: ctx.company, fiscalYear: ctx.fiscalYear, periodEnd: ctx.periodEnd, excerpt: renderChunk(ctx.doc, ranges), item }),
      schema: ExtractOutputSchema,
      schemaName: "footnote_extract",
    },
    { callTimeoutMs: callTimeoutMs(), deadline: startedAt + REQUEST_BUDGET_MS },
  );
  const meta = { provider: result.provider, model: result.model, promptVersion: PROMPT_VERSION, chunkTokens, accession };
  const [first] = result.data.items.map((raw) => preferNoteSource(ctx.doc, verifyItem(ctx.doc, ranges, raw, meta)));
  return { item: first ?? null, usage: result.usage, provider: result.provider, model: result.model, tried: result.tried };
}

export const rangesKey = (ranges: BlockRange[]) => ranges.map((r) => `${r.start}-${r.end}`).join(",");

export interface ExplainRequestItem {
  id: string;
  label: string;
  category: string;
  amountAsPrinted: string;
  unit: string;
  quote: string;
  blockIndex: number;
  page: string | null;
}

export class ExplainInputError extends Error {}

/**
 * Explain one item with filing text chosen by code (its Note or MD&A
 * subsection, plus the related statement line or Note). Generated once per
 * accession + item + prompt version + classification in force (explain.v3 is
 * told it); regenerate overwrites the cached copy. `prompts`: the version in
 * force, or an older one (scripts/classify-eval.script.ts).
 */
export async function explainItem(cik: string, accession: string, primaryDocument: string, item: ExplainRequestItem, regenerate: boolean, classification: ExplainClassification | null = null, prompts: ExplainPrompts = currentExplain) {
  const startedAt = Date.now();
  const chain = chainFromServerEnv();
  const ctx = await filingContext(cik, accession, primaryDocument);
  // The quote must sit in the cited block of the server-parsed filing.
  if (!quoteInBlock(ctx.doc.blocks[item.blockIndex], item.quote)) throw new ExplainInputError("The item's quote is not in the cited block of this filing.");
  const context = buildExplainContext(ctx.doc, item);
  const key = explainCacheKey({
    parserVersion: PARSER_VERSION,
    chain: chainKey(chain),
    promptVersion: prompts.EXPLAIN_PROMPT_VERSION,
    accession,
    itemId: item.id,
    blockIndex: item.blockIndex,
    // The company name is part of the prompt: an explanation made under another name is not reused.
    // So is the classification in force (explain.v3): a changed classification gets a new explanation.
    contentHash: hash(`${ctx.company}\n${item.label}\n${item.quote}${classification ? `\n${JSON.stringify(classification)}` : ""}`),
  });
  // The model's raw answer is cached; code checks run on every read, so improved checks apply to old answers too.
  const cache = { get: (k: string) => getCached<RawExplanation>("ai-explain-raw", k), set: (k: string, v: RawExplanation) => setCached("ai-explain-raw", k, v) };

  const { value: raw, cached } = await cachedExplanation(cache, key, regenerate, async () => {
    const result = await completeWithFallback(
      chain,
      {
        system: prompts.EXPLAIN_SYSTEM,
        prompt: prompts.buildExplainPrompt({ company: ctx.company, fiscalYear: ctx.fiscalYear, periodEnd: ctx.periodEnd, item, context: context.text, classification }),
        schema: prompts.ExplanationSchema,
        schemaName: "footnote_explain",
      },
      { callTimeoutMs: callTimeoutMs(), deadline: startedAt + REQUEST_BUDGET_MS },
    );
    const value: RawExplanation = { data: result.data, provider: result.provider, model: result.model, usage: result.usage, computedAt: new Date().toISOString() };
    return value;
  });
  const checked = verifyExplanation(ctx.doc, context.ranges, raw.data, [context.text, item.label, item.quote, ctx.company]);
  const value: CheckedExplanation = {
    ...raw.data,
    ...checked,
    itemId: item.id,
    accession,
    promptVersion: prompts.EXPLAIN_PROMPT_VERSION,
    provider: raw.provider,
    model: raw.model,
    usage: raw.usage,
    contextTokens: context.estTokens,
    computedAt: raw.computedAt,
  };
  return { value, cached };
}

interface RawExplanation {
  data: Explanation;
  provider: string;
  model: string;
  usage: LlmUsage;
  computedAt: string;
}


export interface ClassifyRequestItem extends Omit<ExplainRequestItem, "category"> {
  category: Category;
  /** M$ as the analyst left it in step 2 (edited or not). */
  amountM: number | null;
  negative: boolean;
  proposedAdjustment: string | null;
}

interface RawClassification {
  data: ModelClassification;
  provider: string;
  model: string;
  usage: LlmUsage;
  computedAt: string;
}

/**
 * Classify one accepted item from the same filing text as Explain (its Note
 * or MD&A subsection, plus the related statement line or Note; at most 20k
 * tokens). The model's raw answer is cached per item and prompt version;
 * code checks and rules (lease regime, tax items, recurrence) run on every read.
 * `prompts`: the version in force, or an older one (scripts/classify-eval.script.ts).
 */
export async function classifyItem(cik: string, accession: string, primaryDocument: string, item: ClassifyRequestItem, regenerate: boolean, prompts: ClassifyPrompts = currentClassify) {
  const startedAt = Date.now();
  const chain = chainFromServerEnv();
  const ctx = await filingContext(cik, accession, primaryDocument);
  if (!quoteInBlock(ctx.doc.blocks[item.blockIndex], item.quote)) throw new ExplainInputError("The item's quote is not in the cited block of this filing.");
  const context = buildExplainContext(ctx.doc, item);
  const key = [
    "classify",
    PARSER_VERSION,
    chainKey(chain),
    prompts.CLASSIFY_PROMPT_VERSION,
    accession,
    item.id,
    item.blockIndex,
    hash([ctx.company, item.label, item.category, item.amountAsPrinted, item.proposedAdjustment ?? "", item.quote].join("\n")),
  ].join("|");
  const cache = { get: (k: string) => getCached<RawClassification>("ai-classify-raw", k), set: (k: string, v: RawClassification) => setCached("ai-classify-raw", k, v) };

  const { value: raw, cached } = await cachedExplanation(cache, key, regenerate, async () => {
    const result = await completeWithFallback(
      chain,
      {
        system: prompts.CLASSIFY_SYSTEM,
        prompt: prompts.buildClassifyPrompt({ company: ctx.company, fiscalYear: ctx.fiscalYear, periodEnd: ctx.periodEnd, item, context: context.text }),
        schema: prompts.ClassificationSchema,
        schemaName: "footnote_classify",
      },
      { callTimeoutMs: callTimeoutMs(), deadline: startedAt + REQUEST_BUDGET_MS },
    );
    return { data: result.data, provider: result.provider, model: result.model, usage: result.usage, computedAt: new Date().toISOString() };
  });

  const section = sectionAt(ctx.doc.sections, item.blockIndex);
  // The below-operating-income rule matches the amount against the 10-K's non-operating elements (none: no XBRL evidence).
  const nonoperating = await getNonoperatingFacts(cik, accession).catch(() => []);
  const value: Classification = verifyClassification(
    ctx.doc,
    context.ranges,
    raw.data,
    { ...item, sectionId: section?.id ?? null, sectionTitle: section?.title ?? null },
    detectLeaseRegime(ctx.doc, ctx.periodEnd),
    {
      provider: raw.provider,
      model: raw.model,
      promptVersion: prompts.CLASSIFY_PROMPT_VERSION,
      nonoperating,
      usage: raw.usage,
      contextTokens: context.estTokens,
      computedAt: raw.computedAt,
      signContext: contextBefore(ctx.doc.blocks, item.blockIndex),
    },
  );
  return { value, cached };
}

/** A line of step 4 to classify (operating or financing): a printed row with no standard tag. */
export interface MapLineRequest {
  /** The choice key it settles ("side:current:cl:printed19"). */
  key: string;
  label: string;
  section: string;
  amountAsPrinted: string;
  unit: string;
  blockIndex: number;
  page: string | null;
  tag: string | null;
  /** The total it adds into (calculation parent), when the filing's structure gives one. */
  parent?: string | null;
}

export interface AiLineProposal {
  key: string;
  side: "operating" | "financial";
  confidence: number;
  rationale: string;
  quote: string;
  /** Where code found the quote; null when it is not in the text sent ("unverified"). */
  blockIndex: number | null;
  page: string | null;
  quoteVerified: boolean;
  provider: string;
  model: string;
  promptVersion: string;
  computedAt: string;
}

/** Propose the side of one unmatched balance-sheet line (cached per filing, line and prompt version). */
export async function proposeLineSide(cik: string, accession: string, primaryDocument: string, line: MapLineRequest, regenerate: boolean): Promise<{ value: AiLineProposal; cached: boolean }> {
  const startedAt = Date.now();
  const chain = chainFromServerEnv();
  const ctx = await filingContext(cik, accession, primaryDocument);
  const block = ctx.doc.blocks[line.blockIndex];
  if (!block || block.kind !== "table" || !block.rows.some((r) => (r[0] ?? "").replace(/\s+/g, " ").trim() === line.label)) throw new ExplainInputError("The line is not a row of the cited table in this filing.");
  const context = buildMapLineContext(ctx.doc, line);
  const key = ["mapline", PARSER_VERSION, chainKey(chain), MAPLINE_PROMPT_VERSION, accession, line.key, hash([ctx.company, line.label, line.amountAsPrinted, line.tag ?? ""].join("\n"))].join("|");
  const cache = { get: (k: string) => getCached<RawMapLine>("ai-mapline-raw", k), set: (k: string, v: RawMapLine) => setCached("ai-mapline-raw", k, v) };
  const { value: raw, cached } = await cachedExplanation(cache, key, regenerate, async () => {
    const result = await completeWithFallback(
      chain,
      { system: MAPLINE_SYSTEM, prompt: buildMapLinePrompt({ company: ctx.company, fiscalYear: ctx.fiscalYear, periodEnd: ctx.periodEnd, line, context: context.text }), schema: MapLineSchema, schemaName: "footnote_mapline" },
      { callTimeoutMs: callTimeoutMs(), deadline: startedAt + REQUEST_BUDGET_MS },
    );
    return { data: result.data, provider: result.provider, model: result.model, computedAt: new Date().toISOString() };
  });
  const found = locateQuote(ctx.doc, context.ranges, raw.data.blockId, raw.data.quote);
  const value: AiLineProposal = {
    key: line.key,
    side: raw.data.side === "financing" ? "financial" : "operating",
    confidence: Math.min(1, Math.max(0, raw.data.confidence)),
    rationale: raw.data.rationale,
    quote: raw.data.quote,
    blockIndex: found?.blockIndex ?? null,
    page: found ? ctx.doc.blocks[found.blockIndex].page : null,
    quoteVerified: !!found,
    provider: raw.provider,
    model: raw.model,
    promptVersion: MAPLINE_PROMPT_VERSION,
    computedAt: raw.computedAt,
  };
  return { value, cached };
}

interface RawMapLine {
  data: ModelMapLine;
  provider: string;
  model: string;
  computedAt: string;
}
