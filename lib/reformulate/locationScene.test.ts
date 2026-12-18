import { describe, expect, it } from "vitest";
import { factsOf, intcRun, printedOf } from "../../test/deskInput";
import { deskRun } from "../../test/deskRun";
import { analystRun, demoRun } from "../../test/demoRuns";
import nvdaRun from "../../data/demo-runs/nvda-fy2015.json";
import { computeReformulation, locationQuestion } from "../finance/reformulation";
import { cardName, distinctNames, earningsScene, earningsTable, OPERATING_LOSS_CAPTION, shortLabel } from "./scene";
import { sceneLayout } from "./sceneLayout";
import { headline, openItems } from "./story";

// Step 4's chapter ① with the location rule: kept-out rows, location questions, card names, the layout.

const intcDesk = () => {
  const d = deskRun(factsOf("intc-fy2025"), intcRun(), printedOf("intc-fy2025"));
  const story = { facts: factsOf("intc-fy2025"), rows: d.rows, assumptions: d.st.assumptions, choices: d.choices, r: d.r, printed: printedOf("intc-fy2025") };
  const open = openItems(story);
  const table = earningsTable(d.r.current, d.r.items, open, []);
  return { ...d, story, open, table, scene: earningsScene(d.r.current, table, open) };
};

describe("Intel FY2025, chapter ①", () => {
  it("the three items below operating income are kept-out rows: no figure, the line they sit in, add up unchanged", () => {
    const { table, scene } = intcDesk();
    const kept = table.rows.filter((r) => r.kind === "excluded");
    expect(kept.map((r) => [r.short, r.location?.line])).toEqual([
      ["Altera gain", "Interest and other, net"],
      ["Escrowed Shares loss", "Interest and other, net"],
      ["Equity gain", "Gains (losses) on equity investments, net"],
    ]);
    for (const r of kept) expect(r.show).toEqual({ r: null, a: null, d: null });
    expect(kept[0].note).toBe("already excluded (below operating income) · in “Interest and other, net” · no effect");
    expect(scene.keptOut.map((k) => [k.name, k.amountM])).toEqual([["Altera gain", -5553], ["Escrowed Shares loss", 1796], ["Equity gain", -514]]);
    expect(scene.cards.map((c) => c.name)).not.toContain("Altera gain");
  });

  it("card names come from each item's label: never a number", () => {
    const { scene } = intcDesk();
    const names = scene.cards.map((c) => c.name);
    expect(names).toContain("EC fine reversal");
    expect(names).toContain("Asset impairment");
    expect(names).toContain("Equipment impairment");
    for (const n of names) {
      expect(n).not.toMatch(/\s\d+$/);
      expect(n.split(" ").length).toBeLessThanOrEqual(4);
    }
  });

  it("nothing is open: no location question, both methods agree", () => {
    const { open, r } = intcDesk();
    expect(open).toEqual([]);
    expect(r.blocking.filter((b) => b.startsWith("To decide"))).toEqual([]);
    expect(r.current.nopat.checkM).toBeCloseTo(0, 6);
  });
});

describe("NVIDIA FY2015: the 16.5 net gain on sale, location unclear", () => {
  // The demo run as filed (data/demo-runs): no location decision is made by script.
  const nvda = (run: ReturnType<typeof demoRun>) => {
    const d = deskRun(factsOf("nvda-fy2015"), run, printedOf("nvda-fy2015"));
    const story = { facts: factsOf("nvda-fy2015"), rows: d.rows, assumptions: d.st.assumptions, choices: d.choices, r: d.r, printed: printedOf("nvda-fy2015") };
    return { ...d, story };
  };

  it("is to decide in the demo run, with both options and their effect; it blocks the step", () => {
    const { r, story } = nvda(demoRun(nvdaRun));
    const n = r.items.notApplied.find((x) => x.reason === "location unclear")!;
    expect(n).toMatchObject({ label: "Net gain on sale and disposal of long-lived assets and investments", effectIfAppliedM: -16.549 });
    expect(r.blocking).toContain(locationQuestion(n.label));
    const o = openItems(story).find((x) => x.location)!;
    expect(o.outcomes.map((x) => x.treatment)).toEqual(["remove from operating income", "no adjustment"]);
    expect(o.outcomes[1].effectM).toBeCloseTo(0, 9);
    expect(o.outcomes[0].effectM).toBeLessThan(0);
    const h = headline(story, "NVIDIA");
    expect(h.range).not.toBeNull();
    const table = earningsTable(r.current, r.items, h.open, []);
    const row = table.rows.find((x) => x.id === o.id)!;
    expect(row).toMatchObject({ kind: "open", show: { r: 0, d: 0 }, ifAdjustedM: -16.549 });
  });

  it("settled inside by the analyst (the test decision), NOPAT is the reference figure again", () => {
    const filed = nvda(demoRun(nvdaRun)).r;
    const decided = nvda(analystRun(nvdaRun)).r;
    expect(decided.items.applied.find((a) => a.label.startsWith("Net gain on sale"))).toMatchObject({ kind: "operating", signedM: -16.549, location: { where: "inside", evidence: { via: "analyst" } } });
    expect(decided.blocking.filter((b) => b.startsWith("To decide"))).toEqual([]);
    expect(filed.current.adjustmentsM - decided.current.adjustmentsM).toBeCloseTo(16.549, 6);
  });
});

describe("card names", () => {
  it("a word from the item's own label, at most 4 words", () => {
    expect(cardName("litigation", "Reduction of previously accrued EC fine", false)).toBe("EC fine reversal");
    expect(cardName("impairment", "Impairment of equipment not yet placed in service", true)).toBe("Equipment impairment");
    expect(cardName("impairment", "Asset impairment charges", true)).toBe("Asset impairment");
    expect(cardName("gain_loss_sale", "Gain on divestiture of Altera", false, 2)).toBe("Altera divestiture gain");
    expect(cardName("other", "Loss on mark-to-market of Escrowed Shares", true)).toBe("Escrowed Shares loss");
    expect(cardName("litigation", "Litigation accrual for GSA contract compliance investigation", true)).toBe("GSA contract compliance");
    expect(cardName("litigation", "Legal expenses for 3dfx litigation", true)).toBe("3dfx litigation");
  });

  it("the category's name when it is the only one (litigation and other: always the label's words); the label's words when two share it; the amount if the labels are the same", () => {
    const card = (short: string, category: string, label: string, amountM: number) => ({ short, category, label, raises: amountM > 0, amountM });
    expect(distinctNames([card("Restructuring", "restructuring", "Severance", 10), card("Impairment", "impairment", "Asset impairment charges", 5)])).toEqual(["Restructuring", "Impairment"]);
    expect(distinctNames([card("Litigation", "litigation", "Litigation accrual for GSA contract compliance investigation", 25), card("Litigation", "litigation", "Litigation settlement for Extended Download Service and Norton Download Insurance", 30)])).toEqual(["GSA contract compliance", "Extended Download Service"]);
    expect(distinctNames([card("Impairment", "impairment", "Impairment", 5), card("Impairment", "impairment", "Impairment", 7)])).toEqual(["Impairment (5)", "Impairment (7)"]);
    expect(shortLabel("litigation", "Reduction of previously accrued EC fine", false)).toBe("EC fine reversal");
    expect(shortLabel("restructuring", "Employee severance and benefit arrangements", true)).toBe("Restructuring");
  });
});

describe("the operating-loss caption", () => {
  it("before the rule (every item adjusted), Intel's operations made a loss: the caption says the tax line is a benefit", () => {
    // The analyst places the three items inside operating income: adjusted operating income is a loss.
    const run = intcRun();
    const ids = ["Gain on divestiture of Altera", "Loss on mark-to-market of Escrowed Shares", "Gains on equity investments, net"].map((l) => run.items.find((i) => i.label === l)!.id);
    const d = deskRun(factsOf("intc-fy2025"), run, printedOf("intc-fy2025"));
    const choices = [...d.choices, ...ids.map((itemId) => ({ kind: "location" as const, period: "current" as const, itemId, where: "inside" as const }))];
    const r = computeReformulation(factsOf("intc-fy2025"), d.rows, d.st.assumptions, choices, printedOf("intc-fy2025"));
    expect(r.current.nopat.adjustedOperatingIncomeM).toBe(-2214 + 2643 - 5553 + 1796 - 514);
    const table = earningsTable(r.current, r.items, [], []);
    expect(earningsScene(r.current, table, []).caption.endsWith(OPERATING_LOSS_CAPTION)).toBe(true);
    expect(r.current.nopat.checkM).toBeCloseTo(0, 6);
  });
});

describe("the scene's layout: the caption never overlaps the tax card", () => {
  // 1440×900 and 1280×720: the height the screen leaves for the drawing (as EarningsScene measures it).
  const SCREENS = { "1440×900": { width: 1440 - 2 * 40 - 40, avail: 900 - 56 - 56 - 160 - 68 }, "1280×720": { width: 1280 - 2 * 40 - 40, avail: 720 - 56 - 56 - 160 - 68 } };
  const cases = { Intel: 4, NVIDIA: 4, "many cards": 7 };
  for (const [screen, s] of Object.entries(SCREENS))
    for (const [name, n] of Object.entries(cases))
      it(`${name} at ${screen}, the tax card wrapped to three lines and three kept-out rows`, () => {
        const L = sceneLayout({ width: s.width, avail: s.avail, cards: Array.from({ length: n }, (_, i) => ({ open: i === 0 })), taxH: 112, keptH: 96 });
        const taxBottom = L.taxY + 112;
        const keptBottom = L.keptY + 96;
        expect(L.keptY).toBeGreaterThanOrEqual(taxBottom);
        // The caption starts under the drawing as it is shown (scaled when needed).
        expect(L.shownH).toBeGreaterThanOrEqual(Math.max(taxBottom, keptBottom) * L.scale);
        // The fit rule: the drawing fits the height the screen leaves.
        expect(L.shownH).toBeLessThanOrEqual(s.avail + 0.5);
      });

  it("the scene grows with the tax card's measured height", () => {
    const four = Array.from({ length: 4 }, () => ({ open: false }));
    const a = sceneLayout({ width: 1200, avail: 2000, cards: four, taxH: 60, keptH: 0 });
    const b = sceneLayout({ width: 1200, avail: 2000, cards: four, taxH: 120, keptH: 0 });
    expect(b.H - a.H).toBe(60);
    expect(b.scale).toBe(1);
  });
});
