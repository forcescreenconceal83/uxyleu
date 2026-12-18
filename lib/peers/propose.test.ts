// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it } from "vitest";
import nvdaInputs from "../../test/fixtures/peers/nvda-fy2015-proposal.json";
import sbuxInputs from "../../test/fixtures/peers/sbux-fy2024-proposal.json";
import type { TenKFiling } from "../sec/parse";
import { enoughInSic, frameYear, groupCodes, MAX_PEERS, MIN_PEERS, pickPeers, proposal, qualify, rankCandidates, tenKFor, type Filer, type FrameRow, type RunInfo } from "./propose";

const run: RunInfo = { cik: 1, name: "Acme", sic: "3674", sicDescription: "Semiconductors & Related Devices", periodEnd: "2015-01-25", revenueM: 1000 };

const frame = (cik: number, revenueM: number, extra: Partial<FrameRow> = {}): FrameRow => ({ accn: `000000000${cik}-15-000001`.slice(-20), cik, entityName: `Co ${cik}`, end: "2014-12-31", val: revenueM * 1e6, tag: "Revenues", ...extra });
const tenK = (reportDate: string, extra: Partial<TenKFiling> = {}): TenKFiling => ({ form: "10-K", accessionNumber: `0000000000-${reportDate.slice(2, 4)}-000001`, filingDate: reportDate, reportDate, primaryDocument: "a.htm", isAmendment: false, url: "", ...extra });
const filer = (cik: number, extra: Partial<Filer> = {}): Filer => ({ cik, name: `Company ${cik}`, ticker: `C${cik}`, sic: "3674", sicDescription: "Semiconductors & Related Devices", tenKs: [tenK("2014-12-31")], ...extra });
const filersFor = (ciks: number[], extra: Record<number, Partial<Filer>> = {}) => Object.fromEntries(ciks.map((c) => [c, filer(c, extra[c])]));

describe("peer proposal rules", () => {
  it("frame year: the calendar year holding most of the fiscal year", () => {
    expect(frameYear("2015-01-25")).toBe(2014);
    expect(frameYear("2024-09-29")).toBe(2024);
    expect(groupCodes("5810")).toEqual(["5810", "5811", "5812", "5813", "5814", "5815", "5816", "5817", "5818", "5819"]);
  });

  it("same SIC code, the company itself left out, ranked by closeness in revenue (ratio scale)", () => {
    const ranked = rankCandidates(run, [{ sic: "3674", ciks: [1, 2, 3, 4, 5] }], [frame(1, 1000), frame(2, 400), frame(3, 2000), frame(4, 900), frame(5, 3000), frame(9, 1000)]);
    // 900 (0.9×), 2000 (2×) and 400 (0.4× = 1/2.5) before 3000 (3×); CIK 9 is not in the SIC list.
    expect(ranked.map((c) => c.cik)).toEqual([4, 3, 2, 5]);
    expect(ranked[0]).toMatchObject({ match: "sic4", revenueM: 900, ratio: 0.9 });
  });

  it("revenue: the preferred tag, a positive figure, a period ending within 12 months", () => {
    const ranked = rankCandidates(run, [{ sic: "3674", ciks: [2, 3, 4] }], [
      frame(2, 700, { tag: "SalesRevenueNet" }),
      frame(2, 800, { tag: "Revenues" }),
      frame(3, 0),
      frame(4, 900, { end: "2013-06-30" }),
    ]);
    expect(ranked.map((c) => [c.cik, c.revenueM, c.revenueTag])).toEqual([[2, 800, "Revenues"]]);
  });

  it("the run's own code wins over a group code; group candidates are tagged sic3", () => {
    const ranked = rankCandidates({ ...run, sic: "5810" }, [{ sic: "5810", ciks: [2] }, { sic: "5812", ciks: [2, 3] }], [frame(2, 900), frame(3, 1100)]);
    expect(ranked.map((c) => [c.cik, c.sic, c.match])).toEqual([[3, "5812", "sic3"], [2, "5810", "sic4"]]); // 1.1× is closer than 0.9×
  });

  it("fiscal year: the 10-K closest to the run's year-end within 12 months, the original over an amendment", () => {
    const f = filer(2, { tenKs: [tenK("2016-12-31"), tenK("2014-12-31", { accessionNumber: "A", isAmendment: true, form: "10-K/A" }), tenK("2014-12-31", { accessionNumber: "O" }), tenK("2013-12-31")] });
    expect(tenKFor(f, "2015-01-25")?.accessionNumber).toBe("O");
    expect(tenKFor(filer(3, { tenKs: [tenK("2016-03-31")] }), "2015-01-25")).toBeNull(); // 14 months later
    expect(tenKFor(filer(4, { tenKs: [tenK("2014-02-28")] }), "2015-01-25")?.reportDate).toBe("2014-02-28"); // 11 months before
  });

  it("exclusions: no 10-K in the window (a 20-F filer), SPACs, banks, insurers, REITs, twin registrants", () => {
    const ciks = [2, 3, 4, 5, 6, 7, 8];
    const ranked = rankCandidates(run, [{ sic: "3674", ciks }], [frame(2, 1000), frame(3, 990), frame(4, 980), frame(5, 970), frame(6, 960), frame(7, 1000), frame(8, 950)]);
    const filers = filersFor(ciks, { 3: { tenKs: [] }, 4: { sic: "6770" }, 5: { sic: "6022" }, 6: { sic: "6798" }, 7: { name: "Twin Cayman L.P." } });
    const { ok, rejected } = qualify(run, ranked, filers);
    expect(ok.map((p) => p.cik)).toEqual([2, 8]);
    expect(Object.fromEntries(rejected.map((r) => [r.cik, r.reason.split(":")[0]]))).toEqual({
      3: "No 10-K for a fiscal year ending within 12 months of 2015-01-25 (a foreign filer, or not yet listed)",
      4: "Blank check (SPAC)",
      5: "Bank / insurer",
      6: "REIT",
      7: "Same revenue and year-end as Company 2",
    });
  });

  it("size: the closest 5, then up to 8 within 0.2×–5× of the run's revenue", () => {
    const sizes = [1000, 1100, 900, 1300, 700, 150, 4000, 4500, 4800, 4900];
    const ciks = sizes.map((_, i) => i + 2);
    const ranked = rankCandidates(run, [{ sic: "3674", ciks }], sizes.map((s, i) => frame(i + 2, s)));
    const { ok } = qualify(run, ranked, filersFor(ciks));
    const { peers, bench } = pickPeers(ok);
    expect(peers.length).toBe(MAX_PEERS);
    expect(peers.every((p) => p.ratio >= 0.2 && p.ratio <= 5)).toBe(true);
    expect(bench.map((p) => p.revenueM)).toEqual([4900, 150]);
    // Fewer than 5 in the band: the closest 5 are still proposed, and the group is widened.
    const few = ok.filter((p) => p.revenueM < 200 || p.revenueM > 4400).slice(0, 4);
    expect(enoughInSic(few)).toBe(false);
    expect(pickPeers(few).peers.length).toBe(4);
    expect(MIN_PEERS).toBe(5);
  });

  it("why proposed: SIC (only), revenue and fiscal year, in words", () => {
    const ranked = rankCandidates(run, [{ sic: "3674", ciks: [2] }], [frame(2, 500)]);
    const p = proposal(run, "sic4", ranked, filersFor([2])).peers[0];
    expect(p.why[0]).toBe("Same SIC code as Acme: 3674 (Semiconductors & Related Devices). Matched on the SIC code only: check that the business is comparable.");
    expect(p.why[1]).toMatch(/^Revenue 500\.0 M\$ for the year ended 2014-12-31: 50% of Acme's 1,000\.0 M\$ \(XBRL Revenues, /);
    expect(p.why[2]).toMatch(/^Files a 10-K for the fiscal year ended 2014-12-31 \(.+\), 1 months from Acme's \(2015-01-25\)\.$/);
  });
});

type Inputs = { run: RunInfo; lists: { sic: string; ciks: number[] }[]; frames: FrameRow[]; filers: Record<string, Filer>; group: "sic4" | "sic3" };
const replay = (i: Inputs) => proposal(i.run, i.group, rankCandidates(i.run, i.lists, i.frames), i.filers as unknown as Record<number, Filer>);

describe("real proposals (recorded SEC inputs)", () => {
  it("NVIDIA FY2015: SIC 3674, eight semiconductor filers closest in revenue, First Solar matched on the SIC code only", () => {
    const p = replay(nvdaInputs as unknown as Inputs);
    expect(p.group).toBe("sic4");
    expect(p.peers.map((x) => x.name)).toEqual([
      "Freescale Semiconductor, Ltd.",
      "Avago Technologies LTD",
      "ADVANCED MICRO DEVICES INC",
      "MARVELL TECHNOLOGY GROUP LTD",
      "FIRST SOLAR, INC.",
      "ON SEMICONDUCTOR CORP",
      "AMKOR TECHNOLOGY, INC.",
      "SUNPOWER CORP",
    ]);
    const fslr = p.peers.find((x) => x.ticker === "FSLR")!;
    expect(fslr.why[0]).toContain("Matched on the SIC code only");
    expect(fslr.filing).toMatchObject({ accession: "0001274494-15-000006", reportDate: "2014-12-31" });
    // A 20-F filer (NXP) and a later registrant with Avago's figures are left out, with the reason.
    expect(p.rejected.map((r) => r.name)).toEqual(expect.arrayContaining(["NXP Semiconductors N.V.", "Broadcom Cayman L.P."]));
  });

  it("Starbucks FY2024: too few comparable in SIC 5810, widened to 581x (eating places)", () => {
    const p = replay(sbuxInputs as unknown as Inputs);
    expect(p.group).toBe("sic3");
    expect(p.peers.map((x) => x.ticker)).toEqual(["MCD", "ARMK", "DRI", "CMG", "YUMC", "QSR", "YUM"]);
    expect(p.peers.every((x) => x.ratio >= 0.2 && x.ratio <= 5)).toBe(true);
    expect(p.peers.find((x) => x.ticker === "MCD")!.why[0]).toMatch(/^Same industry group 581x as STARBUCKS CORP \(SIC 5810\): its code is 5812/);
    expect(p.notes[0]).toContain("the industry group 581x was added");
    // Luckin files a 20-F; the RBI partnership has the same figures as the listed company.
    expect(p.rejected.map((r) => r.name)).toEqual(expect.arrayContaining(["Luckin Coffee Inc.", "Restaurant Brands International Limited Partnership"]));
  });
});
