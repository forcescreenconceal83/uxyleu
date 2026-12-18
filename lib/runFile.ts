// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
// A desk run as stored in this browser, and its portable JSON form
// ("Export run" / "Import run"): items, chunk statuses, explanations and the
// full, append-only journal of one filing. Lets a run made on one computer
// be replayed on another without calling a model. Pure, unit-tested.

import { z } from "zod";
import type { CheckedExplanation } from "./ai/explain";
import type { Classification } from "./classify/verify";
import type { BlockRange } from "./ai/chunks";
import type { LlmUsage } from "./ai/llm";
import type { ExtractedItem } from "./ai/verify";
import type { JournalEntry } from "./journal";
import type { StoredLineProposal } from "./reformulate/lineProposals";

export type ChunkStatus = "pending" | "running" | "waiting" | "done" | "cached" | "split" | "error";

export interface ChunkState {
  id: string;
  ranges: BlockRange[];
  sectionIds: string[];
  estTokens: number;
  label: string;
  status: ChunkStatus;
  waitUntil?: number;
  attempt?: number;
  items?: number;
  usage?: LlmUsage;
  producedBy?: string;
  error?: string;
}

export interface StoredRun {
  chunkTokens: number;
  /** Prompt version of the saved run; another version starts a new run (the journal is kept). */
  promptVersion?: string;
  chunks: ChunkState[];
  /** The AI proposals as verified by code; decisions live in the journal only. */
  items: ExtractedItem[];
  journal: JournalEntry[];
  usage: LlmUsage;
  /** Explanations by item id (generated on request, kept with the run). */
  explanations?: Record<string, CheckedExplanation>;
  /** Items of the latest run with no match in the run before it. */
  newSinceLastRun?: string[];
  /** Items of the run before that the latest run no longer proposes. */
  dropped?: ExtractedItem[];
  /** The filing this run belongs to (shown on the Evaluate page). */
  filing?: RunFile["filing"];
  /** Step 3: the AI classification of each accepted item, by item id (decisions live in the journal). */
  classifications?: Record<string, Classification>;
  /** Step 4: the AI's proposed side of each unmatched balance-sheet line, by choice key (confirmations live in the journal). */
  lineProposals?: Record<string, StoredLineProposal>;
}

export const RUN_FILE_SCHEMA = "footnote.run.v1";

export interface RunFile {
  schema: typeof RUN_FILE_SCHEMA;
  exportedAt: string;
  filing: { ticker: string; cik: string; accession: string; doc: string; company: string; fiscalYear: string };
  run: StoredRun;
}

// Checked strictly where the desk relies on a field; the rest passes through unchanged.
const Usage = z.object({ inputTokens: z.number(), outputTokens: z.number(), totalTokens: z.number() });
const Item = z
  .object({
    id: z.string().min(1),
    label: z.string(),
    category: z.string(),
    amountAsPrinted: z.string(),
    unit: z.string(),
    amountM: z.number().nullable(),
    quote: z.string(),
    blockIndex: z.number().int().nullable(),
    sectionId: z.string().nullable(),
    page: z.string().nullable(),
    status: z.enum(["ai", "validated", "rejected", "unverified"]),
    flags: z.array(z.string()),
    provider: z.string(),
    model: z.string(),
    promptVersion: z.string(),
  })
  .passthrough();
const Entry = z
  .object({
    id: z.string().min(1),
    at: z.string().refine((s) => !Number.isNaN(Date.parse(s)), "not a date"),
    itemId: z.string().min(1),
    decision: z.enum(["accept", "modify", "reject", "regenerate", "explain", "explain_regenerate", "reopen", "undo", "reset", "carry_over", "set_threshold", "set_assumption", "map_line", "map_line_bulk", "revert", "reset_step", "confirm_step", "confirm_check", "send_back", "sign_off"]),
    reason: z.string().nullable(),
  })
  .passthrough();
const Run = z
  .object({
    chunkTokens: z.number().int(),
    promptVersion: z.string().optional(),
    chunks: z.array(z.object({ id: z.string(), ranges: z.array(z.object({ start: z.number().int(), end: z.number().int() })), status: z.string() }).passthrough()),
    items: z.array(Item),
    journal: z.array(Entry),
    usage: Usage,
    explanations: z.record(z.string(), z.object({ itemId: z.string(), status: z.string() }).passthrough()).optional(),
    classifications: z
      .record(
        z.string(),
        z
          .object({
            itemId: z.string(),
            operating: z.enum(["operating", "non-operating"]),
            recurring: z.enum(["recurring", "non-recurring"]),
            treatment: z.string(),
            confidence: z.number(),
            quoteVerified: z.boolean(),
            flags: z.array(z.string()),
          })
          .passthrough(),
      )
      .optional(),
    lineProposals: z.record(z.string(), z.object({ key: z.string(), side: z.enum(["operating", "financial"]), confidence: z.number(), quoteVerified: z.boolean() }).passthrough()).optional(),
    newSinceLastRun: z.array(z.string()).optional(),
    dropped: z.array(Item).optional(),
    filing: z.object({ ticker: z.string(), accession: z.string(), company: z.string(), fiscalYear: z.string() }).passthrough().optional(),
  })
  .passthrough();
const File = z.object({
  schema: z.literal(RUN_FILE_SCHEMA),
  exportedAt: z.string(),
  filing: z.object({
    ticker: z.string().regex(/^[A-Za-z.\-]{1,10}$/),
    cik: z.string().regex(/^\d{1,10}$/),
    accession: z.string().regex(/^\d{10}-\d{2}-\d{6}$/),
    doc: z.string().regex(/^[\w.-]{1,120}\.html?$/i),
    company: z.string(),
    fiscalYear: z.string(),
  }),
  run: Run,
});

export function exportRun(filing: RunFile["filing"], run: StoredRun, now = new Date()): RunFile {
  return { schema: RUN_FILE_SCHEMA, exportedAt: now.toISOString(), filing, run };
}

export class RunFileError extends Error {}

/** Parse an uploaded run file; the error says what is wrong in plain words. */
export function parseRunFile(text: string): RunFile {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new RunFileError("This file is not JSON. Choose a file saved with “Export run”.");
  }
  const schema = (json as { schema?: unknown } | null)?.schema;
  if (schema !== RUN_FILE_SCHEMA) {
    throw new RunFileError(`This is not a Footnote run file (expected schema “${RUN_FILE_SCHEMA}”${typeof schema === "string" ? `, got “${schema}”` : ""}).`);
  }
  const parsed = File.safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new RunFileError(`The run file is incomplete: ${issue.path.join(".") || "file"} ${issue.message.toLowerCase()}.`);
  }
  const ids = new Set<string>();
  for (const e of parsed.data.run.journal) {
    if (ids.has(e.id)) throw new RunFileError(`The run file repeats journal entry ${e.id}.`);
    ids.add(e.id);
  }
  // Checked, then returned exactly as written (key order included), so an import is byte-faithful.
  return json as RunFile;
}

/** Browser storage key of a filing's run. */
export const runStorageKey = (accession: string) => `footnote:extract:v1:${accession}`;
export const RUN_STORAGE_PREFIX = "footnote:extract:v1:";
