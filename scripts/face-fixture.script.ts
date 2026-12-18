// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
// Writes face-statement fixtures (test/fixtures/face/<name>.json): the balance sheet and income
// statement as the filing's own XBRL structure gives them (lib/sec/faceStatements.ts), for the two
// period ends of the matching XBRL fixture.
//   FACE="ptc-fy2024:857005:0000950170-24-127231:ptc-20240930.htm" npm run fixture:face
import "./env";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { it } from "vitest";
import { getFaceStatements } from "@/lib/sec/faceStatements";

const specs = (process.env.FACE ?? "").split(";").filter(Boolean).map((s) => {
  const [name, cik, accession, doc] = s.split(":");
  return { name, cik, accession, doc };
});

it.each(specs)("face $name", async ({ name, cik, accession, doc }) => {
  const facts = JSON.parse(await readFile(`test/fixtures/xbrl/${name}.json`, "utf8")) as { periodEnd: string; priorEnd: string | null };
  const f = await getFaceStatements(cik, accession, doc, [facts.periodEnd, ...(facts.priorEnd ? [facts.priorEnd] : [])]);
  await mkdir("test/fixtures/face", { recursive: true });
  await writeFile(`test/fixtures/face/${name}.json`, JSON.stringify({ balance: f.balance, income: f.income, ...(f.incomeDetail ? { incomeDetail: f.incomeDetail } : {}), sources: f.sources }));
  console.log(name, f.sources, f.balance?.lines.length, f.income?.lines.length);
});
