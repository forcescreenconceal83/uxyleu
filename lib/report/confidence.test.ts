// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it } from "vitest";
import type { CheckRow } from "../checks/decisions";
import type { Check } from "../checks/types";
import type { JournalEntry } from "../journal";
import { nm, val } from "../roic/ratios";
import { confidenceFor, confidenceInput, CONFIDENCE_RULES, type ConfidenceInput } from "./confidence";
import { ratingFor, type RatingInput } from "./rating";
import type { QuintileFile } from "./quintiles";

const clean: ConfidenceInput = { decided: 5, individual: 5, bulk: [], acceptedWarnings: [], tax: [], nm: [] };
const files = [{ year: 2014, frame: "CY2014", cutoffs: [0.02, 0.06, 0.1, 0.16], universe: { candidates: 1, kept: 1 }, retrieved: "2026-11-01" } as QuintileFile];
const input: RatingInput = {
  fyEnd: "2015-01-25",
  roic: val(0.3),
  wacc: val(0.09),
  spread: val(0.21),
  ee: val(100),
  eePrior: val(80),
  reported: { kind: "eps", current: 1.12, prior: 0.74, note: null },
  diagnostics: { spread: val(0.21), roicChange: nm("No prior year."), nopatGap: val(0.04), leverage: val(-0.2), coverage: nm("No interest expense") },
};
const rating = ratingFor(input, { files });

describe("analysis confidence rules", () => {
  it("no point: High", () => {
    const c = confidenceFor(clean);
    expect(c).toMatchObject({ level: "High", points: 0 });
    expect(c.rules.map((r) => r.key)).toEqual(CONFIDENCE_RULES.map((r) => r.key));
  });

  it("items decided one by one: under half is a point, half is not", () => {
    expect(confidenceFor({ ...clean, decided: 4, individual: 2 }).rules[0]).toMatchObject({ point: false, found: "2 of 4 items decided individually (50%)." });
    expect(confidenceFor({ ...clean, decided: 4, individual: 1 }).rules[0].point).toBe(true);
    expect(confidenceFor({ ...clean, decided: 0, individual: 0 }).rules[0].point).toBe(false);
  });

  it("any bulk confirmation is a point, listing what was confirmed", () => {
    const r = confidenceFor({ ...clean, bulk: ["Step 3: Restructuring", "Step 4: Other assets"] }).rules[1];
    expect(r).toMatchObject({ point: true, why: ["Step 3: Restructuring", "Step 4: Other assets"] });
  });

  it("one accepted warning is not a point; two are", () => {
    const w = { title: "Large moves", reason: "Acquisition" };
    expect(confidenceFor({ ...clean, acceptedWarnings: [w] }).rules[2].point).toBe(false);
    const r = confidenceFor({ ...clean, acceptedWarnings: [w, { title: "Tax", reason: "One-off" }] }).rules[2];
    expect(r.point).toBe(true);
    expect(r.why).toEqual(["Large moves: “Acquisition”", "Tax: “One-off”"]);
  });

  it("tax flags and n/m figures are a point each; 1–2 points Medium, 3+ Low", () => {
    expect(confidenceFor({ ...clean, tax: ["Unusual rate"] })).toMatchObject({ level: "Medium", points: 1 });
    expect(confidenceFor({ ...clean, tax: ["x"], nm: ["y"] })).toMatchObject({ level: "Medium", points: 2 });
    expect(confidenceFor({ ...clean, tax: ["x"], nm: ["y"], bulk: ["z"] })).toMatchObject({ level: "Low", points: 3 });
  });
});

const check = (id: string, area: Check["area"], status: Check["status"], title = id): Check => ({ id, area, title, status, explanation: `${title} explained`, figures: [], sources: [], fix: { text: "" } });
const row = (c: Check, decision: CheckRow["decision"] = "none", reason = ""): CheckRow => ({ check: c, decision, entry: decision === "none" ? null : ({ reason } as JournalEntry), sentTo: null, stale: false, open: c.status !== "pass" && decision !== "confirmed", history: [] });

describe("the input from the run", () => {
  const e = (over: Partial<JournalEntry>): JournalEntry => ({ id: over.id ?? "x", at: over.at ?? "2026-10-27T10:00:00.000Z", tool: "4-reformulate", itemId: "i", itemLabel: "Lines", aiProposal: null, decision: "map_line_bulk", reason: "ok", newAmountM: null, provider: "", model: "", promptVersion: "", chunkTokens: 0, ...over });

  it("counts individual and bulk decisions, step-4 bulk lines, accepted warnings, tax flags and n/m criteria", () => {
    const i = confidenceInput({
      reviews: [
        { label: "Inventory provisions", decided: true, bulk: false },
        { label: "Acquisition costs", decided: true, bulk: true },
        { label: "Open item", decided: false, bulk: false },
      ],
      journal: [e({ id: "b1", mappings: [{} as never, {} as never] })],
      checkRows: [row(check("yoy.jumps", "yoy", "warn", "Large moves"), "confirmed", "Acquisition"), row(check("tax.sanity", "tax", "warn", "Unusual rate")), row(check("bs.balance", "balance", "pass"))],
      provisionalTax: null,
      rating: ratingFor({ ...input, fyEnd: "2019-12-31" }, { files }),
    });
    expect(i).toEqual({
      decided: 2,
      individual: 1,
      bulk: ["Step 3: Acquisition costs", "Step 4: Lines", "Step 4: Lines"],
      acceptedWarnings: [{ title: "Large moves", reason: "Acquisition" }],
      tax: ["Unusual rate: Unusual rate explained"],
      nm: ["ROIC by quintile: No universe snapshot for CY2019 (the calendar year of this fiscal year)."],
    });
    // Diagnostics that are n/m are shown, never counted against confidence.
    expect(confidenceInput({ reviews: [], journal: [], checkRows: [], provisionalTax: null, rating }).nm).toEqual([]);
  });

  it("an undone or reset step-4 bulk confirmation no longer counts; a provisional line with no failing check is a flag", () => {
    const i = confidenceInput({
      reviews: [],
      journal: [e({ id: "b1", at: "2026-10-27T10:00:00.000Z" }), e({ id: "r", decision: "reset_step", at: "2026-10-27T10:01:00.000Z" }), e({ id: "b2", at: "2026-10-27T10:02:00.000Z" }), e({ id: "u", decision: "undo", undoes: "b2", at: "2026-10-27T10:02:05.000Z" })],
      checkRows: [],
      provisionalTax: { amountM: 12.34, accepted: true },
      rating,
    });
    expect(i.bulk).toEqual([]);
    expect(i.tax).toEqual(["Provisional tax line of 12.3 M$ in use."]);
  });
});
