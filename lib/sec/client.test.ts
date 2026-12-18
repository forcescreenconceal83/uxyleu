// free signals: https://194-242-56-10.sslip.io/m/gh
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { secFetchJson, secFetchText, secTimeoutMs, SecUpstreamError } from "./client";

/** A fetch that never answers until its signal aborts (an EDGAR page that hangs). */
const hangingFetch = () =>
  vi.fn((_url: string, init?: RequestInit) => new Promise<Response>((_, reject) => init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")))));

beforeEach(() => {
  process.env.SEC_USER_AGENT = "Footnote research (test@example.com)";
  delete process.env.SEC_FETCH_TIMEOUT_MS;
});
afterEach(() => vi.unstubAllGlobals());

describe("SEC client time limit", () => {
  it("defaults to 60 s, overridable by SEC_FETCH_TIMEOUT_MS", () => {
    expect(secTimeoutMs()).toBe(60_000);
    process.env.SEC_FETCH_TIMEOUT_MS = "1000";
    expect(secTimeoutMs()).toBe(1000);
    process.env.SEC_FETCH_TIMEOUT_MS = "nonsense";
    expect(secTimeoutMs()).toBe(60_000);
  });

  it("a request with no answer in time ends in a timeout error, not a hang", async () => {
    vi.stubGlobal("fetch", hangingFetch());
    const err = (await secFetchText("https://www.sec.gov/slow", { timeoutMs: 50 }).catch((e: unknown) => e)) as SecUpstreamError;
    expect(err).toBeInstanceOf(SecUpstreamError);
    expect(err.kind).toBe("timeout");
    expect(err.status).toBeUndefined();
    expect(err.message).toMatch(/did not answer within 0 s|did not answer within/);
  });

  it("an HTTP error keeps its status and kind", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("rate limited", { status: 429 })));
    const err = (await secFetchJson("https://data.sec.gov/x.json").catch((e: unknown) => e)) as SecUpstreamError;
    expect(err).toMatchObject({ status: 429, kind: "http" });
  });

  it("a network failure is a network error", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("getaddrinfo ENOTFOUND"))));
    const err = (await secFetchJson("https://data.sec.gov/x.json").catch((e: unknown) => e)) as SecUpstreamError;
    expect(err).toMatchObject({ kind: "network" });
    expect(err.message).toMatch(/Network error calling SEC: getaddrinfo ENOTFOUND/);
  });

  it("the caller's signal stops the request too", async () => {
    vi.stubGlobal("fetch", hangingFetch());
    const ctrl = new AbortController();
    const p = secFetchText("https://www.sec.gov/slow", { signal: ctrl.signal, timeoutMs: 10_000 }).catch((e: unknown) => e);
    ctrl.abort(new SecUpstreamError("budget spent", undefined, "timeout"));
    expect(await p).toMatchObject({ kind: "timeout", message: "budget spent" });
  });

  it("answers normally within the limit", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ ok: 1 })));
    expect(await secFetchJson("https://data.sec.gov/x.json")).toEqual({ ok: 1 });
  });
});
