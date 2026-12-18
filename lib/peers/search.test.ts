// free signals: https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it } from "vitest";
import { enterAction, suggestionBlock, wrapIndex } from "./search";

const NVDA = { cik: 1045810, ticker: "NVDA", tickers: ["NVDA"], name: "NVIDIA CORP" };
const INTC = { cik: 50863, ticker: "INTC", tickers: ["INTC"], name: "INTEL CORP" };
const AMD = { cik: 2488, ticker: "AMD", tickers: ["AMD"], name: "ADVANCED MICRO DEVICES INC" };
const listed = new Set([AMD.cik]);
const block = (s: { cik: number }) => suggestionBlock(s, listed, NVDA.cik);

describe("suggestionBlock", () => {
  it("greys out the run's own company and the listed peers", () => {
    expect(suggestionBlock(NVDA, listed, NVDA.cik)).toBe("the company analysed");
    expect(suggestionBlock(AMD, listed, NVDA.cik)).toBe("already in the list");
    expect(suggestionBlock(INTC, listed, NVDA.cik)).toBeNull();
  });

  it("names the peer being replaced, although it is in the list", () => {
    expect(suggestionBlock(AMD, listed, NVDA.cik, AMD.cik)).toBe("being replaced");
    expect(suggestionBlock(INTC, listed, NVDA.cik, AMD.cik)).toBeNull();
  });
});

describe("wrapIndex", () => {
  it("wraps at both ends", () => {
    expect(wrapIndex(2, 1, 3)).toBe(0);
    expect(wrapIndex(0, -1, 3)).toBe(2);
    expect(wrapIndex(1, 1, 3)).toBe(2);
  });

  it("starts from nothing highlighted", () => {
    expect(wrapIndex(-1, 1, 3)).toBe(0);
    expect(wrapIndex(-1, -1, 3)).toBe(2);
  });

  it("has nothing to highlight in an empty list", () => {
    expect(wrapIndex(0, 1, 0)).toBe(-1);
  });
});

describe("enterAction", () => {
  const results = [INTC, NVDA, AMD];

  it("picks the highlighted suggestion", () => {
    expect(enterAction("int", results, 0, block)).toEqual({ kind: "pick", s: INTC });
  });

  it("does not pick a greyed-out highlighted suggestion", () => {
    expect(enterAction("n", results, 1, block)).toEqual({ kind: "blocked", why: "the company analysed", s: NVDA });
  });

  it("picks the exact ticker when nothing is highlighted", () => {
    expect(enterAction("intc", results, -1, block)).toEqual({ kind: "pick", s: INTC });
    expect(enterAction("amd", results, -1, block)).toEqual({ kind: "blocked", why: "already in the list", s: AMD });
  });

  it("falls back to the text as a ticker (before suggestions arrive, or no exact match)", () => {
    expect(enterAction(" intc ", [], -1, block)).toEqual({ kind: "ticker", ticker: "INTC" });
    expect(enterAction("micro", [AMD], -1, block)).toEqual({ kind: "ticker", ticker: "MICRO" });
  });

  it("does nothing on an empty query", () => {
    expect(enterAction("  ", results, 0, block)).toEqual({ kind: "none" });
  });
});
