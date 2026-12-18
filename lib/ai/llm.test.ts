// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { geminiAdapter } from "./adapters/gemini";
import { backoffDelay } from "./backoff";
import {
  LlmInvalidOutputError,
  LlmNotConfiguredError,
  LlmRateLimitError,
  completeJson,
  createLlm,
  parseRetryDelay,
  selectProvider,
  toProviderSchema,
  type AdapterFactory,
  type LlmAdapter,
  type ProviderId,
} from "./llm";

const Schema = z.object({ ok: z.boolean() });
const usage = { inputTokens: 10, outputTokens: 5, totalTokens: 15 };

function mockAdapter(texts: string[], configured = true): LlmAdapter & { calls: string[] } {
  const calls: string[] = [];
  return {
    provider: "scaleway",
    model: "mock",
    configured,
    calls,
    async complete(req) {
      calls.push(req.prompt);
      return { text: texts[calls.length - 1] ?? "", usage };
    },
  };
}

describe("provider switch", () => {
  const factories: Record<ProviderId, AdapterFactory> = {
    scaleway: ({ apiKey, model, baseUrl }) => ({ provider: "scaleway", model, configured: !!apiKey && !!baseUrl, complete: vi.fn() }),
    gemini: ({ apiKey, model }) => ({ provider: "gemini", model, configured: !!apiKey, complete: vi.fn() }),
  };

  it("defaults to Scaleway with its default model", () => {
    const llm = createLlm({ SCALEWAY_API_KEY: "k", SCALEWAY_BASE_URL: "https://api.scaleway.ai/p/v1" }, factories);
    expect(llm).toMatchObject({ provider: "scaleway", model: "qwen3.6-35b-a3b", configured: true });
  });

  it("takes the model from SCALEWAY_MODEL", () => {
    expect(createLlm({ SCALEWAY_MODEL: "qwen3.8-27b" }, factories)).toMatchObject({ model: "qwen3.8-27b", configured: false });
  });

  it("selects Gemini by name and ignores unknown providers", () => {
    expect(createLlm({ LLM_PROVIDER: "gemini", GEMINI_API_KEY: "k" }, factories)).toMatchObject({ provider: "gemini", model: "gemini-3.5-flash", configured: true });
    expect(selectProvider("groq")).toBe("scaleway");
    expect(selectProvider(undefined)).toBe("scaleway");
  });

  it("explains a missing key or endpoint instead of failing", async () => {
    const llm = createLlm({ SCALEWAY_API_KEY: "k" }, factories);
    await expect(completeJson(llm, { system: "s", prompt: "p", schema: Schema, schemaName: "t" })).rejects.toThrow(
      new LlmNotConfiguredError("scaleway", "SCALEWAY_API_KEY and SCALEWAY_BASE_URL"),
    );
  });
});

describe("completeJson", () => {
  it("returns validated data and usage", async () => {
    const a = mockAdapter(['{"ok":true}']);
    const r = await completeJson(a, { system: "s", prompt: "p", schema: Schema, schemaName: "t" });
    expect(r).toMatchObject({ data: { ok: true }, usage, attempts: 1 });
  });

  it("retries once with the validation error, summing usage", async () => {
    const a = mockAdapter(['{"ok":"yes"}', '{"ok":false}']);
    const r = await completeJson(a, { system: "s", prompt: "p", schema: Schema, schemaName: "t" });
    expect(r.data).toEqual({ ok: false });
    expect(r.usage.totalTokens).toBe(30);
    expect(a.calls[1]).toMatch(/previous answer was rejected \(ok:/);
  });

  it("throws after a second invalid answer", async () => {
    const a = mockAdapter(["not json", "{}"]);
    await expect(completeJson(a, { system: "s", prompt: "p", schema: Schema, schemaName: "t" })).rejects.toBeInstanceOf(
      LlmInvalidOutputError,
    );
    expect(a.calls).toHaveLength(2);
  });

  it("lets rate limits through for the caller's backoff", async () => {
    const a: LlmAdapter = { ...mockAdapter([]), complete: () => Promise.reject(new LlmRateLimitError("slow down", 23000)) };
    await expect(completeJson(a, { system: "s", prompt: "p", schema: Schema, schemaName: "t" })).rejects.toMatchObject({
      retryAfterMs: 23000,
    });
  });

  it("sends providers a plain JSON schema", () => {
    expect(toProviderSchema(Schema)).toMatchObject({ type: "object", properties: { ok: { type: "boolean" } } });
    expect(toProviderSchema(Schema)).not.toHaveProperty("$schema");
  });
});

describe("rate-limit timing", () => {
  it("parses retry delays", () => {
    expect(parseRetryDelay("23s")).toBe(23000);
    expect(parseRetryDelay("1.5s")).toBe(1500);
    expect(parseRetryDelay("12")).toBe(12000);
    expect(parseRetryDelay(null)).toBeNull();
  });
  it("backs off exponentially, honouring the server delay", () => {
    expect(backoffDelay(1, null, () => 0.5)).toBe(2000);
    expect(backoffDelay(3, null, () => 0.5)).toBe(8000);
    expect(backoffDelay(9, null, () => 0.5)).toBe(60000);
    expect(backoffDelay(1, 23000)).toBe(23500);
  });
});

const jsonResponse = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

const req = { system: "sys", prompt: "hello", jsonSchema: { type: "object" }, schemaName: "extract" };

describe("Gemini adapter (mocked fetch)", () => {
  it("asks for native JSON output with low thinking and reads usage", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(200, {
        candidates: [{ content: { parts: [{ text: '{"ok":true}' }] }, finishReason: "STOP" }],
        usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 20, thoughtsTokenCount: 30, totalTokenCount: 150 },
      }),
    );
    const out = await geminiAdapter({ apiKey: "k", model: "gemini-3.5-flash", fetchImpl }).complete(req);
    expect(out).toEqual({ text: '{"ok":true}', truncated: false, usage: { inputTokens: 100, outputTokens: 50, totalTokens: 150 } });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("/models/gemini-3.5-flash:generateContent");
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe("k");
    const body = JSON.parse(init.body as string);
    expect(body.generationConfig).toMatchObject({
      responseMimeType: "application/json",
      responseJsonSchema: { type: "object" },
      thinkingConfig: { thinkingLevel: "low" },
    });
  });

  it("turns 429 into a rate-limit error with Google's retry delay", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(429, { error: { message: "quota", details: [{ "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay: "23s" }] } }),
    );
    await expect(geminiAdapter({ apiKey: "k", model: "m", fetchImpl }).complete(req)).rejects.toMatchObject({ retryAfterMs: 23000 });
  });

  it("treats an overloaded model (503) as a rate limit", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(503, { error: { message: "high demand" } }));
    await expect(geminiAdapter({ apiKey: "k", model: "m", fetchImpl }).complete(req)).rejects.toBeInstanceOf(LlmRateLimitError);
  });
});
