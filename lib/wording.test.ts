import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// CLAUDE.md rule 6: no case material in the app. The reference figures are the
// group's own, so no user-facing string says "course" (course method, course
// default, course convention…).
const ROOTS = ["app", "components", "lib"];

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) return sources(p);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [p] : [];
  });
}

describe("wording", () => {
  it('no source file in app/, components/ or lib/ says "course"', () => {
    const hits = ROOTS.flatMap(sources).flatMap((f) =>
      readFileSync(f, "utf8")
        .split("\n")
        .map((line, i) => ({ f, i: i + 1, line }))
        .filter((x) => /\bcourse\b/i.test(x.line)),
    );
    expect(hits.map((h) => `${h.f}:${h.i}: ${h.line.trim()}`)).toEqual([]);
  });

  // Every default names a published source or the 10-K (lib/reformulate/sources.ts), never "our default".
  it('no source file in app/, components/ or lib/ says "Footnote default"', () => {
    const hits = ROOTS.flatMap(sources).filter((f) => /Footnote default/i.test(readFileSync(f, "utf8")));
    expect(hits).toEqual([]);
  });
});
