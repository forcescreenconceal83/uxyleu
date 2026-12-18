// free signals: https://194-242-56-10.sslip.io/m/gh
// Time to open step 4's server data (what the desk fetches in parallel): facts, the parsed 10-K, the
// company's extension elements, the face statements. Cold = empty server cache (SERVER_CACHE_DIR).
import "./env";
import { it } from "vitest";
import { getRunFacts } from "@/lib/sec/facts";
import { getFilingDocument } from "@/lib/sec/filingDocument";
import { getExtensionFacts } from "@/lib/sec/instance";
import { getFaceStatements } from "@/lib/sec/faceStatements";

const CASES = [
  { name: "PTC FY2024 (inline XBRL)", cik: "857005", acc: "0000950170-24-127231", doc: "ptc-20240930.htm", ends: ["2024-09-30", "2023-09-30"] },
  { name: "NVIDIA FY2015 (linkbases)", cik: "1045810", acc: "0001045810-15-000036", doc: "nvda-2015x10k.htm", ends: ["2015-01-25", "2014-01-26"] },
];
it("timing", async () => {
  for (const c of CASES) {
    for (const pass of ["cold", "cached"]) {
      const t0 = Date.now();
      const [, , , face] = await Promise.all([getRunFacts(Number(c.cik), c.acc), getFilingDocument(c.cik, c.acc, c.doc), getExtensionFacts(c.cik, c.acc), getFaceStatements(c.cik, c.acc, c.doc, c.ends)]);
      console.log(`TIMING ${c.name} ${pass}: ${Date.now() - t0} ms · face from ${face.sources.balance}, ${face.requests} SEC requests for the structure`);
    }
  }
});
