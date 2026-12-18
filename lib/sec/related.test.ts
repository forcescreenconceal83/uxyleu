// free signals: https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it } from "vitest";
import { nameFamily, relatedCandidates, suggestionQueries, type EntityHit } from "./related";

// Real hits from https://efts.sec.gov/LATEST/search-index?keysTyped=exxon (2026-10-25).
const hit = (cik: number, entity: string): EntityHit => ({ _id: String(cik), _source: { entity } });
const EXXON: EntityHit[] = [
  hit(2115436, "ExxonMobil Holdings Corp (XOM)"),
  hit(34088, "EXXON MOBIL CORP"),
  hit(1226649, "EXXONMOBIL CORP"),
  hit(788903, "EXXON CAPITAL CORP"),
  hit(1926017, "ExxonMobil Renewables LLC"),
  hit(1588840, "PNR Newfield Exxon Joint Venture"),
  hit(1082970, "EXXONMOBIL INVESTMENT MANAGEMENT INC /TX"),
];

describe("related filer for a ticker without a 10-K", () => {
  it("puts the holding company and the operating company in one name family", () => {
    expect(nameFamily("ExxonMobil Holdings Corp")).toBe("exxonmobil");
    expect(nameFamily("EXXON MOBIL CORP")).toBe("exxonmobil");
    expect(nameFamily("ExxonMobil Holdings Corp (XOM)")).toBe("exxonmobil");
    expect(nameFamily("EXXON CAPITAL CORP")).not.toBe("exxonmobil");
  });

  it("queries the name, then the start of its first word", () => {
    expect(suggestionQueries("ExxonMobil Holdings Corp")).toEqual(["exxonmobil", "exxon"]);
  });

  it("offers the same-family entities, not itself nor subsidiaries with other names", () => {
    expect(relatedCandidates("ExxonMobil Holdings Corp", 2115436, EXXON)).toEqual([
      { cik: 34088, name: "EXXON MOBIL CORP" },
      { cik: 1226649, name: "EXXONMOBIL CORP" },
    ]);
  });
});
