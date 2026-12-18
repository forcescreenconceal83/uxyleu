// Writes printed-statement fixtures (test/fixtures/statements/<name>.json): the balance sheet and income
// statement rows as printed in the 10-K, and the company's own XBRL elements from the filing's instance.
// STATEMENTS="ptc-fy2024:857005:0000950170-24-127231:ptc-20240930.htm" npm run fixture:statements
import "./env";
import { mkdir, writeFile } from "node:fs/promises";
import { it } from "vitest";
import { printedStatement } from "@/lib/filing/statementRows";
import { getFilingDocument } from "@/lib/sec/filingDocument";
import { getExtensionFacts } from "@/lib/sec/instance";

const specs = (process.env.STATEMENTS ?? "").split(";").filter(Boolean).map((s) => {
  const [name, cik, accession, doc] = s.split(":");
  return { name, cik, accession, doc };
});

it.each(specs)("statements $name", async ({ name, cik, accession, doc }) => {
  const d = await getFilingDocument(cik, accession, doc);
  const ext = await getExtensionFacts(cik, accession);
  const out = { accession, balance: printedStatement(d, "balance"), income: printedStatement(d, "income"), extensions: ext.facts };
  await mkdir("test/fixtures/statements", { recursive: true });
  await writeFile(`test/fixtures/statements/${name}.json`, JSON.stringify(out));
  console.log(name, out.balance?.rows.length, out.income?.rows.length, out.extensions.length);
});
