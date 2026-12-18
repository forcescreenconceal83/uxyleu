// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
// Writes the EPS fixtures of step 8's tests (test/fixtures/eps/<name>.json): the
// EarningsPerShareDiluted rows of EDGAR's companyfacts, nothing else.
// npm run fixture:eps (EPS_FIXTURES="name:cik;…" overrides the demo runs)
import "./env";
import { mkdir, writeFile } from "node:fs/promises";
import { it } from "vitest";
import type { CompanyFactsJson } from "@/lib/finance/facts";
import { EPS_TAG } from "@/lib/report/eps";
import { secFetchJson } from "@/lib/sec/client";
import { companyFactsUrl } from "@/lib/sec/facts";

const specs = (process.env.EPS_FIXTURES ?? "nvda-fy2015:1045810;symc-fy2015:849399;aapl-fy2024:320193;abnb-fy2023:1559720").split(";").filter(Boolean).map((s) => {
  const [name, cik] = s.split(":");
  return { name, cik: Number(cik) };
});

it.each(specs)("EPS fixture $name", async ({ name, cik }) => {
  const json = await secFetchJson<CompanyFactsJson>(companyFactsUrl(cik));
  const concept = json.facts["us-gaap"]?.[EPS_TAG];
  await mkdir("test/fixtures/eps", { recursive: true });
  await writeFile(`test/fixtures/eps/${name}.json`, JSON.stringify({ cik: json.cik, facts: { "us-gaap": concept ? { [EPS_TAG]: concept } : {} } }));
  console.log(name, concept ? Object.values(concept.units).flat().length : 0, "rows");
});
