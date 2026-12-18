// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
// Records the SEC inputs of a step-6 peer proposal (test/fixtures/peers/<name>-proposal.json): the
// companies listed under the run's SIC code (and its group when needed), the revenue frames of the
// ranked candidates and the submissions read, trimmed to the 10-K list. Prints the proposal.
//   PEERS="nvda-fy2015:3674;sbux-fy2024:5810" npm run fixture:peers
// The run's figures come from its XBRL fixture (test/fixtures/xbrl/<name>.json).
import "./env";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { it } from "vitest";
import type { FactSet } from "@/lib/finance/facts";
import { mapStatements } from "@/lib/finance/mapping";
import { proposal } from "@/lib/peers/propose";
import { proposalInputs } from "@/lib/peers/sec";
import { fitFrom } from "@/lib/checks/applicability";
import { trimFacts, type CompanyFactsJson } from "@/lib/finance/facts";
import { ALL_TAGS } from "@/lib/finance/tags";
import { printedStatement } from "@/lib/filing/statementRows";
import { peerFigures } from "@/lib/peers/basic";
import { publicFloatFrom } from "@/lib/roic/publicFloat";
import { secFetchJson } from "@/lib/sec/client";
import { list10KFilings } from "@/lib/sec/company";
import { getFaceStatements } from "@/lib/sec/faceStatements";
import { companyFactsUrl } from "@/lib/sec/facts";
import { getFilingDocument } from "@/lib/sec/filingDocument";
import { getExtensionFacts } from "@/lib/sec/instance";

const specs = (process.env.PEERS ?? "").split(";").filter(Boolean).map((s) => {
  const [name, sic] = s.split(":");
  return { name, sic };
});

it.each(specs)("peers $name", async ({ name, sic }) => {
  const facts = JSON.parse(await readFile(`test/fixtures/xbrl/${name}.json`, "utf8")) as FactSet;
  const st = mapStatements(facts, "current")!;
  const sub = await list10KFilings(facts.cik);
  const run = { cik: facts.cik, name: sub.name, sic, sicDescription: sub.sicDescription, periodEnd: facts.periodEnd, revenueM: st.revenue.valueM };
  const { inputs, group, ranked } = await proposalInputs(run);
  await mkdir("test/fixtures/peers", { recursive: true });
  const filers = Object.fromEntries(Object.entries(inputs.filers).map(([k, f]) => [k, { ...f, tenKs: f.tenKs.map((t) => ({ ...t, url: "" })) }]));
  await writeFile(`test/fixtures/peers/${name}-proposal.json`, JSON.stringify({ ...inputs, filers, group }));
  const p = proposal(run, group, ranked, inputs.filers);
  console.log(name, group, run.revenueM);
  for (const x of p.peers) console.log("  peer", x.cik, x.ticker, x.name, x.sic, x.revenueM.toFixed(1), x.filing.accession, x.filing.primaryDocument, x.filing.reportDate);
  for (const x of p.bench.slice(0, 6)) console.log("  bench", x.cik, x.ticker, x.name, x.revenueM.toFixed(1));
  for (const x of p.rejected) console.log("  out", x.cik, x.name, x.reason);
}, 600_000);

// Peer filings for the basic-mode tests: the XBRL, face-statement and printed-statement fixtures
// (the same files as fixture:xbrl / fixture:face / fixture:statements) and the public-float slice.
//   PEER_FILINGS="amd-fy2014:2488:0001193125-15-054362:d871455d10k.htm:3674" npm run fixture:peers
const filings = (process.env.PEER_FILINGS ?? "").split(";").filter(Boolean).map((s) => {
  const [name, cik, accession, doc, sic] = s.split(":");
  return { name, cik, accession, doc, sic };
});

it.each(filings)("peer filing $name", async ({ name, cik, accession, doc, sic }) => {
  const url = companyFactsUrl(cik);
  const json = await secFetchJson<CompanyFactsJson & { facts: { dei?: { EntityPublicFloat?: unknown } } }>(url);
  const facts = trimFacts(json, accession, { url, fetchedAt: new Date().toISOString() }, ALL_TAGS);
  const ends = [facts.periodEnd, ...(facts.priorEnd ? [facts.priorEnd] : [])];
  const face = await getFaceStatements(cik, accession, doc, ends);
  const d = await getFilingDocument(cik, accession, doc);
  const ext = await getExtensionFacts(cik, accession);
  const statements = { accession, balance: printedStatement(d, "balance"), income: printedStatement(d, "income"), extensions: ext.facts, leaseLocations: ext.leaseLocations };
  await writeFile(`test/fixtures/xbrl/${name}.json`, JSON.stringify(facts));
  await writeFile(`test/fixtures/face/${name}.json`, JSON.stringify({ balance: face.balance, income: face.income, sources: face.sources }));
  await writeFile(`test/fixtures/statements/${name}.json`, JSON.stringify(statements));
  const dei = { facts: { dei: { EntityPublicFloat: json.facts.dei?.EntityPublicFloat } } } as Parameters<typeof publicFloatFrom>[0];
  const rows = (dei.facts.dei?.EntityPublicFloat?.units.USD ?? []).filter((r) => r.accn === accession);
  await writeFile(`test/fixtures/peers/${name}-float.json`, JSON.stringify({ facts: { dei: { EntityPublicFloat: { units: { USD: rows } } } } }));
  const f = peerFigures({ facts, printed: { ...statements, face }, sic, publicFloat: publicFloatFrom(dei, accession), fred: null, fit: fitFrom(sic, facts) }, { cik: Number(cik), name, ticker: null, filingUrl: null });
  console.log(name, face.sources, JSON.stringify({ rev: f.revenueM, ni: f.netIncomeM, nopat: f.nopatM, noa: f.noaM, tie: f.tieOutM, nm: f.nm, nopatMargin: f.nopatMargin, turnover: f.turnover, roic: f.roic, wacc: f.wacc, ee: f.economicEarnings }));
  for (const n of f.notes) console.log("   ", n);
}, 600_000);
