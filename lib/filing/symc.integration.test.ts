// free signals: https://194-242-56-10.sslip.io/m/gh
// Runs only when SYMC_10K_HTML points at a local copy of symc4315-10k.htm
// (accession 0000849399-15-000007). Filings are never committed to the repo.
// Checks that every Symantec reference row is printed verbatim on its page.

import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { TableRowSource } from "../reference/nvda-fy2015";
import { SYMC_REFERENCE_ITEMS } from "../reference/symc-fy2015";
import { detectLeaseRegime } from "./leaseRegime";
import { parseFiling, sectionAt } from "./document";

const path = process.env.SYMC_10K_HTML;
const enabled = !!path && existsSync(path);

const EXPECTED_SECTION: Record<string, string> = { "symc-restructuring": "stmt-income", "symc-leases": "note-7" };

describe.skipIf(!enabled)("Symantec FY2015 10-K (local copy)", () => {
  const doc = enabled ? parseFiling(readFileSync(path!, "utf8")) : null!;

  /** The table on `page` containing every listed row exactly as stored (label + values). */
  const findTable = (src: TableRowSource) =>
    doc.blocks
      .map((b, i) => ({ b, i }))
      .find(
        ({ b }) =>
          b.kind === "table" &&
          b.page === String(src.page) &&
          src.rows.every((row) => b.rows.some((r) => r[0] === row.label && row.values.every((v, k) => r[k + 1] === v))),
      );

  for (const item of SYMC_REFERENCE_ITEMS) {
    const src = item.source as TableRowSource;
    it(`prints every "${item.short}" row verbatim on p.${src.page} in ${EXPECTED_SECTION[item.id]}`, () => {
      const hit = findTable(src);
      expect(hit, `rows not found on printed page ${src.page}`).toBeTruthy();
      expect(sectionAt(doc.sections, hit!.i)?.id).toBe(EXPECTED_SECTION[item.id]);
      const caption = doc.blocks.slice(Math.max(0, hit!.i - 2), hit!.i + 1).some((b) =>
        b.kind === "text" ? b.text === src.caption : b.rows.some((r) => r.join(" ").includes(src.caption ?? "")),
      );
      expect(caption, "caption not printed just above the rows").toBe(true);
    });
    if (item.detail) {
      it(`prints the Note detail for "${item.short}" on p.${item.detail.page}`, () => {
        const hit = findTable(item.detail!);
        expect(hit).toBeTruthy();
        expect(sectionAt(doc.sections, hit!.i)?.id).toBe("note-6");
      });
    }
  }

  it("is a pre-ASC 842 year (leases off the balance sheet)", () => {
    expect(detectLeaseRegime(doc, "2015-04-03")).toMatchObject({ regime: "asc840", basis: "confirmed" });
  });
});
