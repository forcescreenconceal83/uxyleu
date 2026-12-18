// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
// Prints step 4's figures for a run file as the desk computes them (defaults from the filing, proposals applied).
//   RUNFILE=scripts/out/abnb-after.run.json npm run demo:nopat
import "./env";
import { readFile } from "node:fs/promises";
import { it } from "vitest";
import { settledRowsFrom } from "@/lib/finance/adjustments";
import { computeReformulation } from "@/lib/finance/reformulation";
import { printedStatement } from "@/lib/filing/statementRows";
import { REFERENCE_ASSUMPTIONS, reformulateState } from "@/lib/reformulate/decisions";
import { dataDefaults } from "@/lib/reformulate/defaults";
import { openLines, proposalsFor, withProposals, withoutLineChoices } from "@/lib/reformulate/lineProposals";
import type { RunFile } from "@/lib/runFile";
import { getRunFacts } from "@/lib/sec/facts";
import { getFilingDocument } from "@/lib/sec/filingDocument";
import { getExtensionFacts } from "@/lib/sec/instance";

it("nopat", async () => {
  const file = JSON.parse(await readFile(process.env.RUNFILE!, "utf8")) as RunFile;
  const f = file.filing;
  const facts = await getRunFacts(Number(f.cik), f.accession);
  const doc = await getFilingDocument(f.cik, f.accession, f.doc);
  const printed = { balance: printedStatement(doc, "balance"), income: printedStatement(doc, "income"), extensions: (await getExtensionFacts(f.cik, f.accession)).facts };
  const rows = settledRowsFrom(file.run);
  const probe = computeReformulation(facts, rows, REFERENCE_ASSUMPTIONS, [], printed);
  const d = dataDefaults({ facts, current: probe.current.statements, prior: probe.prior?.statements ?? null, regime: probe.current.lease.regime.regime, capitalise: !!probe.items.capitalise, fred: null, reclassifiedTaxM: probe.items.reclassifiedTaxM });
  const st = reformulateState(file.run.journal, d.assumptions);
  const first = computeReformulation(facts, rows, st.assumptions, withoutLineChoices(st.choices), printed);
  const r = computeReformulation(facts, rows, st.assumptions, withProposals(st.choices, proposalsFor(openLines(first), file.run.lineProposals ?? {})), printed);
  const c = r.current;
  console.log(JSON.stringify({ company: f.company, nopat: +c.nopat.topDownM.toFixed(1), taxRate: +(c.nopat.taxRate * 100).toFixed(1), mode: st.assumptions.taxMode, provisional: c.provisionalTax?.amountM ?? null, adjustmentsM: c.adjustmentsM, reclassifiedTaxM: c.reclassifiedTaxM, noa: +c.bs.noaM.toFixed(1), open: rows.filter((x) => !x.state.decided).map((x) => x.item.label), blocking: r.blocking }));
});
