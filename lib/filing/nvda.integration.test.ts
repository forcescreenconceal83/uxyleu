// free signals: https://194-242-56-10.sslip.io/m/gh
// Runs only when NVDA_10K_HTML points at a local copy of nvda-2015x10k.htm
// (accession 0001045810-15-000036). Filings are never committed to the repo.

import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { REFERENCE_ITEMS } from "../reference/nvda-fy2015";
import { parseFiling, sectionAt } from "./document";

const path = process.env.NVDA_10K_HTML;
const enabled = !!path && existsSync(path);

const EXPECTED_SECTION: Record<string, string> = {
  "inv-provisions": "item-7",
  "inv-sold": "item-7",
  "gain-sale": "stmt-cash-flows",
  leases: "note-12",
  "acq-costs": "note-16",
};

describe.skipIf(!enabled)("NVIDIA FY2015 10-K (local copy)", () => {
  const doc = enabled ? parseFiling(readFileSync(path!, "utf8")) : null!;

  it("numbers every page but the cover", () => {
    expect(doc.stats.numberedPages).toBe(doc.stats.pages - 1);
    expect(doc.pages[1].label).toBe("2");
  });

  it("finds Item 7, the cash flow statement and Notes 1-17", () => {
    expect(doc.sections.find((s) => s.id === "item-7")).toMatchObject({ pageFrom: "26", pageTo: "40" });
    expect(doc.sections.find((s) => s.id === "stmt-cash-flows")).toMatchObject({ pageFrom: "51" });
    expect(doc.sections.filter((s) => s.kind === "note").map((s) => Number(s.number))).toEqual(
      Array.from({ length: 17 }, (_, i) => i + 1),
    );
  });

  for (const item of REFERENCE_ITEMS) {
    it(`places "${item.short}" on p.${item.source.page} in ${EXPECTED_SECTION[item.id]}`, () => {
      const src = item.source;
      const hits = doc.blocks
        .map((b, i) => ({ b, i }))
        .filter(({ b }) =>
          src.kind === "sentence"
            ? b.kind === "text" && b.text.includes(src.text)
            : b.kind === "table" &&
              b.rows.some((r) => r.some((c) => c.replace(/^\$/, "") === src.raw)) &&
              b.rows.some((r) => r.some((c) => c.startsWith(src.rows.find((x) => x.highlight)!.label))),
        );
      const onPage = hits.find(({ b }) => b.page === String(src.page));
      expect(onPage, `not found on printed page ${src.page}`).toBeTruthy();
      expect(sectionAt(doc.sections, onPage!.i)?.id).toBe(EXPECTED_SECTION[item.id]);
    });

    if (item.supporting) {
      it(`places the supporting sentence for "${item.short}" on p.${item.supporting.page}`, () => {
        const i = doc.blocks.findIndex((b) => b.kind === "text" && b.text.includes(item.supporting!.text));
        expect(doc.blocks[i]?.page).toBe(String(item.supporting!.page));
        expect(sectionAt(doc.sections, i)?.id).toBe("item-7");
      });
    }
  }
});
