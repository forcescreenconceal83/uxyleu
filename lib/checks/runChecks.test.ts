// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it } from "vitest";
import { SIC, checksRun } from "../../test/checksRuns";
import { roicOf, type RoicKey } from "../../test/roicRuns";
import { roicOpen } from "../roic/decisions";
import { highRoicSentence } from "../roic/scene";
import type { MappedLine } from "../finance/mapping";
import { REFERENCE_ASSUMPTIONS, assumptionEntry, mappingEntry } from "../reformulate/decisions";
import { m1, runChecks, summarize, type ChecksInput } from "./runChecks";
import type { Check } from "./types";

// Step 7 on the fixtures as the desk holds them after step 4 (test/checksRuns.ts), then one
// deliberate break per check: every check has a pass and a fail or warning.

const byId = (cs: Check[], id: string) => cs.find((c) => c.id === id)!;
const statusOf = (input: ChecksInput, id: string) => byId(runChecks(input), id);
const nvda = () => checksRun("nvda-fy2015");
const firstLine = (input: ChecksInput, section = "ca"): MappedLine => input.r.current.statements.sections.find((s) => s.key === section)!.lines.find((l) => l.source)!;

describe("runChecks on the reference and demo companies", () => {
  const cases: [string, { fail: number; warn: string[] }][] = [
    ["nvda-fy2015", { fail: 0, warn: ["yoy.jumps"] }],
    ["symc-fy2015", { fail: 0, warn: ["yoy.jumps"] }],
    ["aapl-fy2024", { fail: 0, warn: ["signs.items", "yoy.jumps"] }],
    ["sbux-fy2024", { fail: 0, warn: [] }],
    ["ptc-fy2024", { fail: 0, warn: ["bs.tieout", "yoy.jumps"] }],
    ["abnb-fy2023", { fail: 0, warn: ["yoy.jumps", "tax.sanity"] }],
  ];
  for (const [n, want] of cases) {
    it(`${n}: no failure; warnings only where the figures call for one`, () => {
      const cs = runChecks(checksRun(n));
      expect(cs).toHaveLength(17);
      expect(cs.filter((c) => c.status === "fail").map((c) => `${c.id}: ${c.explanation}`)).toEqual([]);
      expect(cs.filter((c) => c.status === "warn").map((c) => c.id)).toEqual(want.warn);
      // Every check explains itself and says where to look.
      for (const c of cs) {
        expect(c.explanation.length, c.id).toBeGreaterThan(20);
        expect(c.sources.length, c.id).toBeGreaterThan(0);
      }
    });
  }

  it("amounts: one decimal, a true minus, never “−0.0”", () => {
    expect([m1(-0.01), m1(-1234.56), m1(0.04)]).toEqual(["0.0", "−1,234.6", "0.0"]);
  });

  it("the summary line counts them", () => {
    expect(summarize(runChecks(nvda())).text).toBe("17 checks · 16 pass · 1 warning");
    expect(summarize(runChecks(checksRun("ptc-fy2024"))).text).toBe("17 checks · 15 pass · 2 warnings");
  });

  it("Alchemy (a SPAC) fails applicability: blocked by SIC, and the data agrees (trust account, no revenue, redeemable shares)", () => {
    const cs = runChecks(checksRun("alcy-fy2025"));
    const fit = byId(cs, "fit.applicability");
    expect(fit.status).toBe("fail");
    expect(fit.explanation).toMatch(/blank-check company/);
    expect(fit.explanation).toMatch(/The data agrees: .* held in a trust account \(AssetsHeldInTrustNoncurrent\), no revenue/);
    expect(byId(cs, "signs.statements").status).toBe("fail");
  });

  it("JPMorgan gets the bank banner, confirmed by its deposits; its unclassified balance sheet fails the section check", () => {
    const cs = runChecks(checksRun("jpm-fy2025"));
    const fit = byId(cs, "fit.applicability");
    expect(fit.status).toBe("warn");
    expect(fit.explanation).toMatch(/^For banks and insurers/);
    expect(fit.explanation).toMatch(/Customer deposits are \d+\.\d% of total assets \(Deposits/);
    expect(byId(cs, "bs.sections")).toMatchObject({ status: "fail" });
    expect(byId(cs, "bs.sections").explanation).toMatch(/unclassified balance sheet/);
  });

  it("Realty Income (SIC 6798) gets the REIT banner", () => {
    const fit = byId(runChecks(checksRun("o-fy2025")), "fit.applicability");
    expect(fit.status).toBe("warn");
    expect(fit.explanation).toBe("Real-estate investment trusts are measured differently (funds from operations); results are for illustration only.");
    expect(SIC["o-fy2025"]).toBe("6798");
  });
});

describe("each check: pass, and fail or warning", () => {
  it("bs.balance: assets = liabilities + equity as filed", () => {
    expect(statusOf(nvda(), "bs.balance").status).toBe("pass");
    const off = nvda();
    off.facts = { ...off.facts, facts: off.facts.facts.map((f) => (f.tag === "Assets" && f.end === off.facts.periodEnd ? { ...f, val: f.val + 3e6 } : f)) };
    const c = statusOf(off, "bs.balance");
    expect(c.status).toBe("fail");
    expect(c.explanation).toMatch(/\(3\.0 M\$\)/);
    const missing = nvda();
    missing.facts = { ...missing.facts, facts: missing.facts.facts.filter((f) => f.tag !== "LiabilitiesAndStockholdersEquity") };
    expect(statusOf(missing, "bs.balance").status).toBe("warn");
  });

  it("bs.sections: each section adds up to its subtotal", () => {
    expect(statusOf(nvda(), "bs.sections").status).toBe("pass");
    const off = nvda();
    off.r.current.statements.sections[0].totalM! += 7;
    const c = statusOf(off, "bs.sections");
    expect(c.status).toBe("fail");
    expect(c.explanation).toMatch(/subtotal .* \(7\.0 M\$\)/);
  });

  it("bs.tieout: NOA = net debt + equity within 0.5 M$; the difference is shown, never plugged", () => {
    expect(statusOf(nvda(), "bs.tieout").status).toBe("pass");
    const off = nvda();
    off.r.current.bs.tieOut = { ...off.r.current.bs.tieOut, ok: false, differenceM: 12.34 };
    const c = statusOf(off, "bs.tieout");
    expect(c.status).toBe("fail");
    expect(c.figures.find((f) => f.label.startsWith("Difference"))!.valueM).toBe(12.34);
    expect(statusOf(checksRun("ptc-fy2024"), "bs.tieout").explanation).toMatch(/prior year.*620\.0 M\$ because Deferred acquisition payments/);
  });

  it("is.chain: operating income → pre-tax → net income", () => {
    const ok = statusOf(nvda(), "is.chain");
    expect(ok.status).toBe("pass");
    expect(ok.explanation).toMatch(/^Operating income 759\.0 \+ non-operating −4\.2 = pre-tax 754\.8/);
    const off = nvda();
    off.r.current.statements.pretax = { ...off.r.current.statements.pretax, valueM: off.r.current.statements.pretax.valueM + 10 };
    expect(statusOf(off, "is.chain").status).toBe("fail");
  });

  it("is.nopat: top-down = bottom-up", () => {
    expect(statusOf(nvda(), "is.nopat").status).toBe("pass");
    const off = nvda();
    off.r.current.nopat = { ...off.r.current.nopat, checkM: 1.2 };
    expect(statusOf(off, "is.nopat")).toMatchObject({ status: "fail", fix: { step: "4" } });
  });

  it("units.conversion: every converted value shows its conversion", () => {
    expect(statusOf(nvda(), "units.conversion").status).toBe("pass");
    const off = nvda();
    const l = firstLine(off);
    l.source = { ...l.source!, conversion: "" };
    const c = statusOf(off, "units.conversion");
    expect(c.status).toBe("fail");
    expect(c.explanation).toContain(l.label);
  });

  it("units.decimals: no amount with more than one decimal", () => {
    expect(statusOf(nvda(), "units.decimals").status).toBe("pass");
    const off = nvda();
    const l = firstLine(off);
    l.source = { ...l.source!, conversion: "1,234,567 USD → 1.23 M$" };
    expect(statusOf(off, "units.decimals").status).toBe("fail");
  });

  it("signs.statements: assets positive, revenue positive, operating income below revenue", () => {
    expect(statusOf(nvda(), "signs.statements").status).toBe("pass");
    const off = nvda();
    firstLine(off, "nca").valueM = -40;
    expect(statusOf(off, "signs.statements")).toMatchObject({ status: "warn" });
    const rev = nvda();
    rev.r.current.statements.revenue = { ...rev.r.current.statements.revenue, valueM: -1 };
    expect(statusOf(rev, "signs.statements").status).toBe("fail");
  });

  it("signs.items: adjustments go the way their treatment says", () => {
    expect(statusOf(nvda(), "signs.items").status).toBe("pass");
    const off = nvda();
    const a = off.r.items.applied.find((x) => x.kind === "operating" && !x.category.startsWith("inventory_"))!;
    a.signedM = a.treatment === "add back to operating income" ? -Math.abs(a.signedM) : Math.abs(a.signedM);
    expect(statusOf(off, "signs.items").status).toBe("warn");
    expect(statusOf(checksRun("aapl-fy2024"), "signs.items").explanation).toMatch(/State Aid/);
  });

  it("src.quotes: every accepted item has a verified quote or an analyst note", () => {
    const ok = statusOf(nvda(), "src.quotes");
    expect(ok.status).toBe("pass");
    const off = nvda();
    const row = off.rows.find((r) => r.state.status === "accepted")!;
    row.proposal = { ...row.proposal, status: "unverified" };
    // With the analyst's note on its accept entry, it passes…
    expect(statusOf(off, "src.quotes").status).toBe("pass");
    // …without one, it fails.
    row.state.extract.history.forEach((h) => (h.entry = { ...h.entry, reason: null }));
    const c = statusOf(off, "src.quotes");
    expect(c.status).toBe("fail");
    expect(c.explanation).toContain(row.item.label);
  });

  it("src.proposals: every AI line proposal confirmed", () => {
    expect(statusOf(nvda(), "src.proposals").status).toBe("pass");
    const c = statusOf(checksRun("alcy-fy2025"), "src.proposals");
    expect(c.status).toBe("fail");
    expect(c.fix.step).toBe("4");
  });

  describe("yoy.sides: a line keeps its side in both years", () => {
    const flip = () => {
      const input = nvda();
      const s = input.r.prior!.statements.sections.find((x) => x.key === "ca")!;
      const l = s.lines.find((x) => x.side === "operating" && x.source)!;
      l.side = "financial";
      return { input, l };
    };
    it("passes when every line keeps its side", () => expect(statusOf(nvda(), "yoy.sides").status).toBe("pass"));
    it("fails when no analyst has seen the line in either year", () => {
      const { input, l } = flip();
      const c = statusOf(input, "yoy.sides");
      expect(c.status).toBe("fail");
      expect(c.explanation).toContain(`${l.label} changes side`);
      expect(c.explanation).toMatch(/as code proposed/);
    });
    it("is a warning when the analyst decided it in one year, with the decision and its reason", () => {
      const { input, l } = flip();
      const entry = mappingEntry({ kind: "side", period: "prior", section: "ca", line: l.key, side: "financial" }, l.label, { reason: "Held for trading in the prior year" });
      input.journal = [...input.journal, entry];
      const c = statusOf(input, "yoy.sides");
      expect(c.status).toBe("warn");
      expect(c.explanation).toContain("decided by the analyst (“Held for trading in the prior year”)");
    });
  });

  it("yoy.jumps: moves over 50% on material lines are warnings", () => {
    expect(statusOf(checksRun("sbux-fy2024"), "yoy.jumps").status).toBe("pass");
    const c = statusOf(nvda(), "yoy.jumps");
    expect(c.status).toBe("warn");
    expect(c.explanation).toMatch(/Cash and cash equivalents 1,151\.6 → 496\.7 M\$ \(−56\.9%\)/);
  });

  it("tax.sanity: the existing rule (0–50%)", () => {
    expect(statusOf(nvda(), "tax.sanity").status).toBe("pass");
    expect(statusOf(checksRun("abnb-fy2023"), "tax.sanity")).toMatchObject({ status: "warn" });
    expect(statusOf(checksRun("abnb-fy2023"), "tax.sanity").explanation).toMatch(/^The effective rate is −128\.0%/);
  });

  it("tax.provisional: open blocks (fail), accepted is a warning, none passes", () => {
    expect(statusOf(nvda(), "tax.provisional").status).toBe("pass");
    const statutory = assumptionEntry([], "taxMode", "statutory", { reason: "Effective rate unusual", base: REFERENCE_ASSUMPTIONS, now: new Date("2026-10-27T10:00:00Z") });
    const open = checksRun("abnb-fy2023", { journal: [statutory] });
    expect(statusOf(open, "tax.provisional")).toMatchObject({ status: "fail" });
    const accept = assumptionEntry([statutory], "provisionalTaxAccepted", true, { reason: "Valuation allowance release, one-off", base: REFERENCE_ASSUMPTIONS, now: new Date("2026-10-27T10:01:00Z") });
    const c = statusOf(checksRun("abnb-fy2023", { journal: [statutory, accept] }), "tax.provisional");
    expect(c.status).toBe("warn");
    expect(c.explanation).toMatch(/−2,690\.0 − 21% × 2,102\.0 = −3,131\.4/);
  });

  it("fit.applicability: SIC and data signals, both reasons when they disagree", () => {
    expect(statusOf(nvda(), "fit.applicability").status).toBe("pass");
    // NVIDIA filed under a bank's SIC: the data shows no deposits or loans.
    const asBank = { ...nvda(), sic: "6021" };
    const c = statusOf(asBank, "fit.applicability");
    expect(c.status).toBe("warn");
    expect(c.explanation).toMatch(/The SIC code and the data disagree: SIC 6021 says a bank or insurer; the data shows no deposits/);
    // JPMorgan under a software SIC: the deposits still give the banner.
    const jpm = { ...checksRun("jpm-fy2025"), sic: "7372" };
    const j = statusOf(jpm, "fit.applicability");
    expect(j.status).toBe("warn");
    expect(j.explanation).toMatch(/^For banks and insurers/);
    expect(j.explanation).toMatch(/SIC 7372 says an operating company; the data says a bank: Customer deposits/);
  });
});

describe("Return (step 5)", () => {
  /** Step 5's figures for the checks, as the desk passes them. */
  const roicInput = (k: RoicKey, opts: Parameters<typeof roicOf>[1] = {}) => {
    const x = roicOf(k, opts);
    return { ratios: x.ratios, wacc: x.wacc, open: roicOpen(x.state.assumptions), highRoic: highRoicSentence(x.company, x.r.current, x.ratios.economic.current) };
  };
  const run = (n: string, k: RoicKey, roic = roicInput(k)) => ({ ...checksRun(n), roic });

  it("three checks join the list when step 5 is computed; NVIDIA passes them all", () => {
    const cs = runChecks(run("nvda-fy2015", "NVDA"));
    expect(cs).toHaveLength(20);
    expect(cs.filter((c) => c.area === "return").map((c) => [c.id, c.status])).toEqual([
      ["return.identity", "pass"],
      ["return.roic", "pass"],
      ["return.wacc", "pass"],
    ]);
    expect(byId(cs, "return.identity").explanation).toMatch(/^ROE 14\.3% = ROIC 41\.6% \+ spread × leverage .* equal to net income \/ equity\.$/);
    expect(byId(cs, "return.wacc").explanation).toBe("Risk-free 1.8%, equity risk premium 5.8%, beta 1.30, cost of debt 3.3%: WACC 8.3%.");
  });

  it("identity: a residual warns and names the NOA vs net debt + equity gap", () => {
    const x = roicInput("NVDA");
    const s = x.ratios.economic.current;
    const broken = { ...x, ratios: { ...x.ratios, economic: { ...x.ratios.economic, current: { ...s, balances: { ...s.balances, noaM: s.balances.noaM + 25 }, roeTerms: { ...s.roeTerms, residual: { ok: true as const, value: 0.012 } } } } } };
    const c = byId(runChecks(run("nvda-fy2015", "NVDA", broken)), "return.identity");
    expect(c.status).toBe("warn");
    expect(c.explanation).toContain("NOA and net debt + equity differ by 25.0 M$");
    expect(c.fix.step).toBe("4");
  });

  it("identity with negative equity (Starbucks): not checked, passes with the reason", () => {
    const c = byId(runChecks(run("sbux-fy2024", "SBUX")), "return.identity");
    expect(c.status).toBe("pass");
    expect(c.explanation).toMatch(/^Not checked: Equity is zero or negative/);
  });

  it("ROIC above 100% warns, with the plain-words explanation (Apple FY2024)", () => {
    const c = byId(runChecks(run("aapl-fy2024", "AAPL")), "return.roic");
    expect(c.status).toBe("warn");
    expect(c.explanation).toMatch(/^ROIC is 38\d\.\d%: NOPAT .* Apple runs on very little operating capital/);
  });

  it("an open input fails: a missing risk-free rate, or an industry to choose", () => {
    const x = roicInput("NVDA", { sic: "7370" });
    const c = byId(runChecks(run("nvda-fy2015", "NVDA", x)), "return.wacc");
    expect(c.status).toBe("fail");
    expect(c.explanation).toBe("Open in step 5: Needs choice: industry. WACC and economic earnings are not computed.");
    expect(c.fix.step).toBe("5");
    const noRf = { ...roicInput("NVDA"), open: ["Needs a value: risk-free rate"] };
    expect(byId(runChecks(run("nvda-fy2015", "NVDA", noRf)), "return.wacc").status).toBe("fail");
  });
});
