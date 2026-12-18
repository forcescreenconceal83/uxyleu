// free signals: https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it } from "vitest";
import { checksRun } from "../../test/checksRuns";
import { analystRun } from "../../test/demoRuns";
import { ratingOf } from "../../test/ratingRuns";
import { settleInventory } from "../../test/roicRuns";
import nvdaRun from "../../test/fixtures/demo-runs-v4/nvda-fy2015.json";
import { checksState, confirmCheckEntry } from "../checks/decisions";
import { runChecks, summarize } from "../checks/runChecks";
import type { JournalEntry } from "../journal";
import { assumptionBoxes } from "../reformulate/boxes";
import { roicBoxes, waccTable } from "../roic/scene";
import { confidenceFor, confidenceInput } from "./confidence";
import { neutralBandEntry, reportState, signOffEntry, signOffStatus } from "./decisions";
import { buildReport, decidedBy, documentUrl, missingSources, REPORT_FOOTER, type ReportInput } from "./model";
import { DISCLAIMER, ratingFor } from "./rating";

const t0 = new Date("2026-10-27T12:00:00Z");
const confirmed = (): JournalEntry[] =>
  (["4-reformulate", "5-roic", "7-checks"] as const).map((tool, i) => ({ id: `c${i}`, at: new Date(t0.getTime() + i * 1000).toISOString(), tool, itemId: `step-${tool[0]}`, itemLabel: `Step ${tool[0]}`, aiProposal: null, decision: "confirm_step", reason: null, newAmountM: null, provider: "", model: "", promptVersion: "", chunkTokens: 0 }));

/** NVIDIA FY2015 as the desk holds it once steps 4, 5 and 7 are confirmed (inventory provisions, 59.4 M$, added back). */
function nvdaReport(extra: { journal?: JournalEntry[]; peers?: ReportInput["peers"] } = {}) {
  const n = ratingOf("NVDA");
  const run = settleInventory(analystRun(nvdaRun));
  const ci = checksRun("nvda-fy2015");
  const checks = runChecks({ ...ci, roic: { ratios: n.ratios, wacc: n.wacc, open: [], highRoic: null } });
  const warn = checks.find((c) => c.status === "warn")!;
  const decided = confirmCheckEntry([], warn, { reason: "Large moves explained by the year's growth", now: t0, checks });
  const journal = [...run.journal, decided, ...confirmed(), ...(extra.journal ?? [])];
  const cs = checksState(journal, checks);
  const rep = reportState(journal);
  const rating = ratingFor(n.input, { neutralBand: rep.neutralBand });
  const confidence = confidenceFor(confidenceInput({ reviews: [], journal, checkRows: cs.rows, provisionalTax: null, rating }));
  const input: ReportInput = {
    filing: { company: "NVIDIA CORP", ticker: "NVDA", cik: "1045810", accession: "0001045810-15-000036", doc: "nvda-2015x10k.htm", fiscalYear: "FY2015", periodEnd: n.facts.periodEnd },
    r: n.r,
    headline: "NVIDIA's business earned 700.0 M$ after tax.",
    items: run.items,
    journal,
    ratios: n.ratios,
    wacc: n.wacc,
    ee: n.ee,
    waccRows: waccTable(n.wacc, n.state.assumptions, n.d, n.state.edited, {}),
    roicMeta: n.d.meta,
    boxes4: assumptionBoxes(n.r, n.state.assumptions as never, null, new Set(), {}),
    boxes5: roicBoxes(n.wacc, n.state.assumptions, n.d, n.state.edited, {}, n.ratios.economic.current),
    checks: cs,
    checkSummary: summarize(checks).text,
    rating,
    confidence,
    report: rep,
    signOff: signOffStatus(journal),
    peers: extra.peers,
    now: t0,
  };
  return { input, model: buildReport(input), journal, n };
}

describe("the report model (NVIDIA FY2015)", () => {
  it("every figure has a source", () => {
    expect(missingSources(nvdaReport().model)).toEqual([]);
  });

  it("missingSources finds a figure without one", () => {
    const { model } = nvdaReport();
    model.summary.figures[0].economic.source = { kind: "step", step: "4", label: "", url: "" };
    expect(missingSources(model)).toEqual(["report.summary.figures[0].economic: “" + model.summary.figures[0].economic.text + "”"]);
  });

  it("the adjustments carry the exact quote, the page and the 10-K on EDGAR, and who decided each item", () => {
    const { model } = nvdaReport();
    const items = model.adjustments.rows.filter((r) => r.kind === "item");
    expect(items.length).toBeGreaterThan(0);
    for (const r of items) {
      expect(r.quote, r.label).toBeTruthy();
      expect(r.reported!.source).toMatchObject({ kind: "page", url: documentUrl(model.filing) });
      expect(r.decidedBy).toMatch(/^AI proposal: .+ \(prompt .+\)\. Analyst: extraction (accepted|carried over)/);
    }
    // The inventory provisions are added back: 59.4 M$.
    const inv = items.find((r) => /inventory provisions/i.test(r.label))!;
    expect(inv.adjustment!.text).toBe("+59.4");
    expect(inv.decidedBy).toContain("Distorts gross margin");
    expect(model.filing.documentUrl).toBe("https://www.sec.gov/Archives/edgar/data/1045810/000104581015000036/nvda-2015x10k.htm");
    expect(model.filing.filingUrl).toBe("https://www.sec.gov/Archives/edgar/data/1045810/000104581015000036/0001045810-15-000036-index.htm");
    // Reported operating income comes from its XBRL tag.
    const oi = model.adjustments.rows.find((r) => r.id === "oi")!;
    expect(oi.reported!.source).toMatchObject({ kind: "xbrl", tag: "OperatingIncomeLoss", url: "https://data.sec.gov/api/xbrl/companyconcept/CIK0001045810/us-gaap/OperatingIncomeLoss.json" });
  });

  it("the cost of capital names its published sources and dates", () => {
    const { model } = nvdaReport();
    const by = (label: string) => model.returns.wacc.find((r) => r.label.startsWith(label))!.value.source;
    expect(by("Risk-free")).toMatchObject({ kind: "external", url: "https://fred.stlouisfed.org/series/DGS10" });
    expect(by("Risk-free").label).toMatch(/^FRED DGS10.*, \d{1,2} \w{3} 20\d\d$/);
    expect(by("Equity risk premium")).toMatchObject({ kind: "external", label: expect.stringMatching(/^Damodaran, /) });
    expect(by("WACC")).toMatchObject({ kind: "step", step: "5" });
    expect(model.returns.ratios.find((r) => r.label.startsWith("ROIC"))!.economic.text).toMatch(/%$/);
  });

  it("checks: each warning with its decision; assumptions of steps 4, 5 and 8; the full journal", () => {
    const { model, journal } = nvdaReport();
    expect(model.checks.rows.map((r) => r.decision)).toEqual(["Checked, acceptable: “Large moves explained by the year's growth”"]);
    const eight = model.assumptions.filter((a) => a.step === "8");
    expect(eight.map((a) => [a.name, a.pill])).toEqual([
      ["Rating rule — neutral band u", "economic-earnings rating practice"],
      ["ROIC universe", "SEC XBRL frames"],
    ]);
    expect(eight[0].value.text).toBe("± 2 pts");
    expect(eight[1].value.text).toMatch(/^US companies, reported basis \(SEC XBRL frames, CY2014, n = [\d,]+\)$/);
    expect(eight[1].value.source).toMatchObject({ kind: "external", url: "https://data.sec.gov/api/xbrl/frames/us-gaap/OperatingIncomeLoss/USD/CY2014.json" });
    expect(model.assumptions.some((a) => a.step === "4")).toBe(true);
    expect(model.assumptions.some((a) => a.step === "5")).toBe(true);
    expect(model.journal).toHaveLength(journal.length);
    const row = model.journal.find((j) => j.decision.startsWith("Check accepted"))!;
    expect(row).toMatchObject({ tool: "7 Checks", reason: "Large moves explained by the year's growth", prompt: "checks.v1" });
  });

  it("the cover: rating, confidence, sign-off status and the disclaimer; footer on every page", () => {
    const { model } = nvdaReport();
    expect(model.cover.rating.level).not.toBeNull();
    expect(["High", "Medium", "Low"]).toContain(model.cover.confidence.level);
    expect(model.cover.signOffText).toBe("Not signed off");
    expect(model.cover.disclaimer).toBe(DISCLAIMER);
    expect(model.disclaimer).toBe("For educational purposes only; not investment advice. Business-strength rating only: no market data, no valuation, no price target.");
    expect(model.footer).toBe(REPORT_FOOTER);
  });

  it("signed off, then stale after a later change", () => {
    const base = nvdaReport();
    const sign = signOffEntry(base.journal, { name: "A. Analyst", reviewed: true, rating: base.model.cover.rating.word, now: new Date(t0.getTime() + 60_000) });
    expect(nvdaReport({ journal: [sign] }).model.cover.signOffText).toBe("Signed off by A. Analyst, 27 October 2026");
    const later: JournalEntry = { ...sign, id: "later", at: new Date(t0.getTime() + 120_000).toISOString(), tool: "5-roic", decision: "set_assumption", assumption: { key: "erp", from: 0.05, to: 0.06 }, signOff: undefined, reason: "New ERP" };
    expect(nvdaReport({ journal: [sign, later] }).model.cover.signOffText).toBe("Sign-off by A. Analyst on 27 October 2026 is stale: 1 change since");
  });

  it("the rating detail: each criterion's figures linked to step 5, the EPS XBRL concept, the frames snapshot or the rule", () => {
    const { model } = nvdaReport();
    const [q, k] = model.ratingDetail.criteria;
    expect(q.figures.find((f) => f.label === "ROIC")!.value.source).toMatchObject({ kind: "step", step: "5" });
    expect(q.figures.find((f) => f.label === "Reported diluted EPS")!.value).toMatchObject({ text: "$1.12", source: { kind: "xbrl", url: "https://data.sec.gov/api/xbrl/companyconcept/CIK0001045810/us-gaap/EarningsPerShareDiluted.json" } });
    expect(q.figures.find((f) => f.label === "Neutral band u")!.value.source.label).toBe("economic-earnings rating practice · step 8");
    expect(k.figures.slice(1).every((f) => f.value.source.kind === "external" && f.value.source.label.startsWith("SEC XBRL frames CY2014"))).toBe(true);
    expect(model.ratingDetail.diagnostics.map((d) => d.label)).toEqual(["ROIC − WACC", "Change in ROIC", "Hidden-items gap", "Net debt ÷ equity", "Interest coverage"]);
    // A changed band is the analyst's, with its reason.
    const band = neutralBandEntry([], 0.03, { reason: "Wider for a cyclical year", now: new Date(t0.getTime() + 60_000) });
    const m2 = nvdaReport({ journal: [band] }).model;
    expect(m2.assumptions.find((a) => a.name === "Rating rule — neutral band u")).toMatchObject({ edited: true, reason: "Wider for a cyclical year", value: { text: "± 3 pts" } });
    expect(m2.ratingDetail.criteria[0].figures.find((f) => f.label === "Neutral band u")!.value.source.label).toBe("Changed by the analyst · step 8");
  });

  it("peers: omitted without step 6, shown when the run has it", () => {
    expect(nvdaReport().model.peers).toBeNull();
    const peers = { columns: ["ROIC"], rows: [{ label: "AMD", cells: [{ text: "5.0%", source: { kind: "step" as const, step: "6" as const, label: "Step 6", url: "/desk?step=6" } }] }] };
    expect(nvdaReport({ peers }).model.peers).toEqual(peers);
    expect(missingSources(nvdaReport({ peers }).model)).toEqual([]);
  });

  it("decidedBy: an item with no decision says so", () => {
    expect(decidedBy(undefined, "x", [])).toBe("Code proposal. Analyst: extraction not decided; classification not decided.");
  });
});
