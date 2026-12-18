// Google Gemini via the REST generateContent endpoint, with native structured
// JSON output (responseMimeType + responseJsonSchema).

import {
  LlmProviderError,
  LlmRateLimitError,
  LlmTimeoutError,
  parseRetryDelay,
  type LlmAdapter,
  type LlmRequest,
} from "../llm";

const BASE = "https://generativelanguage.googleapis.com/v1beta";

interface GeminiResponse {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number; totalTokenCount?: number };
  promptFeedback?: { blockReason?: string };
  error?: { code?: number; status?: string; message?: string; details?: { "@type"?: string; retryDelay?: string }[] };
}

export function geminiAdapter(opts: { apiKey: string | undefined; model: string; fetchImpl?: typeof fetch }): LlmAdapter {
  const doFetch = opts.fetchImpl ?? fetch;
  return {
    provider: "gemini",
    model: opts.model,
    configured: !!opts.apiKey,

    async complete(req: LlmRequest) {
      // Thinking tokens count toward maxOutputTokens: keep thinking low and the cap high.
      const thinkingConfig = /^gemini-2\./.test(opts.model) ? { thinkingBudget: 2048 } : { thinkingLevel: "low" };
      let res: Response;
      try {
        res = await doFetch(`${BASE}/models/${encodeURIComponent(opts.model)}:generateContent`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": opts.apiKey ?? "" },
          signal: req.signal,
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: req.system }] },
            contents: [{ role: "user", parts: [{ text: req.prompt }] }],
            generationConfig: {
              responseMimeType: "application/json",
              responseJsonSchema: req.jsonSchema,
              maxOutputTokens: req.maxOutputTokens ?? 16384,
              thinkingConfig,
            },
          }),
        });
      } catch (err) {
        if ((err as Error).name === "TimeoutError" || (err as Error).name === "AbortError") {
          throw new LlmTimeoutError(`Gemini did not answer in time (${opts.model})`);
        }
        throw new LlmProviderError(`Network error calling Gemini: ${(err as Error).message}`);
      }

      const body = (await res.json().catch(() => ({}))) as GeminiResponse;
      if (!res.ok) {
        const msg = body.error?.message ?? `HTTP ${res.status}`;
        if (res.status === 429 || res.status === 503) {
          const retry = body.error?.details?.find((d) => d["@type"]?.endsWith("RetryInfo"))?.retryDelay;
          throw new LlmRateLimitError(
            res.status === 429 ? `Gemini rate limit: ${msg}` : `Gemini is overloaded: ${msg}`,
            parseRetryDelay(retry) ?? parseRetryDelay(res.headers.get("retry-after")),
          );
        }
        throw new LlmProviderError(`Gemini error ${res.status}: ${msg}`, res.status);
      }
      if (body.promptFeedback?.blockReason) {
        throw new LlmProviderError(`Gemini blocked the request: ${body.promptFeedback.blockReason}`);
      }

      const candidate = body.candidates?.[0];
      const text = (candidate?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? "").join("");
      const u = body.usageMetadata ?? {};
      const output = (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0);
      return {
        text,
        truncated: candidate?.finishReason === "MAX_TOKENS",
        usage: { inputTokens: u.promptTokenCount ?? 0, outputTokens: output, totalTokens: u.totalTokenCount ?? (u.promptTokenCount ?? 0) + output },
      };
    },
  };
}
