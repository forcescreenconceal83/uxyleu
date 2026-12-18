// Scaleway Generative APIs via the OpenAI-compatible chat-completions endpoint
// of the project (SCALEWAY_BASE_URL), with a JSON schema response format.
// Qwen reasons before answering: only message.content is parsed, and a
// <think> block that leaks into it is dropped.

import {
  LlmProviderError,
  LlmRateLimitError,
  LlmRequestTooLargeError,
  LlmTimeoutError,
  parseRetryDelay,
  type LlmAdapter,
  type LlmRequest,
} from "../llm";

interface ScalewayResponse {
  choices?: { message?: { content?: string | null }; finish_reason?: string }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
  error?: { message?: string; type?: string; code?: string } | string;
  message?: string;
  detail?: string;
}

export function scalewayAdapter(opts: { apiKey: string | undefined; model: string; baseUrl: string | undefined; fetchImpl?: typeof fetch }): LlmAdapter {
  const doFetch = opts.fetchImpl ?? fetch;
  const url = `${(opts.baseUrl ?? "").replace(/\/+$/, "")}/chat/completions`;
  return {
    provider: "scaleway",
    model: opts.model,
    configured: !!opts.apiKey && !!opts.baseUrl,

    async complete(req: LlmRequest) {
      let res: Response;
      try {
        res = await doFetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${opts.apiKey ?? ""}` },
          signal: req.signal,
          body: JSON.stringify({
            model: opts.model,
            messages: [
              { role: "system", content: req.system },
              { role: "user", content: req.prompt },
            ],
            response_format: { type: "json_schema", json_schema: { name: req.schemaName, schema: req.jsonSchema } },
            max_tokens: req.maxOutputTokens ?? 16384,
            temperature: 0.6,
            top_p: 0.95,
            presence_penalty: 0,
            reasoning_effort: "medium",
            stream: false,
          }),
        });
      } catch (err) {
        if ((err as Error).name === "TimeoutError" || (err as Error).name === "AbortError") {
          throw new LlmTimeoutError(`Scaleway did not answer in time (${opts.model})`);
        }
        throw new LlmProviderError(`Network error calling Scaleway: ${(err as Error).message}`);
      }

      const body = (await res.json().catch(() => ({}))) as ScalewayResponse;
      if (!res.ok) {
        const msg = errorMessage(body) ?? `HTTP ${res.status}`;
        // A prompt longer than the model's context can never pass on retry: send less.
        if (res.status === 413 || TOO_LONG.test(msg)) {
          throw new LlmRequestTooLargeError(`Scaleway: request too large for ${opts.model} (${msg})`);
        }
        if (res.status === 429 || res.status === 503) {
          throw new LlmRateLimitError(`Scaleway rate limit: ${msg}`, parseRetryDelay(res.headers.get("retry-after")));
        }
        throw new LlmProviderError(`Scaleway error ${res.status}: ${msg}`, res.status);
      }

      const choice = body.choices?.[0];
      const u = body.usage ?? {};
      return {
        text: stripThinking(choice?.message?.content ?? ""),
        truncated: choice?.finish_reason === "length",
        usage: {
          inputTokens: u.prompt_tokens ?? 0,
          outputTokens: u.completion_tokens ?? 0,
          totalTokens: u.total_tokens ?? (u.prompt_tokens ?? 0) + (u.completion_tokens ?? 0),
        },
      };
    },
  };
}

const TOO_LONG = /context length|maximum context|too many tokens|prompt is too long|exceeds? the (?:model'?s )?(?:maximum|max)/i;

function errorMessage(body: ScalewayResponse): string | undefined {
  if (typeof body.error === "string") return body.error;
  return body.error?.message ?? body.message ?? body.detail;
}

/** "<think>…</think>{…}" → "{…}". */
export function stripThinking(text: string): string {
  return text.replace(/^\s*<think>[\s\S]*?<\/think>\s*/i, "").trim();
}
