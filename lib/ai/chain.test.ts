// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { ChainError, buildChain, chainFromEnv, chainKey, completeWithFallback, parseChain } from "./chain";
import {
  LlmInvalidOutputError,
  LlmNotConfiguredError,
  LlmProviderError,
  LlmRateLimitError,
  LlmRequestTooLargeError,
  LlmTimeoutError,
  type AdapterFactory,
  type LlmAdapter,
  type ProviderId,
} from "./llm";

const Schema = z.object({ ok: z.boolean() });
const req = { system: "s", prompt: "p", schema: Schema, schemaName: "t" };
const usage = { inputTokens: 1, outputTokens: 1, totalTokens: 2 };
const opts = { callTimeoutMs: 60000, deadline: Date.now() + 270000 };

function adapter(provider: ProviderId, model: string, behaviour: "ok" | Error, configured = true): LlmAdapter & { complete: ReturnType<typeof vi.fn> } {
  return {
    provider,
    model,
    configured,
    complete: vi.fn(async () => {
      if (behaviour instanceof Error) throw behaviour;
      return { text: '{"ok":true}', usage };
    }),
  };
}

describe("chain configuration", () => {
  it("defaults to the Scaleway Qwen model", () => {
    expect(chainKey(chainFromEnv({}))).toBe("scaleway:qwen3.6-35b-a3b");
    expect(chainKey(chainFromEnv({ SCALEWAY_MODEL: "qwen3.8-27b" }))).toBe("scaleway:qwen3.8-27b");
  });

  it("adds the Gemini Flash backups after Scaleway only when GEMINI_API_KEY is set", () => {
    expect(chainKey(chainFromEnv({ GEMINI_API_KEY: "g" }))).toBe("scaleway:qwen3.6-35b-a3b>gemini:gemini-3.5-flash>gemini:gemini-3.6-flash");
    expect(chainKey(chainFromEnv({ GEMINI_API_KEY: " ", GEMINI_MODEL: "gemini-3.8-flash" }))).toBe("scaleway:qwen3.6-35b-a3b");
    expect(chainKey(chainFromEnv({ GEMINI_API_KEY: "g", GEMINI_MODEL: "gemini-3.6-flash" }))).toBe("scaleway:qwen3.6-35b-a3b>gemini:gemini-3.6-flash>gemini:gemini-3.5-flash");
  });

  it("reads LLM_FALLBACK_CHAIN, dropping removed or unknown providers", () => {
    expect(parseChain("scaleway:qwen3.6-35b-a3b, groq:openai/gpt-oss-120b ,gemini:gemini-3.5-flash")).toEqual([
      { provider: "scaleway", model: "qwen3.6-35b-a3b" },
      { provider: "gemini", model: "gemini-3.5-flash" },
    ]);
    expect(chainKey(chainFromEnv({ LLM_FALLBACK_CHAIN: "groq:openai/gpt-oss-120b" }))).toBe("scaleway:qwen3.6-35b-a3b");
  });

  it("builds adapters with the key and the endpoint", () => {
    const factory: AdapterFactory = ({ apiKey, model, baseUrl }) => ({ provider: "scaleway", model, configured: !!apiKey && !!baseUrl, complete: vi.fn() });
    const env = { LLM_FALLBACK_CHAIN: "scaleway:a,scaleway:b", SCALEWAY_API_KEY: "k", SCALEWAY_BASE_URL: "https://x/v1" };
    expect(buildChain(env, { scaleway: factory, gemini: factory }).map((a) => [a.model, a.configured])).toEqual([
      ["a", true],
      ["b", true],
    ]);
    expect(buildChain({ SCALEWAY_API_KEY: "k" }, { scaleway: factory, gemini: factory })[0].configured).toBe(false);
  });
});

describe("completeWithFallback", () => {
  it("falls back from Scaleway to Gemini and records the backup as the producer", async () => {
    const chain = [adapter("scaleway", "qwen3.6-35b-a3b", new LlmTimeoutError("slow")), adapter("gemini", "gemini-3.5-flash", "ok")];
    const r = await completeWithFallback(chain, req, opts);
    expect(r).toMatchObject({ provider: "gemini", model: "gemini-3.5-flash" });
    expect(r.tried.map((t) => `${t.provider}=${t.outcome}`)).toEqual(["scaleway=timeout", "gemini=ok"]);
  });

  it("uses the first model that answers and records who produced it", async () => {
    const chain = [adapter("scaleway", "a", new LlmRateLimitError("busy", 5000)), adapter("scaleway", "b", "ok"), adapter("scaleway", "c", "ok")];
    const r = await completeWithFallback(chain, req, opts);
    expect(r).toMatchObject({ provider: "scaleway", model: "b", data: { ok: true } });
    expect(r.tried.map((t) => t.outcome)).toEqual(["rate_limited", "ok"]);
    expect(chain[2].complete).not.toHaveBeenCalled();
  });

  it("skips unconfigured entries without calling them", async () => {
    const chain = [adapter("scaleway", "x", "ok", false), adapter("scaleway", "a", "ok")];
    const r = await completeWithFallback(chain, req, opts);
    expect(r.model).toBe("a");
    expect(chain[0].complete).not.toHaveBeenCalled();
  });

  it("falls through on timeouts, bad output and provider errors", async () => {
    const chain = [
      adapter("scaleway", "a", new LlmTimeoutError("slow")),
      adapter("scaleway", "b", new LlmInvalidOutputError("bad", "")),
      adapter("scaleway", "c", new LlmProviderError("400", 400)),
      adapter("scaleway", "d", "ok"),
    ];
    expect((await completeWithFallback(chain, req, opts)).model).toBe("d");
  });

  it("asks the caller to wait when every model is rate-limited, using the shortest delay", async () => {
    const chain = [adapter("scaleway", "a", new LlmRateLimitError("x", 30000)), adapter("scaleway", "b", new LlmRateLimitError("y", 8000))];
    await expect(completeWithFallback(chain, req, opts)).rejects.toMatchObject({ constructor: LlmRateLimitError, retryAfterMs: 8000 });
  });

  it("asks the caller to split the chunk when a model times out, or every model finds it too large", async () => {
    const slow = [adapter("scaleway", "a", new LlmTimeoutError("slow")), adapter("scaleway", "b", new LlmRateLimitError("y", null))];
    await expect(completeWithFallback(slow, req, opts)).rejects.toBeInstanceOf(LlmTimeoutError);
    const big = [adapter("scaleway", "a", new LlmRequestTooLargeError("size")), adapter("scaleway", "b", new LlmRequestTooLargeError("tpm"))];
    await expect(completeWithFallback(big, req, opts)).rejects.toBeInstanceOf(LlmRequestTooLargeError);
  });

  it("asks to wait (not split) when the models able to take the chunk are only rate-limited", async () => {
    const busy = [adapter("scaleway", "a", new LlmRateLimitError("x", 20000)), adapter("scaleway", "b", new LlmRequestTooLargeError("tpm"))];
    await expect(completeWithFallback(busy, req, opts)).rejects.toMatchObject({ constructor: LlmRateLimitError, retryAfterMs: 20000 });
  });

  it("reports every attempt when the chain fails for other reasons", async () => {
    const chain = [adapter("scaleway", "a", new LlmProviderError("401", 401)), adapter("scaleway", "b", new LlmInvalidOutputError("bad", ""))];
    const err = await completeWithFallback(chain, req, opts).catch((e) => e);
    expect(err).toBeInstanceOf(ChainError);
    expect(err.attempts.map((t: { outcome: string }) => t.outcome)).toEqual(["error", "invalid_output"]);
  });

  it("says which key to set when nothing is configured", async () => {
    const chain = [adapter("scaleway", "a", "ok", false), adapter("scaleway", "b", "ok", false)];
    await expect(completeWithFallback(chain, req, opts)).rejects.toThrow(new LlmNotConfiguredError("scaleway", "SCALEWAY_API_KEY and SCALEWAY_BASE_URL"));
  });

  it("starts no new call when the request deadline is near", async () => {
    let t = 0;
    const chain = [adapter("scaleway", "a", new LlmRateLimitError("x", null)), adapter("scaleway", "b", "ok")];
    chain[0].complete.mockImplementation(async () => {
      t = 260000;
      throw new LlmRateLimitError("x", null);
    });
    const err = await completeWithFallback(chain, req, { callTimeoutMs: 60000, deadline: 270000, now: () => t }).catch((e) => e);
    expect(err).toBeInstanceOf(LlmTimeoutError);
    expect(chain[1].complete).not.toHaveBeenCalled();
  });
});
