// Fallback chain: an ordered list of provider:model entries. Each call tries
// them in turn and falls through on rate limits, overload, timeouts, requests
// too large, bad output or provider errors. Pure (adapters are injected).

import type { z } from "zod";
import {
  DEFAULT_MODELS,
  REQUIRED_ENV,
  LlmInvalidOutputError,
  LlmNotConfiguredError,
  LlmProviderError,
  LlmRateLimitError,
  LlmRequestTooLargeError,
  LlmTimeoutError,
  MODEL_ENV,
  PROVIDERS,
  adapterOptions,
  completeJson,
  type AdapterFactory,
  type JsonResult,
  type LlmAdapter,
  type ProviderId,
} from "./llm";

export interface ChainEntry {
  provider: ProviderId;
  model: string;
}

export function parseChain(value: string): ChainEntry[] {
  return value
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const [p, ...rest] = part.split(":");
      return { provider: p.trim().toLowerCase(), model: rest.join(":").trim() };
    })
    .filter((e): e is ChainEntry => (PROVIDERS as string[]).includes(e.provider) && e.model.length > 0);
}

/**
 * Gemini Flash backups, chosen by one live call each on 2026-10-21: 3.5-flash
 * and 3.6-flash answered; 3.7, 3.8 and flash-latest were overloaded or hung.
 */
export const DEFAULT_GEMINI_FLASH = ["gemini-3.5-flash", "gemini-3.6-flash"];

/**
 * LLM_FALLBACK_CHAIN if set. Otherwise Scaleway (SCALEWAY_MODEL or Qwen 3.6)
 * first, then the Gemini Flash models only when GEMINI_API_KEY is set, so a
 * deployment without it never lists (or waits on) Gemini.
 */
export function chainFromEnv(env: Record<string, string | undefined>): ChainEntry[] {
  const explicit = parseChain(env.LLM_FALLBACK_CHAIN?.trim() ?? "");
  if (explicit.length) return explicit;
  const chain: ChainEntry[] = [{ provider: "scaleway", model: env.SCALEWAY_MODEL?.trim() || DEFAULT_MODELS.scaleway }];
  if (env.GEMINI_API_KEY?.trim()) {
    const gemini = [...new Set([env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_FLASH[0], ...DEFAULT_GEMINI_FLASH])];
    chain.push(...gemini.map((model) => ({ provider: "gemini" as const, model })));
  }
  return chain;
}

export function buildChain(env: Record<string, string | undefined>, factories: Record<ProviderId, AdapterFactory>): LlmAdapter[] {
  return chainFromEnv(env).map(({ provider, model }) => factories[provider](adapterOptions(env, provider, model)));
}

export const chainKey = (chain: { provider: string; model: string }[]) => chain.map((a) => `${a.provider}:${a.model}`).join(">");

export { MODEL_ENV };

export type AttemptOutcome = "ok" | "not_configured" | "rate_limited" | "timeout" | "too_large" | "invalid_output" | "error" | "skipped_deadline";

export interface Attempt {
  provider: ProviderId;
  model: string;
  outcome: AttemptOutcome;
  message?: string;
}

export class ChainError extends Error {
  constructor(
    message: string,
    readonly attempts: Attempt[],
    readonly cause: Error,
  ) {
    super(message);
  }
}

function outcomeOf(err: unknown): AttemptOutcome {
  if (err instanceof LlmNotConfiguredError) return "not_configured";
  if (err instanceof LlmRateLimitError) return "rate_limited";
  if (err instanceof LlmTimeoutError || (err instanceof Error && err.name === "TimeoutError")) return "timeout";
  if (err instanceof LlmRequestTooLargeError) return "too_large";
  if (err instanceof LlmInvalidOutputError) return "invalid_output";
  return "error";
}

/**
 * Try each entry in order until one returns valid JSON. Each call gets at most
 * `callTimeoutMs`, and no call starts once fewer than 15 s remain before
 * `deadline`. When every entry fails, the error says what the caller should
 * do: wait (all rate-limited), send less (timeouts / too large), or report.
 */
export async function completeWithFallback<T>(
  chain: LlmAdapter[],
  req: { system: string; prompt: string; schema: z.ZodType<T>; schemaName: string; maxOutputTokens?: number },
  opts: { callTimeoutMs: number; deadline: number; now?: () => number },
): Promise<JsonResult<T> & { attempts: number; tried: Attempt[] }> {
  const now = opts.now ?? Date.now;
  const tried: Attempt[] = [];
  const errors: { outcome: AttemptOutcome; err: Error }[] = [];

  for (const adapter of chain) {
    if (!adapter.configured) {
      tried.push({ provider: adapter.provider, model: adapter.model, outcome: "not_configured" });
      continue;
    }
    const remaining = opts.deadline - now();
    if (remaining < 15000) {
      tried.push({ provider: adapter.provider, model: adapter.model, outcome: "skipped_deadline" });
      errors.push({ outcome: "timeout", err: new LlmTimeoutError("No time left in this request for another model") });
      break;
    }
    try {
      const result = await completeJson(adapter, { ...req, signal: AbortSignal.timeout(Math.min(opts.callTimeoutMs, remaining - 5000)) });
      tried.push({ provider: adapter.provider, model: adapter.model, outcome: "ok" });
      return { ...result, tried };
    } catch (err) {
      const outcome = outcomeOf(err);
      tried.push({ provider: adapter.provider, model: adapter.model, outcome, message: (err as Error).message });
      errors.push({ outcome, err: err as Error });
    }
  }

  const summary = tried.map((t) => `${t.provider}/${t.model}: ${t.outcome}`).join("; ");
  if (!errors.length) {
    const first = chain[0];
    throw new LlmNotConfiguredError(first?.provider ?? "scaleway", chain.map((a) => REQUIRED_ENV[a.provider]).filter((v, i, a) => a.indexOf(v) === i).join(" or "));
  }
  const outcomes = new Set(errors.map((e) => e.outcome));
  // A rate limit is temporary: if any model only asked us to wait (and none
  // timed out), waiting beats splitting, which would change the chunk size.
  if (outcomes.has("rate_limited") && [...outcomes].every((o) => o === "rate_limited" || o === "too_large")) {
    const waits = errors
      .filter((e) => e.outcome === "rate_limited")
      .map((e) => (e.err as LlmRateLimitError).retryAfterMs)
      .filter((w): w is number => w !== null);
    throw new LlmRateLimitError(`The models that can take this chunk are rate-limited or busy (${summary})`, waits.length ? Math.min(...waits) : null);
  }
  if ([...outcomes].every((o) => o === "rate_limited" || o === "timeout" || o === "too_large")) {
    if (outcomes.has("timeout")) throw new LlmTimeoutError(`Chunk too slow for the available models (${summary})`);
    throw new LlmRequestTooLargeError(`Chunk too large for the available models (${summary})`);
  }
  const last = errors[errors.length - 1].err;
  throw new ChainError(
    `No model in the chain produced a valid answer (${summary})`,
    tried,
    last instanceof LlmInvalidOutputError || last instanceof LlmProviderError ? last : new LlmProviderError(last.message),
  );
}
