import { describe, expect, it } from "vitest";
import type { Ratio } from "../roic/ratios";
import { BASIC_LABEL, type BenchFigures } from "./basic";
import { median, peersHeadline, peersScene, peerTable, twiceNote } from "./scene";

const ok = (value: number): Ratio => ({ ok: true, value });
function fig(cik: number, roic: number, extra: Partial<BenchFigures> = {}): BenchFigures {
  const wacc = 0.09;
  const noaM = 1000;
  return {
    mode: "basic",
    cik,
    name: `Peer ${cik}`,
    ticker: `P${cik}`,
    accession: "a",
    periodEnd: "2014-12-31",
    filingUrl: null,
    factsUrl: "",
    revenueM: 2000,
    netIncomeM: roic * 900,
    nopatM: roic * noaM,
    noaM,
    netDebtM: 0,
    equityM: noaM,
    tieOutM: 0,
    nopatMargin: ok((roic * noaM) / 2000),
    turnover: ok(2),
    roic: ok(roic),
    wacc: ok(wacc),
    spread: ok(roic - wacc),
    economicEarnings: ok((roic - wacc) * noaM),
    calc: { nopatMargin: "", turnover: "", roic: "", wacc: "", spread: "", economicEarnings: "" },
    nm: null,
    notes: [],
    ...extra,
  };
}
const nmFig = (cik: number) => {
  const reason = "does not tie out: NOA and net debt + equity differ by −649.3 M$";
  const n: Ratio = { ok: false, nm: reason };
  return fig(cik, 0.1, { nm: reason, nopatMargin: n, turnover: n, roic: n, wacc: n, spread: n, economicEarnings: n });
};

describe("step-6 table and scene", () => {
  it("median: odd and even counts, none", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([])).toBeNull();
  });

  it("columns: company economic, company basic, peer median, each peer; n/m peers out of the median", () => {
    const eco = fig(1, 0.3, { mode: "economic", name: "NVIDIA" });
    const basic = fig(1, 0.25, { name: "NVIDIA" });
    const peers = [fig(2, 0.1), fig(3, 0.2), nmFig(4), fig(5, 0.05)].map((f) => ({ cik: f.cik, name: f.name, ticker: f.ticker, figures: f }));
    const t = peerTable({ name: "NVIDIA", economic: eco, basic }, peers);
    expect(t.columns.map((c) => c.kind)).toEqual(["economic", "basic", "median", "peer", "peer", "peer", "peer"]);
    expect(t.columns.filter((c) => c.kind === "peer").every((c) => c.sub === BASIC_LABEL)).toBe(true);
    expect(t.medianOf).toBe(3);
    const roic = t.rows.find((r) => r.key === "roic")!;
    expect(roic.cells.map((c) => c.text)).toEqual(["30.0%", "25.0%", "10.0%", "10.0%", "20.0%", "n/m", "5.0%"]);
    expect(t.rows.find((r) => r.key === "turnover")!.cells[0].text).toBe("2.00×");
    expect(t.rows.find((r) => r.key === "economicEarnings")!.cells[0].text).toBe("210.0");
    expect(peersHeadline("NVIDIA", eco, basic, t)).toBe("NVIDIA earns 30.0% on its operating capital, 20.0 points above the peer median of 10.0% (3 peers). Like-for-like (basic, as the peers are computed) its ROIC is 25.0%.");
    expect(twiceNote("NVIDIA", eco, basic)).toContain("move its ROIC from 25.0% (basic) to 30.0% (economic)");
    expect(twiceNote("Starbucks", eco, { ...eco, mode: "basic" })).toContain("Here both give 30.0%: no footnote adjustment changes Starbucks's ROIC in this run.");
  });

  it("a peer still loading or failed: its cells say so; the median uses the others", () => {
    const t = peerTable({ name: "X", economic: null, basic: null }, [
      { cik: 2, name: "A", ticker: "A", figures: null, status: "loading" },
      { cik: 3, name: "B", ticker: null, figures: null, status: "error: EDGAR has no XBRL facts" },
      { cik: 4, name: "C", ticker: "C", figures: fig(4, 0.12) },
    ]);
    const roic = t.rows.find((r) => r.key === "roic")!;
    expect(roic.cells.slice(2).map((c) => c.text)).toEqual(["12.0%", "…", "n/m", "12.0%"]);
    expect(t.columns[4].head).toBe("B");
  });

  it("scene: peers by reported earnings, the company last; its rank on economic earnings; n/m peers counted", () => {
    const eco = fig(1, 0.3, { mode: "economic", name: "NVIDIA", netIncomeM: 631 });
    const peers = [fig(2, 0.1), fig(3, 0.2), nmFig(4)].map((f) => ({ name: f.name, ticker: f.ticker, figures: f }));
    const s = peersScene("NVIDIA", eco, peers);
    expect(s.pairs.map((p) => p.label)).toEqual(["P3", "P2", "P4", "NVIDIA"]);
    expect(s.pairs.at(-1)).toMatchObject({ isCompany: true, reportedM: 631, economicM: 210 });
    expect(s.pairs[2].economicM).toBeNull();
    expect(s.rank).toBe(1);
    expect(s.ranked).toBe(3);
    expect(s.caption).toBe("NVIDIA creates 210.0 M$ of economic value on 631.0 M$ of reported earnings: the highest of 3 on economic earnings.");
    expect(s.note).toContain("1 peer is n/m");
  });
});
