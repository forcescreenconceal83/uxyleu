// free signals: https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it } from "vitest";
import { parseFiling } from "../filing/document";
import { estimateTokens, hash, isUnrecognised, planChunks, renderChunk, splitChunk, validateRanges } from "./chunks";
import { blockWith, fixtureDoc } from "./fixture";

const doc = fixtureDoc();

describe("planChunks", () => {
  it("sends only MD&A, the cash flow statement and the Notes", () => {
    const chunks = planChunks(doc);
    expect(chunks.flatMap((c) => c.sectionIds)).toEqual(["item-7", "stmt-cash-flows", "note-12", "note-16"]);
    const text = renderChunk(doc, chunks.flatMap((c) => c.ranges));
    expect(text).not.toContain("Rates."); // Item 7A
    expect(text).not.toContain("Management’s Discussion |"); // table of contents
  });

  it("packs whole sections into one call when they fit", () => {
    expect(planChunks(doc, 60000)).toHaveLength(1);
  });

  it("respects the budget, starting a new call per section when needed", () => {
    const chunks = planChunks(doc, 120);
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) {
      // A single over-budget block may stand alone; otherwise the budget holds.
      if (c.ranges.length > 1 || c.ranges[0].end - c.ranges[0].start > 1) expect(c.estTokens).toBeLessThanOrEqual(120);
    }
  });

  it("splits an oversize section at block boundaries", () => {
    const html =
      "<div><b>Item 7. Management’s Discussion</b></div>" + Array.from({ length: 40 }, (_, k) => `<div>Paragraph ${k} ${"x".repeat(200)}</div>`).join("");
    const big = parseFiling(html);
    const chunks = planChunks(big, 600);
    expect(chunks.length).toBeGreaterThan(3);
    expect(new Set(chunks.flatMap((c) => c.sectionIds))).toEqual(new Set(["item-7"]));
    const covered = chunks.flatMap((c) => c.ranges).sort((a, b) => a.start - b.start);
    for (let k = 1; k < covered.length; k++) expect(covered[k].start).toBe(covered[k - 1].end);
  });

  it("gives stable ids that encode the chunk size", () => {
    expect(planChunks(doc).map((c) => c.id)).toEqual(planChunks(doc).map((c) => c.id));
    expect(planChunks(doc, 15000)[0].id).toMatch(/^k15-/);
    expect(hash("abc")).toBe(hash("abc"));
    expect(hash("abc")).not.toBe(hash("abd"));
  });

  it("tags each block line with its id and printed page", () => {
    const text = renderChunk(doc, planChunks(doc)[0].ranges);
    expect(text).toContain(`[b${blockWith(doc, "inventory provisions")} · p.29] Charges to cost of sales`);
    expect(text).toContain("· p.51 · table] Net gain on sale and disposal of long-lived assets and investments | (16,549) | (8,140) | —");
    expect(estimateTokens("abcd")).toBe(1);
  });
});

describe("splitChunk", () => {
  it("splits between sections first", () => {
    const [chunk] = planChunks(doc);
    const halves = splitChunk(doc, chunk, 60000)!;
    expect(halves).toHaveLength(2);
    expect([...halves[0].ranges, ...halves[1].ranges]).toEqual(chunk.ranges);
  });

  it("splits a single section at a block boundary, and gives up on one block", () => {
    const one = planChunks(doc, 60000).map((c) => ({ ...c, ranges: [c.ranges[0]] }))[0];
    const halves = splitChunk(doc, one, 60000)!;
    expect(halves[0].ranges[0].end).toBe(halves[1].ranges[0].start);
    expect(splitChunk(doc, { ...one, ranges: [{ start: 3, end: 4 }] }, 60000)).toBeNull();
  });
});

describe("validateRanges", () => {
  it("accepts planned ranges and rejects anything outside the extract sections", () => {
    expect(validateRanges(doc, planChunks(doc)[0].ranges)).toBeNull();
    expect(validateRanges(doc, [{ start: 0, end: 1 }])).toMatch(/outside/);
    expect(validateRanges(doc, [{ start: 5, end: 2 }])).toMatch(/invalid/);
    expect(validateRanges(doc, [])).toMatch(/1 to 60/);
  });
});

describe("a filing whose structure was not recognised", () => {
  const body = "<div>" + "Revenue grew and margins improved. ".repeat(20) + "</div>";
  const unknown = parseFiling(`${body}<div>1</div><hr style="page-break-after:always">${body}<div>2</div>`);

  it("is never planned without the analyst's confirmation", () => {
    expect(isUnrecognised(unknown)).toBe(true);
    expect(planChunks(unknown)).toEqual([]);
  });

  it("is read whole once confirmed", () => {
    const chunks = planChunks(unknown, 60000, { full: true });
    expect(chunks.flatMap((c) => c.sectionIds)).toEqual(["full"]);
    expect(validateRanges(unknown, chunks[0].ranges)).toBeNull();
  });

  it("does not change a recognised filing", () => {
    expect(isUnrecognised(doc)).toBe(false);
    expect(planChunks(doc, 60000, { full: true })).toEqual(planChunks(doc, 60000));
  });
});
