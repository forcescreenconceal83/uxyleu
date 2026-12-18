import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { SecUpstreamError } from "./sec/client";
import { cached, getCached } from "./serverCache";

beforeAll(() => {
  process.env.SERVER_CACHE_DIR = mkdtempSync(path.join(tmpdir(), "footnote-cache-"));
});

describe("cached (success-only)", () => {
  it("stores a success and serves it without calling the loader again", async () => {
    const load = vi.fn(async () => ({ n: 1 }));
    expect(await cached("t", "a", null, load)).toEqual({ n: 1 });
    expect(await cached("t", "a", null, load)).toEqual({ n: 1 });
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("rethrows failures with their own type and never caches them", async () => {
    const load = vi.fn().mockRejectedValueOnce(new SecUpstreamError("SEC responded 503", 503)).mockResolvedValueOnce("ok");
    const err = (await cached("t", "b", null, load).catch((e: unknown) => e)) as SecUpstreamError;
    expect(err).toBeInstanceOf(SecUpstreamError);
    expect(err.status).toBe(503);
    expect(await getCached("t", "b")).toBeNull();
    expect(await cached("t", "b", null, load)).toBe("ok");
  });

  it("shares one load between concurrent callers", async () => {
    let resolve!: (v: string) => void;
    const load = vi.fn(() => new Promise<string>((r) => (resolve = r)));
    const both = Promise.all([cached("t", "c", null, load), cached("t", "c", null, load)]);
    await vi.waitFor(() => expect(load).toHaveBeenCalled());
    resolve("once");
    expect(await both).toEqual(["once", "once"]);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("expires entries after their TTL", async () => {
    vi.useFakeTimers();
    const load = vi.fn(async () => Date.now());
    await cached("t", "d", 1000, load);
    vi.advanceTimersByTime(1500);
    await cached("t", "d", 1000, load);
    expect(load).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });
});
