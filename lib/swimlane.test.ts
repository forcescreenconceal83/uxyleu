// free signals: https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it } from "vitest";
import { ANALYST_ACTIONS, REVIEW_STEPS, STEPS, deskTurn, dotPath, labelOverlaps, layoutLanes, loopKeyframes, stepOfTool } from "./swimlane";

describe("swimlane geometry", () => {
  for (const o of ["horizontal", "vertical"] as const) {
    it(`${o}: a numbered dot per step and a validation point after each reviewed step`, () => {
      const l = layoutLanes(o);
      expect(l.steps).toHaveLength(STEPS.length);
      expect(ANALYST_ACTIONS).toHaveLength(STEPS.length);
      expect(l.diamonds).toHaveLength(REVIEW_STEPS.length);
      expect(l.analyst).toHaveLength(REVIEW_STEPS.length);
      for (const p of [...l.steps, ...l.diamonds, ...l.analyst]) {
        expect(p.x).toBeGreaterThan(0);
        expect(p.x).toBeLessThan(l.width);
        expect(p.y).toBeGreaterThan(0);
        expect(p.y).toBeLessThan(l.height);
      }
      // Each diamond sits between the two lines, after its step and before the next one.
      l.diamonds.forEach((d, k) => {
        const i = REVIEW_STEPS[k];
        if (o === "horizontal") {
          expect(d.y).toBeGreaterThan(l.aiLine[0].y);
          expect(d.y).toBeLessThan(l.analystLine[0].y);
          expect(d.x).toBeGreaterThan(l.steps[i].x);
          if (i + 1 < l.steps.length) expect(d.x).toBeLessThan(l.steps[i + 1].x);
        } else {
          expect(d.x).toBeGreaterThan(l.aiLine[0].x);
          expect(d.x).toBeLessThan(l.analystLine[0].x);
          expect(d.y).toBeGreaterThan(l.steps[i].y);
          if (i + 1 < l.steps.length) expect(d.y).toBeLessThan(l.steps[i + 1].y);
        }
      });
    });

    it(`${o}: no two labels overlap, and every label stays inside the drawing`, () => {
      const l = layoutLanes(o);
      expect(labelOverlaps(l)).toEqual([]);
      for (const { box } of [...l.stepLabels, ...l.analystLabels]) {
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.w).toBeLessThanOrEqual(l.width);
        expect(box.y).toBeGreaterThanOrEqual(0);
        expect(box.y + box.h).toBeLessThanOrEqual(l.height);
      }
    });
  }

  it("the dot visits every analyst point once per loop, in order, yellow only while with the analyst", () => {
    const l = layoutLanes("horizontal");
    const p = dotPath(l);
    expect(p.xs).toHaveLength(p.times.length);
    expect(p.colors).toHaveLength(p.times.length);
    expect(p.times[0]).toBe(0);
    expect(p.times.at(-1)).toBeCloseTo(1);
    for (let i = 1; i < p.times.length; i++) expect(p.times[i]).toBeGreaterThanOrEqual(p.times[i - 1]);
    expect(p.analystWindows).toHaveLength(l.analyst.length);
    p.analystWindows.forEach(([a, b], k) => {
      expect(b).toBeGreaterThan(a);
      if (k > 0) expect(a).toBeGreaterThan(p.analystWindows[k - 1][1]);
      const at = p.times.indexOf(a);
      expect([p.xs[at], p.ys[at]]).toEqual([l.analyst[k].x, l.analyst[k].y]);
      expect(p.colors[at]).toBe("human");
    });
    // Blue whenever the dot is on the AI line.
    p.ys.forEach((y, i) => {
      if (y === l.steps[0].y) expect(p.colors[i]).toBe("ai");
      if (y === l.analyst[0].y) expect(p.colors[i]).toBe("human");
    });
  });

  it("maps desk tools to steps (Calculate covers reformulation and ROIC)", () => {
    expect(stepOfTool("1")).toBe(0);
    expect(stepOfTool("2")).toBe(1);
    expect(stepOfTool("4")).toBe(stepOfTool("5"));
    expect(STEPS[stepOfTool("8")]).toBe("Report");
    expect(stepOfTool("E")).toBe(-1);
  });
});

describe("whose turn on the desk", () => {
  const run = { filingOpen: true, ready: true, reading: false, classifying: false, items: 6, pending: 0, open: 0, unlocked: false };
  const at = (step: string) => STEPS.indexOf(step as (typeof STEPS)[number]);

  it("follows one pass: choose, ready, AI reading, AI classifying, your turn, step 4", () => {
    expect(deskTurn({ ...run, filingOpen: false, items: 0 })).toMatchObject({ turn: "choose", label: "Choose a filing" });
    expect(deskTurn({ ...run, items: 0 })).toMatchObject({ turn: "ready", lane: "ai", label: "Ready to read" });
    expect(deskTurn({ ...run, reading: true, items: 3, pending: 3, open: 3 })).toMatchObject({ step: at("Extract"), lane: "ai", label: "AI is reading" });
    expect(deskTurn({ ...run, classifying: true, pending: 4, open: 6 })).toMatchObject({ step: at("Classify"), lane: "ai", label: "AI is classifying" });
    expect(deskTurn({ ...run, pending: 2, open: 6 })).toMatchObject({ step: at("Classify"), lane: "ai", label: "Ready to classify" });
    expect(deskTurn({ ...run, open: 1 })).toMatchObject({ step: at("Classify"), lane: "analyst", label: "Your turn" });
    expect(deskTurn({ ...run, unlocked: true })).toMatchObject({ step: at("Calculate"), label: "Step 4 unlocked" });
    expect(deskTurn(run)).toMatchObject({ turn: "done", label: "All decided" }); // every item rejected
  });

  it("step 4: the analyst checks adjustments & WACC, then step 5 opens", () => {
    expect(deskTurn({ ...run, unlocked: true, step4: "open" })).toMatchObject({ step: at("Calculate"), lane: "analyst", label: "Check adjustments & WACC" });
    expect(deskTurn({ ...run, unlocked: true, step4: "confirmed" })).toMatchObject({ step: at("Calculate"), label: "Step 5 unlocked" });
    expect(deskTurn({ ...run, unlocked: true, step4: "confirmed", step5: "open" })).toMatchObject({ step: at("Calculate"), lane: "analyst", label: "Check adjustments & WACC" });
    expect(deskTurn({ ...run, unlocked: true, step4: "confirmed", step5: "confirmed" })).toMatchObject({ step: at("Calculate"), turn: "done", label: "Steps 6 and 7 unlocked" });
    expect(deskTurn({ ...run, unlocked: true, step4: "confirmed", step7: "open" })).toMatchObject({ step: at("Check"), lane: "analyst", label: "Confirm checks" });
    expect(deskTurn({ ...run, unlocked: true, step4: "confirmed", step7: "confirmed" })).toMatchObject({ step: at("Check"), turn: "done", label: "Checks confirmed" });
    expect(deskTurn({ ...run, unlocked: true, step4: "confirmed", step7: "confirmed", step8: "open" })).toMatchObject({ step: at("Report"), turn: "analyst", lane: "analyst", label: "Sign off" });
    expect(deskTurn({ ...run, unlocked: true, step4: "confirmed", step7: "confirmed", step8: "signed" })).toMatchObject({ step: at("Report"), turn: "done", label: "Signed off" });
    expect(ANALYST_ACTIONS[at("Calculate")]).toEqual(["check adjustments", "& WACC"]);
  });

  it("step 6 (optional): the analyst picks peers on the Compare lane; step 7 takes over once open", () => {
    expect(deskTurn({ ...run, unlocked: true, step4: "confirmed", step5: "confirmed", step6: "open" })).toMatchObject({ step: at("Compare"), turn: "analyst", lane: "analyst", label: "Pick peers" });
    expect(deskTurn({ ...run, unlocked: true, step4: "confirmed", step5: "confirmed", step6: "confirmed" })).toMatchObject({ step: at("Compare"), turn: "done", label: "Peers confirmed" });
    expect(deskTurn({ ...run, unlocked: true, step4: "confirmed", step5: "confirmed", step6: "confirmed", step7: "open" })).toMatchObject({ step: at("Check"), label: "Confirm checks" });
    // Opened after the checks were confirmed: the analyst is on the Compare lane.
    expect(deskTurn({ ...run, unlocked: true, step4: "confirmed", step5: "confirmed", step6: "open", step7: "confirmed" })).toMatchObject({ step: at("Compare"), label: "Pick peers" });
    expect(ANALYST_ACTIONS[at("Compare")]).toEqual(["pick", "peers"]);
  });

  it("the shared review point sits after Classify: none after Extract", () => {
    expect(ANALYST_ACTIONS[at("Extract")]).toBeNull();
    expect(ANALYST_ACTIONS[at("Classify")]).toEqual(["review", "items"]);
    expect(REVIEW_STEPS).not.toContain(at("Extract"));
  });
});

describe("landing loop keyframes (CSS)", () => {
  it("move, hand-off cover and one light per analyst point, with increasing percentages", () => {
    const l = layoutLanes("horizontal");
    const css = loopKeyframes(l, dotPath(l));
    expect(css).toContain("@keyframes lane-h-move{0.000%{transform:translate(");
    expect(css.match(/@keyframes lane-h-lit-\d+/g)).toHaveLength(REVIEW_STEPS.length);
    const cover = /@keyframes lane-h-cover\{(.*?)\}@/.exec(css)![1];
    const stops = [...cover.matchAll(/([\d.]+)%/g)].map((m) => Number(m[1]));
    for (let i = 1; i < stops.length; i++) expect(stops[i]).toBeGreaterThanOrEqual(stops[i - 1]);
    // The yellow cover is on for exactly the analyst windows.
    expect(cover.match(/opacity:1/g)).toHaveLength(2 * REVIEW_STEPS.length);
  });
});
