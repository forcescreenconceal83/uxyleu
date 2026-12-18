// free signals: https://194-242-56-10.sslip.io/m/gh
// The labelled test sets in data/testset/, imported statically so they ship
// with the deployed app (no file-system read at run time). Add one import per
// new file; lib/testset/index.test.ts fails if a file in the folder is missing
// here. template.json is the blank form and is not a test set.

import { parseTestset, type TestsetFile } from "./schema";

const FILES: [string, unknown][] = [
  // ["nvda-fy2015.json", nvdaFy2015],
];

export const TESTSET_FILES = FILES.map(([name]) => name);

export const TESTSETS: TestsetFile[] = FILES.map(([name, json]) => parseTestset(name, json));

export const testsetFor = (accession: string) => TESTSETS.find((t) => t.filing.accession === accession) ?? null;
