// Writes trimmed XBRL fixtures (test/fixtures/xbrl/<name>.json) with the tags step 4 reads.
// FIXTURES="abnb-fy2023:1559720:0001559720-24-000006;ptc-fy2024:857005:0000950170-24-127231" npm run fixture:xbrl
import "./env";
import { writeFile } from "node:fs/promises";
import { it } from "vitest";
import { trimFacts, type CompanyFactsJson } from "@/lib/finance/facts";
import { ALL_TAGS } from "@/lib/finance/tags";
import { secFetchJson } from "@/lib/sec/client";
import { companyFactsUrl } from "@/lib/sec/facts";

const specs = (process.env.FIXTURES ?? "").split(";").filter(Boolean).map((s) => {
  const [name, cik, accession] = s.split(":");
  return { name, cik: Number(cik), accession };
});

it.each(specs)("fixture $name", async ({ name, cik, accession }) => {
  const url = companyFactsUrl(cik);
  const json = await secFetchJson<CompanyFactsJson>(url);
  const set = trimFacts(json, accession, { url, fetchedAt: new Date().toISOString() }, ALL_TAGS);
  await writeFile(`test/fixtures/xbrl/${name}.json`, JSON.stringify(set));
  console.log(name, set.facts.length, "facts", set.periodEnd);
});
