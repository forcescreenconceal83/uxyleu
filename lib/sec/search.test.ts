import { describe, expect, it } from "vitest";
import { ALIASES } from "../../data/companies";
import {
  buildIndex,
  editDistance,
  fiscalYearEndMonth,
  matchRanges,
  normalizeName,
  search,
  type TickerExchangeRow,
} from "./search";

// Real rows from https://www.sec.gov/files/company_tickers_exchange.json
const ROWS: TickerExchangeRow[] = [
  [1045810, "NVIDIA CORP", "NVDA", "Nasdaq"],
  [320193, "Apple Inc.", "AAPL", "Nasdaq"],
  [1652044, "Alphabet Inc.", "GOOGL", "Nasdaq"],
  [1652044, "Alphabet Inc.", "GOOG", "Nasdaq"],
  [789019, "MICROSOFT CORP", "MSFT", "Nasdaq"],
  [1018724, "AMAZON COM INC", "AMZN", "Nasdaq"],
  [1326801, "Meta Platforms, Inc.", "META", "Nasdaq"],
  [2488, "ADVANCED MICRO DEVICES INC", "AMD", "Nasdaq"],
  [723125, "MICRON TECHNOLOGY INC", "MU", "Nasdaq"],
  [827054, "MICROCHIP TECHNOLOGY INC", "MCHP", "Nasdaq"],
  [1309251, "MICROALLIANCE GROUP INC.", "MALG", "OTC"],
  [804328, "QUALCOMM INC/DE", "QCOM", "Nasdaq"],
  [849399, "Gen Digital Inc.", "GEN", "Nasdaq"],
  [1418121, "Apple Hospitality REIT, Inc.", "APLE", "NYSE"],
  [927003, "ADVANCED ENERGY INDUSTRIES INC", "AEIS", "Nasdaq"],
  [2156068, "InoBat B.V.", "INBT", null],
];

const index = buildIndex(ROWS, ALIASES);
const names = (q: string) => search(index, q).map((r) => r.name);

describe("normalizeName", () => {
  it("drops legal suffixes, state codes and punctuation", () => {
    expect(normalizeName("NVIDIA CORP")).toBe("nvidia");
    expect(normalizeName("QUALCOMM INC/DE")).toBe("qualcomm");
    expect(normalizeName("Meta Platforms, Inc.")).toBe("meta platforms");
    expect(normalizeName("AMAZON COM INC")).toBe("amazon com");
    expect(normalizeName("TAIWAN SEMICONDUCTOR MANUFACTURING CO LTD")).toBe("taiwan semiconductor manufacturing");
  });
  it("keeps a name that is only a suffix word", () => {
    expect(normalizeName("Group")).toBe("group");
  });
});

describe("share-class merge", () => {
  it("merges tickers that share a CIK, in file order", () => {
    const alphabet = index.filter((e) => e.cik === 1652044);
    expect(alphabet).toHaveLength(1);
    expect(alphabet[0].tickers).toEqual(["GOOGL", "GOOG"]);
  });
  it("returns one result per company and reports the ticker that matched", () => {
    const res = search(index, "GOOG");
    expect(res.filter((r) => r.cik === 1652044)).toHaveLength(1);
    expect(res[0]).toMatchObject({ name: "Alphabet Inc.", ticker: "GOOG", tickers: ["GOOGL", "GOOG"] });
  });
  it("fills a missing exchange from another row of the same CIK", () => {
    const merged = buildIndex([
      [1, "X Corp", "XA", null],
      [1, "X Corp", "XB", "NYSE"],
    ]);
    expect(merged[0].exchange).toBe("NYSE");
  });
});

describe("search ranking", () => {
  it("puts an exact ticker first", () => {
    expect(search(index, "amd")[0].ticker).toBe("AMD");
    expect(search(index, "MU")[0].name).toBe("MICRON TECHNOLOGY INC");
  });
  it("ranks ticker prefixes above name matches, shorter tickers first", () => {
    const res = search(index, "AM");
    expect(res.slice(0, 2).map((r) => r.ticker)).toEqual(["AMD", "AMZN"]);
  });
  it("matches names without their legal suffix, case-insensitively", () => {
    expect(names("nvidia")[0]).toBe("NVIDIA CORP");
    expect(names("Qualcomm")[0]).toBe("QUALCOMM INC/DE");
  });
  it("ranks name prefix above name contains, then the shorter name", () => {
    expect(names("apple").slice(0, 2)).toEqual(["Apple Inc.", "Apple Hospitality REIT, Inc."]);
    const micro = names("micro");
    expect(micro.indexOf("MICROSOFT CORP")).toBeLessThan(micro.indexOf("ADVANCED MICRO DEVICES INC"));
  });
  it("puts Nasdaq / NYSE listings before OTC on ties", () => {
    const micro = names("micro");
    expect(micro.indexOf("MICROALLIANCE GROUP INC.")).toBeGreaterThan(micro.indexOf("MICROCHIP TECHNOLOGY INC"));
  });
  it("tolerates small typos", () => {
    expect(names("nvdia")[0]).toBe("NVIDIA CORP");
    expect(names("microsft")[0]).toBe("MICROSOFT CORP");
    expect(names("qualcom")[0]).toBe("QUALCOMM INC/DE");
  });
  it("finds companies by former names and brands (aliases)", () => {
    expect(names("google")[0]).toBe("Alphabet Inc.");
    expect(names("alphabet")[0]).toBe("Alphabet Inc.");
    expect(names("symantec")[0]).toBe("Gen Digital Inc.");
    expect(names("facebook")[0]).toBe("Meta Platforms, Inc.");
  });
  it("returns at most 8 results, and nothing for blank input", () => {
    expect(search(index, "a").length).toBeLessThanOrEqual(8);
    expect(search(index, "   ")).toEqual([]);
  });
});

describe("editDistance", () => {
  it("counts an adjacent swap as one edit", () => {
    expect(editDistance("nvdia", "nvidia")).toBe(1);
    expect(editDistance("intle", "intel")).toBe(1);
    expect(editDistance("abc", "abc")).toBe(0);
  });
});

describe("matchRanges", () => {
  it("prefers a word start", () => {
    expect(matchRanges("ADVANCED MICRO DEVICES INC", "micro")).toEqual([[9, 14]]);
    expect(matchRanges("NVIDIA CORP", "nvi")).toEqual([[0, 3]]);
  });
  it("is empty when the text does not contain the query", () => {
    expect(matchRanges("Alphabet Inc.", "google")).toEqual([]);
  });
});

describe("fiscalYearEndMonth", () => {
  it("reads SEC's MMDD", () => {
    expect(fiscalYearEndMonth("0131")).toBe("January");
    expect(fiscalYearEndMonth("0328")).toBe("March");
    expect(fiscalYearEndMonth("1231")).toBe("December");
  });
  it("is null when missing or malformed", () => {
    expect(fiscalYearEndMonth(undefined)).toBeNull();
    expect(fiscalYearEndMonth("1301")).toBeNull();
  });
});
