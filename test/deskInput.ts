// free signals: https://194-242-56-10.sslip.io/m/gh
// A fixture company as the desk computes it in step 4: the XBRL facts, the printed statements, the face
// structure (with its Notes parts) and the 10-K's text blocks (test/fixtures/text: the blocks that can say
// where an item is reported, at their own index; the others left empty).
import { readFileSync } from "node:fs";
import type { FactSet } from "../lib/finance/facts";
import type { PrintedInput } from "../lib/finance/printedLines";
import type { FaceSet } from "../lib/filing/faceStatements";
import type { ContentBlock } from "../lib/filing/pages";
import type { RunFile } from "../lib/runFile";

const read = <T,>(p: string): T | undefined => {
  try {
    return JSON.parse(readFileSync(p, "utf8")) as T;
  } catch {
    return undefined;
  }
};

export const factsOf = (n: string) => read<FactSet>(`test/fixtures/xbrl/${n}.json`)!;

export function textOf(n: string): ContentBlock[] {
  const t = read<{ total: number; blocks: { i: number; b: ContentBlock }[] }>(`test/fixtures/text/${n}.json`);
  if (!t) return [];
  const blocks: ContentBlock[] = Array.from({ length: t.total }, () => ({ kind: "text", text: "", bold: false, pageIndex: 0, page: null }));
  for (const { i, b } of t.blocks) blocks[i] = b;
  return blocks;
}

/** The printed input step 4 receives; `text: false` leaves the filing's wording out, `face: false` its structure. */
export function printedOf(n: string, opts: { text?: boolean; face?: boolean } = {}): PrintedInput {
  const printed = read<PrintedInput>(`test/fixtures/statements/${n}.json`) ?? { balance: null, income: null, extensions: [] };
  const face = opts.face === false ? null : (read<FaceSet>(`test/fixtures/face/${n}.json`) ?? null);
  return { ...printed, face, ...(opts.text === false ? {} : { text: { blocks: textOf(n) } }) };
}

/** Intel FY2025: a test run transcribed by hand from the 10-K (test/fixtures/runs/intc-fy2025.json), not AI output. */
export const intcRun = () => structuredClone(read<RunFile>("test/fixtures/runs/intc-fy2025.json")!.run);
