import { ChainError } from "@/lib/ai/chain";
import {
  LlmInvalidOutputError,
  LlmNotConfiguredError,
  LlmProviderError,
  LlmRateLimitError,
  LlmRequestTooLargeError,
  LlmTimeoutError,
} from "@/lib/ai/llm";
import { SecConfigError, SecUpstreamError } from "@/lib/sec/client";

/** Map provider/EDGAR failures to responses the desk can act on. */
export function aiErrorResponse(err: unknown): Response {
  if (err instanceof LlmNotConfiguredError) return Response.json({ error: err.message, notConfigured: true }, { status: 503 });
  if (err instanceof LlmRateLimitError) return Response.json({ error: err.message, retryAfterMs: err.retryAfterMs }, { status: 429 });
  if (err instanceof LlmTimeoutError || (err instanceof Error && err.name === "TimeoutError")) {
    return Response.json({ error: "The model took too long on this chunk.", tooSlow: true }, { status: 408 });
  }
  // Too slow or too large for the models: the desk splits the chunk and retries the halves.
  if (err instanceof LlmRequestTooLargeError) return Response.json({ error: err.message, tooSlow: true, tooLarge: true }, { status: 413 });
  if (err instanceof ChainError) return Response.json({ error: err.message, tried: err.attempts }, { status: 502 });
  if (err instanceof LlmInvalidOutputError) return Response.json({ error: err.message }, { status: 502 });
  if (err instanceof LlmProviderError) return Response.json({ error: err.message }, { status: 502 });
  if (err instanceof SecConfigError) return Response.json({ error: err.message }, { status: 500 });
  if (err instanceof SecUpstreamError) return Response.json({ error: err.message }, { status: 502 });
  throw err;
}
