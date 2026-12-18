// Runs only when INTC_10K_HTML points at a local copy of intc-20241228.htm
// (accession 0000050863-25-000009): an annual-report layout with no "Item"
// headings, headings set in one-row tables and a cross-reference index.

import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseFiling } from "./document";

const path = process.env.INTC_10K_HTML;
const enabled = !!path && existsSync(path);

describe.skipIf(!enabled)("Intel FY2024 10-K (local copy)", () => {
  const doc = enabled ? parseFiling(readFileSync(path!, "utf8")) : null!;
  const byId = (id: string) => doc.sections.find((s) => s.id === id);

  it("takes MD&A, market risk and Item 8 from the cross-reference index", () => {
    expect(byId("item-7")).toMatchObject({ pageFrom: "13", pageTo: "30", via: "cross-reference" });
    expect(byId("item-7a")).toMatchObject({ pageFrom: "47", pageTo: "48" });
    expect(byId("item-8")).toMatchObject({ pageFrom: "53", pageTo: "101" });
  });

  it("finds the five statements and Notes 1-19", () => {
    expect(doc.sections.filter((s) => s.kind === "statement")).toHaveLength(5);
    expect(byId("stmt-cash-flows")).toMatchObject({ pageFrom: "60" });
    expect(doc.sections.filter((s) => s.kind === "note").map((s) => Number(s.number))).toEqual(Array.from({ length: 19 }, (_, i) => i + 1));
    expect(byId("note-19")).toMatchObject({ pageTo: "101" });
  });
});
