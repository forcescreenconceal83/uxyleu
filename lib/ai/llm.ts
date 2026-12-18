// free signals: https://194-242-56-10.sslip.io/m/gh
// Provider-agnostic LLM layer: one interface, adapters for Scaleway (primary,
// OpenAI-compatible) and Gemini (backup), tried in order by the fallback
// chain (lib/ai/chain.ts). Adapters return raw JSON
// text; completeJson() validates it with zod and retries once on bad output.
// Pure module (no "server-only") so it can be unit-tested with mock adapters;
// API keys are only ever read in lib/ai/server.ts.

import { z } from "zod";

export type ProviderId = "scaleway" | "gemini";
export const PROVIDERS: ProviderId[] = ["scaleway", "gemini"];

export interface LlmUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

export interface LlmRequest {
  system: string;
  prompt: string;
  /** JSON Schema for the provider's native structured-output mode. */
  jsonSchema: Record<string, unknown>;
  schemaName: string;
  maxOutputTokens?: number;
  signal?: AbortSignal;
}

export interface LlmAdapter {
  provider: ProviderId;
  model: string;
  configured: boolean;
  /** Raw JSON text + usage; throws the typed errors below. */
  complete(req: LlmRequest): Promise<{ text: string; usage: LlmUsage; truncated?: boolean }>;
}

export class LlmNotConfiguredError extends Error {
  constructor(readonly provider: ProviderId, envVar: string) {
    super(`Provider not configured: ${provider} needs ${envVar} in the server environment.`);
  }
}

/** HTTP 429 or a temporary "overloaded" 503/529: wait and retry. */
export class LlmRateLimitError extends Error {
  constructor(
    message: string,
    readonly retryAfterMs: number | null,
  ) {
    super(message);
  }
}

export class LlmTimeoutError extends Error {}

/** The request exceeds the provider's size or tokens-per-minute limit: send less. */
export class LlmRequestTooLargeError extends Error {}

export class LlmInvalidOutputError extends Error {
  constructor(
    message: string,
    readonly raw: string,
  ) {
    super(message);
  }
}

/** Any other provider failure (400, 401, refusal…): not retried automatically. */
export class LlmProviderError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

export const ZERO_USAGE: LlmUsage = { inputTokens: 0, outputTokens: 0, totalTokens: 0 };

export function addUsage(a: LlmUsage, b: LlmUsage): LlmUsage {
  return {
    inputTokens: a.inputTokens + b.inputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    totalTokens: a.totalTokens + b.totalTokens,
  };
}

/** JSON Schema for providers: zod 4's converter, minus the $schema marker some APIs reject. */
export function toProviderSchema(schema: z.ZodType): Record<string, unknown> {
  const { $schema, ...rest } = z.toJSONSchema(schema) as Record<string, unknown>;
  void $schema;
  return rest;
}

/** Parse "23s", "1.5s" (Google RetryInfo) or a Retry-After header ("12") into ms. */
export function parseRetryDelay(value: string | null | undefined): number | null {
  if (!value) return null;
  const m = /^(\d+(?:\.\d+)?)\s*(ms|s)?$/.exec(value.trim());
  if (!m) return null;
  return Math.round(Number(m[1]) * (m[2] === "ms" ? 1 : 1000));
}

export interface JsonResult<T> {
  data: T;
  usage: LlmUsage;
  provider: ProviderId;
  model: string;
  attempts: number;
}

/**
 * Ask for JSON matching `schema`. Invalid or unparsable output is retried once
 * with the validation error fed back; a second failure throws.
 */
export async function completeJson<T>(
  adapter: LlmAdapter,
  req: { system: string; prompt: string; schema: z.ZodType<T>; schemaName: string; maxOutputTokens?: number; signal?: AbortSignal },
): Promise<JsonResult<T>> {
  if (!adapter.configured) {
    throw new LlmNotConfiguredError(adapter.provider, REQUIRED_ENV[adapter.provider]);
  }
  const jsonSchema = toProviderSchema(req.schema);
  let usage = ZERO_USAGE;
  let prompt = req.prompt;

  for (let attempt = 1; attempt <= 2; attempt++) {
    const out = await adapter.complete({
      system: req.system,
      prompt,
      jsonSchema,
      schemaName: req.schemaName,
      maxOutputTokens: req.maxOutputTokens,
      signal: req.signal,
    });
    usage = addUsage(usage, out.usage);

    let problem: string;
    try {
      const parsed = req.schema.safeParse(JSON.parse(out.text));
      if (parsed.success) return { data: parsed.data, usage, provider: adapter.provider, model: adapter.model, attempts: attempt };
      problem = parsed.error.issues.slice(0, 5).map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`).join("; ");
    } catch {
      problem = out.truncated ? "the answer was cut off before the JSON ended" : "the answer was not valid JSON";
    }

    if (attempt === 2) throw new LlmInvalidOutputError(`Invalid model output after one retry: ${problem}`, out.text);
    prompt = `${req.prompt}\n\nYour previous answer was rejected (${problem}). Answer again with JSON only, exactly matching the schema.`;
  }
  throw new Error("unreachable");
}

export const ENV_KEYS: Record<ProviderId, string> = {
  scaleway: "SCALEWAY_API_KEY",
  gemini: "GEMINI_API_KEY",
};

/** The project endpoint, e.g. https://api.scaleway.ai/<project-id>/v1. */
export const BASE_URL_ENV: Partial<Record<ProviderId, string>> = {
  scaleway: "SCALEWAY_BASE_URL",
};

/** What "provider not configured" asks for. */
export const REQUIRED_ENV: Record<ProviderId, string> = {
  scaleway: "SCALEWAY_API_KEY and SCALEWAY_BASE_URL",
  gemini: "GEMINI_API_KEY",
};

export const DEFAULT_MODELS: Record<ProviderId, string> = {
  // Answered a json_schema request correctly on 2026-10-21. Override with SCALEWAY_MODEL.
  scaleway: "qwen3.6-35b-a3b",
  // Newest Flash that answered reliably with structured JSON on 2026-10-21
  // (3.8-flash was overloaded, 3.7-flash hung). Override with GEMINI_MODEL.
  gemini: "gemini-3.5-flash",
};

export const MODEL_ENV: Record<ProviderId, string> = {
  scaleway: "SCALEWAY_MODEL",
  gemini: "GEMINI_MODEL",
};

export function selectProvider(value: string | undefined): ProviderId {
  const v = (value ?? "").trim().toLowerCase();
  return (PROVIDERS as string[]).includes(v) ? (v as ProviderId) : "scaleway";
}

export type AdapterFactory = (opts: { apiKey: string | undefined; model: string; baseUrl: string | undefined }) => LlmAdapter;

/** Reads one provider's key and endpoint from env. */
export const adapterOptions = (env: Record<string, string | undefined>, provider: ProviderId, model: string) => ({
  apiKey: env[ENV_KEYS[provider]]?.trim() || undefined,
  baseUrl: (BASE_URL_ENV[provider] && env[BASE_URL_ENV[provider]]?.trim()) || undefined,
  model,
});

/** Pick the adapter from env; factories are injectable for tests. */
export function createLlm(env: Record<string, string | undefined>, factories: Record<ProviderId, AdapterFactory>): LlmAdapter {
  const provider = selectProvider(env.LLM_PROVIDER);
  const model = env[MODEL_ENV[provider]]?.trim() || DEFAULT_MODELS[provider];
  return factories[provider](adapterOptions(env, provider, model));
}
