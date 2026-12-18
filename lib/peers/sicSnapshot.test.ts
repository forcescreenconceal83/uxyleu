// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it } from "vitest";
import { SIC_LISTS, sourceLabelOf, storedSicList, type SicListsFile } from "./sicSnapshot";

describe("data/peers/sic-lists.json", () => {
  it("is well formed: 4-digit codes, sorted unique CIKs, a retrieval date", () => {
    expect(SIC_LISTS.schema).toBe("footnote.sic-lists.v1");
    for (const [sic, l] of Object.entries(SIC_LISTS.lists)) {
      expect(sic).toMatch(/^\d{4}$/);
      expect(l.storedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      if (l.pages !== undefined) expect(l.pages).toBeGreaterThanOrEqual(1);
      expect(l.ciks.every((c) => Number.isInteger(c) && c > 0)).toBe(true);
      expect([...l.ciks].sort((a, b) => a - b)).toEqual(l.ciks);
      expect(new Set(l.ciks).size).toBe(l.ciks.length);
    }
  });

  it("an empty list is never trusted as such: it is marked to re-check", () => {
    for (const [sic, l] of Object.entries(SIC_LISTS.lists)) if (l.ciks.length === 0) expect({ sic, recheck: l.recheck }).toEqual({ sic, recheck: true });
  });

  it("every 3-digit group it names has all its codes answered (stored, or none when the file covers every code)", () => {
    for (const g of SIC_LISTS.groups) for (let d = 0; d < 10; d++) expect(storedSicList(`${g}${d}`)).not.toBeNull();
  });

  it("holds NVIDIA's code with NVIDIA in it, and the demo companies' groups", () => {
    expect(storedSicList("3674")!.ciks).toContain(1045810);
    for (const g of ["357", "367", "581", "734", "737"]) expect(SIC_LISTS.groups).toContain(g);
  });
});

describe("storedSicList", () => {
  const byCode: SicListsFile = { schema: "footnote.sic-lists.v1", source: "t", groups: [], lists: { "3674": { ciks: [1], storedOn: "2026-11-11", pages: 6, complete: true } } };
  const bulk: SicListsFile = { ...byCode, sourceLabel: "the SEC's bulk submissions file", coversAllCodes: true, storedOn: "2026-11-14" };

  it("a file read code by code does not answer for a code it lacks", () => {
    expect(storedSicList("9999", byCode)).toBeNull();
    expect(sourceLabelOf(byCode)).toBe("EDGAR's company search");
  });

  it("a file built from the bulk file answers every code (none when absent)", () => {
    expect(storedSicList("9999", bulk)).toEqual({ ciks: [], storedOn: "2026-11-14", complete: true });
    expect(storedSicList("3674", bulk)!.ciks).toEqual([1]);
    expect(sourceLabelOf(bulk)).toBe("the SEC's bulk submissions file");
  });
});
