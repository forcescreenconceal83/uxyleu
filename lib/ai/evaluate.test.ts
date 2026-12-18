// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it } from "vitest";
import { referenceFor } from "../reference";
import { REFERENCE_ITEMS } from "../reference/nvda-fy2015";
import { SYMC_REFERENCE_ITEMS } from "../reference/symc-fy2015";
import { compareWithReference } from "./evaluate";
import type { ExtractedItem } from "./verify";

const item = (id: string, amountM: number, page: string, status: ExtractedItem["status"] = "ai"): ExtractedItem => ({
  id,
  label: id,
  category: "other",
  amountAsPrinted: String(amountM),
  unit: "millions",
  amountM,
  negative: false,
  conversion: null,
  sourceType: "sentence",
  quote: "",
  blockIndex: 0,
  sectionId: null,
  sectionTitle: null,
  page,
  confidence: 1,
  rationale: "",
  status,
  flags: [],
  alsoFound: [],
  provider: "gemini",
  model: "m",
  promptVersion: "extract.v1",
  chunkTokens: 60000,
});

describe("compareWithReference", () => {
  it("reports found / missed / extra, counting amount and source agreement separately", () => {
    const items = [item("a", 59.4, "29"), item("b", 32.4, "34"), item("c", 16.549, "51"), item("d", 47.3, "76")];
    const r = compareWithReference(items, REFERENCE_ITEMS);
    expect(r.found.map((f) => [f.reference.id, f.item.id, f.sourceAgree])).toEqual([
      ["inv-sold", "b", false],
      ["inv-provisions", "a", true],
      ["gain-sale", "c", true],
    ]);
    expect(r.missed.map((m) => m.id)).toEqual(["acq-costs", "leases"]);
    expect(r.extra.map((e) => e.id)).toEqual(["d"]);
    expect(r.summary).toEqual({ references: 5, amountAgreement: 3, sourceAgreement: 2, missed: 2, extra: 1 });
  });

  it("describes a match from a different source (the lease case)", () => {
    const lease = { ...item("l", 241.311, "40"), sectionId: "item-7" };
    const [f] = compareWithReference([lease], REFERENCE_ITEMS).found;
    expect(f).toMatchObject({ sourceAgree: false, refSourceAlsoListed: false, aiSource: "MD&A p.40", refSource: "Note 12 p.76" });
    expect(f.verdict).toBe("found · different source (MD&A p.40 vs Note 12 p.76)");
  });

  it("notes when the reference source is listed as “also on”", () => {
    const lease = { ...item("l", 241.311, "40"), sectionId: "item-7", alsoFound: [{ page: "76", sectionId: "note-12" }] };
    const [f] = compareWithReference([lease], REFERENCE_ITEMS).found;
    expect(f.refSourceAlsoListed).toBe(true);
    expect(f.verdict).toMatch(/reference source listed as “also on”$/);
    const primaryNote = { ...item("n", 241.311, "76"), sectionId: "note-12", alsoFound: [{ page: "40", sectionId: "item-7" }] };
    expect(compareWithReference([primaryNote], REFERENCE_ITEMS).found[0].verdict).toBe("found · same source");
  });

  it("ignores rejected items and items without an amount", () => {
    const r = compareWithReference([item("a", 59.4, "29", "rejected"), { ...item("b", 0, "29"), amountM: null }], REFERENCE_ITEMS);
    expect(r.found).toHaveLength(0);
    expect(r.extra).toHaveLength(0);
  });
});

describe("Symantec FY2015 reference set", () => {
  it("counts the detailing Note page as the same source as the statement line", () => {
    const r = compareWithReference([item("stmt", 252, "48"), item("note", 442, "63")], SYMC_REFERENCE_ITEMS);
    expect(r.summary).toMatchObject({ references: 2, amountAgreement: 2, sourceAgreement: 2, missed: 0, extra: 0 });
    const viaNote = compareWithReference([item("n6", 252, "62")], SYMC_REFERENCE_ITEMS);
    expect(viaNote.found[0]).toMatchObject({ sourceAgree: true, verdict: "found · same source" });
    expect(viaNote.missed.map((m) => m.id)).toEqual(["symc-leases"]);
  });

  it("scores items outside the reference (e.g. litigation) as extra to review, not as matches", () => {
    const r = compareWithReference([item("restr", 252, "48"), item("lit", 30, "70"), item("lease", 441, "63")], SYMC_REFERENCE_ITEMS);
    // 441 (net of sublease income) is within neither tolerance: the gross 442 is the reference.
    expect(r.extra.map((e) => e.id)).toEqual(["lit", "lease"]);
    expect(r.missed.map((m) => m.id)).toEqual(["symc-leases"]);
  });

  it("is found by accession", () => {
    expect(referenceFor("0000849399-15-000007")?.items).toBe(SYMC_REFERENCE_ITEMS);
    expect(referenceFor("0001045810-15-000036")?.items).toBe(REFERENCE_ITEMS);
    expect(referenceFor("0000000000-00-000000")).toBeNull();
  });
});
