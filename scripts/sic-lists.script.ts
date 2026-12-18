// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
// Writes data/peers/sic-lists.json: EDGAR's company list for every 4-digit SIC code of the demo
// companies' industry groups (step 6 reads it first, whatever its age; lib/peers/sicSnapshot.ts).
// EDGAR's company search can take 30–45 s per page: a full run can take an hour. The file is written
// after each code, so an interrupted run resumes where it stopped (REFRESH=1 reads every code again);
// a list marked "recheck" is read again. A page that is not EDGAR's Atom feed is an error, never an
// empty list (lib/peers/sec.ts fetchSicCiks).
//   npm run data:sic-lists                    (GROUPS="367,737" to read only some groups)
import "./env";
import { readFile, writeFile } from "node:fs/promises";
import { it } from "vitest";
import { fetchSicCiks } from "@/lib/peers/sec";
import { SecUpstreamError } from "@/lib/sec/client";
import type { SicListsFile } from "@/lib/peers/sicSnapshot";

// The demo companies' groups, from each company's SIC code in data.sec.gov/submissions (checked 2026-11-16):
// NVIDIA 3674 → 367x; Apple 3571 → 357x; Starbucks 5810, McDonald's 5812 → 581x; Airbnb 7340 → 734x;
// Meta 7370, Gen Digital (Symantec) 7372 → 737x.
const DEMO_GROUPS = ["357", "367", "581", "734", "737"];
const PATH = "data/peers/sic-lists.json";

it("sic lists", async () => {
  const groups = process.env.GROUPS ? process.env.GROUPS.split(",") : DEMO_GROUPS;
  const file: SicListsFile = JSON.parse(await readFile(PATH, "utf8"));
  const today = new Date().toISOString().slice(0, 10);
  const t0 = Date.now();
  const failed: string[] = [];
  for (const g of groups) {
    for (let d = 0; d < 10; d++) {
      const sic = `${g}${d}`;
      // A list marked "recheck" (read before the Atom check, e.g. an empty one) is read again.
      if (file.lists[sic] && !file.lists[sic].recheck && !process.env.REFRESH) {
        console.log(`${sic}: kept (stored on ${file.lists[sic].storedOn})`);
        continue;
      }
      const t = Date.now();
      let got: Awaited<ReturnType<typeof fetchSicCiks>> | null = null;
      for (let attempt = 1; attempt <= 2 && !got; attempt++) {
        try {
          got = await fetchSicCiks(sic);
        } catch (e) {
          if (!(e instanceof SecUpstreamError)) throw e;
          console.log(`${sic}: ${e.message}${attempt === 1 ? ", retrying" : ", skipped (run the script again to fill it)"}`);
        }
      }
      if (!got) {
        failed.push(sic);
        continue;
      }
      file.lists[sic] = { ciks: got.ciks.sort((a, b) => a - b), storedOn: today, pages: got.pages, complete: got.complete };
      file.lists = Object.fromEntries(Object.entries(file.lists).sort(([a], [b]) => a.localeCompare(b)));
      // "groups": the 3-digit groups whose ten codes are all in the file.
      file.groups = [...new Set([...file.groups, ...groups])].filter((x) => Array.from({ length: 10 }, (_, i) => `${x}${i}`).every((s) => file.lists[s])).sort();
      await writeFile(PATH, JSON.stringify(file, null, 1) + "\n");
      console.log(`${sic}: ${got.ciks.length} companies, ${got.pages} page(s)${got.complete ? "" : " (page limit reached)"}, ${((Date.now() - t) / 1000).toFixed(0)} s — total ${((Date.now() - t0) / 60000).toFixed(1)} min`);
    }
  }
  console.log(`done in ${((Date.now() - t0) / 60000).toFixed(1)} min${failed.length ? `; not read: ${failed.join(", ")}` : ""}`);
  if (failed.length) throw new Error(`EDGAR did not answer for SIC ${failed.join(", ")}: run the script again to fill them.`);
});
