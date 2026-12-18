// free signals: https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it, vi } from "vitest";
import { LlmProviderError, LlmRateLimitError, LlmRequestTooLargeError, LlmTimeoutError } from "../llm";
import { scalewayAdapter, stripThinking } from "./scaleway";

const BASE = "https://api.scaleway.ai/project-id/v1/";
const req = { system: "sys", prompt: "hello", jsonSchema: { type: "object" }, schemaName: "extract" };

const jsonResponse = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

const ok = (content: string, finish = "stop") =>
  jsonResponse(200, { choices: [{ message: { content }, finish_reason: finish }], usage: { prompt_tokens: 26, completion_tokens: 112, total_tokens: 138 } });

describe("Scaleway adapter (mocked fetch)", () => {
  it("posts a json_schema request to the project endpoint with the Qwen settings", async () => {
    const fetchImpl = vi.fn(async () => ok('{"ok":true}'));
    const out = await scalewayAdapter({ apiKey: "k", baseUrl: BASE, model: "qwen3.6-35b-a3b", fetchImpl }).complete(req);
    expect(out).toEqual({ text: '{"ok":true}', truncated: false, usage: { inputTokens: 26, outputTokens: 112, totalTokens: 138 } });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.scaleway.ai/project-id/v1/chat/completions");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer k");
    expect(JSON.parse(init.body as string)).toMatchObject({
      model: "qwen3.6-35b-a3b",
      messages: [
        { role: "system", content: "sys" },
        { role: "user", content: "hello" },
      ],
      response_format: { type: "json_schema", json_schema: { name: "extract", schema: { type: "object" } } },
      max_tokens: 16384,
      temperature: 0.6,
      top_p: 0.95,
      reasoning_effort: "medium",
      stream: false,
    });
  });

  it("drops a <think> block that leaks into the answer", async () => {
    const fetchImpl = vi.fn(async () => ok('<think>The user wants JSON.</think>\n{"ok":true}'));
    expect((await scalewayAdapter({ apiKey: "k", baseUrl: BASE, model: "m", fetchImpl }).complete(req)).text).toBe('{"ok":true}');
    expect(stripThinking('{"note":"<think> is text here"}')).toBe('{"note":"<think> is text here"}');
  });

  it("marks an answer cut by max_tokens as truncated", async () => {
    const fetchImpl = vi.fn(async () => ok('{"items":[', "length"));
    expect((await scalewayAdapter({ apiKey: "k", baseUrl: BASE, model: "m", fetchImpl }).complete(req)).truncated).toBe(true);
  });

  it("turns 429 into a rate-limit error with Retry-After", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(429, { message: "Too many requests" }, { "retry-after": "7" }));
    const err = await scalewayAdapter({ apiKey: "k", baseUrl: BASE, model: "m", fetchImpl }).complete(req).catch((e) => e);
    expect(err).toBeInstanceOf(LlmRateLimitError);
    expect(err.retryAfterMs).toBe(7000);
  });

  it("reports a prompt beyond the context window as too large (send less)", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(400, { error: { message: "This model's maximum context length is 40960 tokens. However, you requested 61234 tokens." } }),
    );
    await expect(scalewayAdapter({ apiKey: "k", baseUrl: BASE, model: "m", fetchImpl }).complete(req)).rejects.toBeInstanceOf(LlmRequestTooLargeError);
    const big = vi.fn(async () => jsonResponse(413, { detail: "Payload too large" }));
    await expect(scalewayAdapter({ apiKey: "k", baseUrl: BASE, model: "m", fetchImpl: big }).complete(req)).rejects.toBeInstanceOf(LlmRequestTooLargeError);
  });

  it("reports other failures as provider errors without the key in the message", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(401, { message: "Invalid credentials" }));
    const err = await scalewayAdapter({ apiKey: "secret-key", baseUrl: BASE, model: "m", fetchImpl }).complete(req).catch((e) => e);
    expect(err).toBeInstanceOf(LlmProviderError);
    expect(err.status).toBe(401);
    expect(err.message).not.toContain("secret-key");
  });

  it("reports an aborted call as a timeout", async () => {
    const fetchImpl = vi.fn(async () => {
      throw Object.assign(new Error("aborted"), { name: "TimeoutError" });
    });
    await expect(scalewayAdapter({ apiKey: "k", baseUrl: BASE, model: "m", fetchImpl }).complete(req)).rejects.toBeInstanceOf(LlmTimeoutError);
  });

  it("is configured only with both the key and the endpoint", () => {
    expect(scalewayAdapter({ apiKey: "k", baseUrl: BASE, model: "m" }).configured).toBe(true);
    expect(scalewayAdapter({ apiKey: undefined, baseUrl: BASE, model: "m" }).configured).toBe(false);
    expect(scalewayAdapter({ apiKey: "k", baseUrl: undefined, model: "m" }).configured).toBe(false);
  });
});
