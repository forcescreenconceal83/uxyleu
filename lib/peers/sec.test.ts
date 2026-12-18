import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setCached } from "../serverCache";
import { fetchSicCiks, PEERS_VERSION, sicList, sourceNotes } from "./sec";
import type { SicListsFile } from "./sicSnapshot";

const atom = (ciks: number[], next: boolean) => `<feed>${next ? '<link rel="next" href="x"/>' : ""}${ciks.map((c) => `<entry><content><cik>${c}</cik></content></entry>`).join("")}</feed>`;
const file = (lists: SicListsFile["lists"]): SicListsFile => ({ schema: "footnote.sic-lists.v1", source: "test", groups: ["367"], lists });
const far = { deadline: Date.now() + 600_000 };

beforeEach(() => {
  process.env.SERVER_CACHE_DIR = mkdtempSync(path.join(tmpdir(), "footnote-peers-"));
  process.env.SEC_USER_AGENT = "Footnote research (test@example.com)";
});
afterEach(() => vi.unstubAllGlobals());

describe("sicList: stored file → cache → EDGAR within the budget → expired cache → error", () => {
  it("1. the stored list comes first, whatever its age, and EDGAR is not called", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    await setCached("peers-sic", `${PEERS_VERSION}|3674`, [9], 1000);
    const got = await sicList("3674", far, file({ "3674": { ciks: [1, 2], storedOn: "2020-01-01", pages: 1, complete: true } }));
    expect(got).toEqual({ ciks: [1, 2], source: { kind: "stored", storedOn: "2020-01-01", via: "EDGAR's company search" } });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("2. a code missing from the file: the server cache next", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    await setCached("peers-sic", `${PEERS_VERSION}|3675`, [7, 8], 60_000);
    expect(await sicList("3675", far, file({}))).toEqual({ ciks: [7, 8], source: { kind: "cache" } });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("3. then EDGAR's company search, every page, cached for next time", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(new Response(atom([1, 2], true))).mockResolvedValueOnce(new Response(atom([3], false)));
    vi.stubGlobal("fetch", fetch);
    expect(await sicList("3676", far, file({}))).toEqual({ ciks: [1, 2, 3], source: { kind: "edgar" } });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(await sicList("3676", far, file({}))).toEqual({ ciks: [1, 2, 3], source: { kind: "cache" } });
  });

  it("4. EDGAR too slow: an expired cached list, said as such", async () => {
    vi.useFakeTimers({ now: new Date("2026-11-01T00:00:00Z"), toFake: ["Date"] });
    await setCached("peers-sic", `${PEERS_VERSION}|3677`, [5], 1000);
    vi.setSystemTime(new Date("2026-11-16T00:00:00Z"));
    vi.useRealTimers();
    vi.stubGlobal("fetch", vi.fn());
    const nearlySpent = { deadline: Date.now() + 1000 };
    expect(await sicList("3677", nearlySpent, file({}))).toEqual({ ciks: [5], source: { kind: "stale", expiredOn: "2026-11-01" } });
  });

  it("5. nothing answers: the timeout error reaches the caller", async () => {
    vi.stubGlobal("fetch", vi.fn());
    await expect(sicList("3678", { deadline: Date.now() + 1000 }, file({}))).rejects.toMatchObject({ kind: "timeout" });
  });
});

describe("fetchSicCiks", () => {
  it("starts no page when too little time is left", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    await expect(fetchSicCiks("3674", () => 4000)).rejects.toMatchObject({ kind: "timeout" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("never takes a page that is not the Atom feed for an empty list (error pages can come with HTTP 200)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<html><body>Request Rate Threshold Exceeded</body></html>", { status: 200 })));
    await expect(fetchSicCiks("3673")).rejects.toThrow(/not its Atom feed/);
  });

  it("an empty Atom feed is a genuine empty list", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(atom([], false))));
    expect(await fetchSicCiks("3673")).toEqual({ ciks: [], pages: 1, complete: true });
  });

  it("says when the page limit stopped the list", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(atom([1], true))));
    expect(await fetchSicCiks("7372")).toMatchObject({ pages: 10, complete: false });
  });
});

describe("sourceNotes", () => {
  it("dates the stored lists and names what could not be read", () => {
    const notes = sourceNotes(
      [
        { sic: "3674", source: { kind: "stored", storedOn: "2026-11-14", via: "the SEC's bulk submissions file" } },
        { sic: "3670", source: { kind: "stored", storedOn: "2026-11-14", via: "the SEC's bulk submissions file" } },
        { sic: "3672", source: { kind: "stale", expiredOn: "2026-11-01" } },
      ],
      ["3675", "3676"],
      "367",
    );
    expect(notes).toEqual([
      "Company lists by SIC code: stored on 2026-11-14 from the SEC's bulk submissions file.",
      "EDGAR's company search did not answer in time: the list for SIC 3672 is an older copy kept by the server.",
      "EDGAR's company search did not answer in time for SIC 3675, 3676 (industry group 367x): those companies were not considered. Add peers with the search below if one is missing.",
    ]);
  });

  it("names the stored lists that are not confirmed yet", async () => {
    vi.stubGlobal("fetch", vi.fn());
    const got = await sicList("3673", far, file({ "3673": { ciks: [], storedOn: "2026-11-11", pages: 1, complete: true, recheck: true } }));
    expect(got.source).toEqual({ kind: "stored", storedOn: "2026-11-11", via: "EDGAR's company search", recheck: true });
    expect(sourceNotes([{ sic: "3673", source: got.source }], [], null)).toContain("The stored list for SIC 3673 is not confirmed yet (to re-check with npm run data:sic-lists).");
  });

  it("says nothing when every list came from EDGAR or the cache", () => {
    expect(sourceNotes([{ sic: "3674", source: { kind: "edgar" } }, { sic: "3670", source: { kind: "cache" } }], [], null)).toEqual([]);
  });
});

describe("a file built from the bulk submissions file covers every code", () => {
  const bulk: SicListsFile = { schema: "footnote.sic-lists.v1", source: "test", sourceLabel: "the SEC's bulk submissions file", coversAllCodes: true, storedOn: "2026-11-14", groups: ["367"], lists: { "3674": { ciks: [1045810], storedOn: "2026-11-14", complete: true } } };

  it("a code absent from it has no company, without asking EDGAR", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    expect(await sicList("3671", far, bulk)).toEqual({ ciks: [], source: { kind: "stored", storedOn: "2026-11-14", via: "the SEC's bulk submissions file" } });
    expect(fetch).not.toHaveBeenCalled();
  });
});
