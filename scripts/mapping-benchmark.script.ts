// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
// Step 4 mapping coverage on held-out companies (docs/mapping-benchmark.md).
// For each company and fiscal year, both periods of the 10-K are mapped three
// ways, with the same lib/ code as the desk:
//   A  XBRL company facts only (no printed lines, no proposals);
//   B  + the printed statements and the code-rule proposals;
//   C  + AI proposals for the lines no rule classifies (BENCH_AI=1 only: model calls).
// A period "ties out with no question" when nothing is left to settle in that
// period, NOA equals net debt + equity within 0.5 M$ and both NOPAT methods
// agree. The unusual-tax check is a tax question, not mapping: it is counted
// apart. Never tune lib/ on these companies (see the doc).
//
//   npm run benchmark:mapping                       # set A, rules only
//   BENCH_SET=B npm run benchmark:mapping
//   BENCH_SET=A,B BENCH_AI=1 npm run benchmark:mapping
import "./env";
import { writeFile } from "node:fs/promises";
import { it } from "vitest";
import { applicability } from "@/lib/finance/applicability";
import type { FactSet, Period } from "@/lib/finance/facts";
import type { PrintedInput } from "@/lib/finance/printedLines";
import { computeReformulation, UNUSUAL_TAX_BLOCK, type PeriodResult, type Reformulation } from "@/lib/finance/reformulation";
import { printedStatement } from "@/lib/filing/statementRows";
import { proposeLineSide } from "@/lib/ai/server";
import { REFERENCE_ASSUMPTIONS } from "@/lib/reformulate/decisions";
import { openLines, proposalsFor, ruleProposal, withProposals, type StoredLineProposal } from "@/lib/reformulate/lineProposals";
import { pickFiscalYear } from "@/lib/run";
import { list10KFilings, lookupTicker } from "@/lib/sec/company";
import { getRunFacts } from "@/lib/sec/facts";
import { getFilingDocument } from "@/lib/sec/filingDocument";
import { getExtensionFacts } from "@/lib/sec/instance";
import { getFaceStatements } from "@/lib/sec/faceStatements";

/** Held-out set A: none used in development (checked against docs/, test/, lib/, data/ and the dev cache). */
export const SET_A: [string, number][] = [
  ["SHW", 2019], ["KO", 2022], ["PG", 2019], ["ITW", 2021], ["MDLZ", 2021],
  ["KMB", 2020], ["PFE", 2016], ["NUE", 2018], ["WMT", 2024], ["ROST", 2023],
  ["HRL", 2022], ["DRI", 2019], ["WM", 2016], ["CSCO", 2018], ["ADBE", 2022],
  ["NFLX", 2021], ["UNP", 2020], ["VZ", 2019], ["DE", 2016], ["MMM", 2017],
  ["TSLA", 2022], ["DG", 2020], ["CRM", 2024], ["TXN", 2015], ["DAL", 2018],
];
/** Held-out set C: measured only after the second round of fixes (face-line fit, statements over several tables). */
export const SET_C: [string, number][] = [
  ["SYY", 2022], ["PCAR", 2019], ["FAST", 2021], ["CLX", 2023], ["HAS", 2018],
  ["PH", 2020], ["LUV", 2017], ["BBY", 2022], ["CPB", 2019], ["INTU", 2021],
  ["AZO", 2023], ["ORLY", 2018], ["TSCO", 2020], ["JWN", 2019], ["YUM", 2022],
  ["HLT", 2017], ["K", 2021], ["ADM", 2019], ["GLW", 2016], ["GRMN", 2023],
  ["XLNX", 2019], ["ADI", 2020], ["SYK", 2018], ["BAX", 2016], ["ZTS", 2022],
];
/** Held-out set D: the last mapping round (the filing's own statement structure), measured once. */
export const SET_D: [string, number][] = [
  ["AME", 2017], ["ROK", 2021], ["HUBB", 2016], ["GGG", 2022], ["LII", 2019],
  ["CHD", 2023], ["MKC", 2018], ["SJM", 2021], ["ULTA", 2022], ["WSM", 2017],
  ["CMG", 2020], ["DPZ", 2018], ["CTAS", 2023], ["CPRT", 2016], ["RMD", 2021],
  ["EW", 2015], ["IDXX", 2019], ["TER", 2022], ["EXPD", 2017], ["ODFL", 2023],
];
/** Held-out set B: measured only after a fix made on what set A showed. */
export const SET_B: [string, number][] = [
  ["ORCL", 2022], ["PEP", 2019], ["ECL", 2021], ["CVX", 2017], ["TGT", 2023],
  ["LOW", 2020], ["ADSK", 2023], ["QCOM", 2018], ["CMI", 2022], ["UPS", 2019],
  ["FDX", 2021], ["ABT", 2016], ["CL", 2024], ["WHR", 2020], ["MO", 2018],
  ["GIS", 2022], ["LLY", 2015], ["NTGR", 2019], ["HSY", 2021], ["EMR", 2017],
  ["KR", 2022], ["BKNG", 2019], ["MDT", 2023], ["DHR", 2016], ["MAR", 2018],
];

interface PeriodScore {
  end: string;
  a: boolean;
  b: boolean;
  c: boolean | null;
  /** Lines B settled with the section default (an unnamed remainder, to confirm). */
  sectionDefaults: number;
  /** Lines B settled with a word rule. */
  rules: number;
  /** Lines C settled with an AI proposal. */
  ai: number;
  unusualTax: boolean;
  left: string[];
  /** Where the face lines came from (set D onwards): the filing's structure, or the company-facts fit. */
  reader?: string;
  /** Sections left with an unnamed remainder after the last stage. */
  remainders?: number;
}

interface CompanyScore {
  set: string;
  ticker: string;
  fy: number;
  name: string;
  sic: string | null;
  accession: string | null;
  excluded?: string;
  error?: string;
  periods: PeriodScore[];
  /** The AI proposals made (stage C): the line as printed, the side, the confidence and whether code found the quote. */
  aiProposals?: { key: string; label: string; side: string; confidence: number; quoteVerified: boolean; model: string }[];
}

const ai = process.env.BENCH_AI === "1";
const sets = (process.env.BENCH_SET ?? "A").split(",").map((s) => s.trim().toUpperCase());

/** Mapping questions left in one period (the tax check is not a mapping question). */
function leftIn(r: Reformulation, p: PeriodResult): string[] {
  const out = p.statements.issues.filter((i) => !i.settled).map((i) => i.text);
  if (!p.bs.tieOut.ok) out.push(`NOA and total capital differ by ${p.bs.tieOut.differenceM.toFixed(1)} M$`);
  if (Math.abs(p.nopat.checkM) > 0.05) out.push(`NOPAT methods differ by ${p.nopat.checkM.toFixed(1)} M$`);
  if (p.period === "current") out.push(...r.blocking.filter((b) => b !== UNUSUAL_TAX_BLOCK && !out.includes(b) && !/^NOA and net debt|^Top-down/.test(b)));
  return out;
}
const periodsOf = (r: Reformulation) => [r.current, r.prior].filter((p): p is PeriodResult => !!p);

async function score(set: string, ticker: string, fy: number): Promise<CompanyScore> {
  const base: CompanyScore = { set, ticker, fy, name: "", sic: null, accession: null, periods: [] };
  const match = await lookupTicker(ticker);
  if (!match) return { ...base, error: "ticker not found" };
  const company = await list10KFilings(match.cik);
  const out: CompanyScore = { ...base, name: company.name, sic: company.sic };
  if (applicability(company.sic).kind !== "operating") return { ...out, excluded: `SIC ${company.sic}` };
  const filing = pickFiscalYear(company.filings, fy);
  if (!filing) return { ...out, error: `no 10-K for FY${fy}` };
  out.accession = filing.accessionNumber;
  let facts: FactSet;
  try {
    facts = await getRunFacts(match.cik, filing.accessionNumber);
  } catch (e) {
    return { ...out, error: (e as Error).message };
  }
  const doc = await getFilingDocument(String(match.cik), filing.accessionNumber, filing.primaryDocument);
  const ext = await getExtensionFacts(String(match.cik), filing.accessionNumber).catch(() => ({ instance: null, facts: [], leaseLocations: [] }));
  // The filing's own statement structure (inline XBRL, linkbases, SEC rendered statements), from set D on.
  const withFace = set === "D";
  const face = withFace ? await getFaceStatements(String(match.cik), filing.accessionNumber, filing.primaryDocument, [facts.periodEnd, ...(facts.priorEnd ? [facts.priorEnd] : [])]).catch(() => null) : null;
  const printed: PrintedInput = { balance: printedStatement(doc, "balance"), income: printedStatement(doc, "income"), extensions: ext.facts, face: face ? { balance: face.balance, income: face.income } : null };

  const A = computeReformulation(facts, [], REFERENCE_ASSUMPTIONS);
  const first = computeReformulation(facts, [], REFERENCE_ASSUMPTIONS, [], printed);
  const open = openLines(first);
  const ruled = proposalsFor(open, {});
  const B = computeReformulation(facts, [], REFERENCE_ASSUMPTIONS, withProposals([], ruled), printed);

  let C: Reformulation | null = null;
  const stored: Record<string, StoredLineProposal> = {};
  if (ai) {
    for (const o of open.filter((x) => x.kind === "side" && x.line.printed && (!ruleProposal(x) || ruleProposal(x)!.needsConfirm))) {
      const pr = o.line.printed!;
      try {
        const { value } = await proposeLineSide(String(match.cik), filing.accessionNumber, filing.primaryDocument, { key: o.key, label: pr.label, section: o.section, amountAsPrinted: pr.raw ?? String(o.valueM), unit: pr.scale, blockIndex: pr.blockIndex, page: pr.page, tag: o.tag, parent: o.line.face?.parentLabel ?? null }, false);
        stored[o.key] = value;
        (out.aiProposals ??= []).push({ key: o.key, label: pr.label, side: value.side, confidence: value.confidence, quoteVerified: value.quoteVerified, model: value.model });
      } catch (e) {
        console.log(ticker, o.label, "AI failed:", (e as Error).message);
      }
    }
    C = computeReformulation(facts, [], REFERENCE_ASSUMPTIONS, withProposals([], proposalsFor(open, stored)), printed);
  }

  for (const [i, pa] of periodsOf(A).entries()) {
    const pb = periodsOf(B)[i];
    const pc = C ? periodsOf(C)[i] : null;
    const per = pb.period as Period;
    const mine = ruled.filter((p) => p.choice.period === per);
    out.periods.push({
      end: pa.end,
      a: leftIn(A, pa).length === 0,
      b: leftIn(B, pb).length === 0,
      c: pc ? leftIn(C!, pc).length === 0 : null,
      sectionDefaults: mine.filter((p) => p.needsConfirm).length,
      rules: mine.filter((p) => !p.needsConfirm).length,
      ai: Object.keys(stored).filter((k) => k.startsWith(`side:${per}:`)).length,
      unusualTax: pa.taxSanity.unusual,
      left: leftIn(C ?? B, pc ?? pb),
      reader: withFace ? (pb.statements.structure.balance === "company facts" ? "fallback (company facts + printed tables)" : pb.statements.structure.balance) : undefined,
      remainders: (pc ?? pb).statements.sections.filter((x) => x.residual).length,
    });
  }
  return out;
}

const pct = (n: number, d: number) => (d ? `${((100 * n) / d).toFixed(0)}%` : "—");

function report(rows: CompanyScore[]): string {
  const lines: string[] = [];
  for (const set of sets) {
    const mine = rows.filter((r) => r.set === set);
    const periods = mine.flatMap((r) => r.periods);
    const n = periods.length;
    lines.push(`### Set ${set} (${mine.length} companies, ${n} periods)`, "");
    lines.push("| Stage | Periods that tie out with no question |", "|---|---|");
    const count = (f: (p: PeriodScore) => boolean) => `${periods.filter(f).length} / ${n} (${pct(periods.filter(f).length, n)})`;
    lines.push(`| A · XBRL company facts only | ${count((p) => p.a)} |`);
    lines.push(`| B · + printed lines and rule proposals, section defaults counted as settled | ${count((p) => p.b)} |`);
    lines.push(`| B strict · section defaults counted as questions | ${count((p) => p.b && p.sectionDefaults === 0)} |`);
    lines.push(ai ? `| C · + AI proposals | ${count((p) => !!p.c)} |` : "| C · + AI proposals | not run (BENCH_AI=1) |");
    if (ai) lines.push(`| C strict · section defaults counted as questions | ${count((p) => !!p.c && p.sectionDefaults === 0)} |`);
    const sd = periods.reduce((s, p) => s + p.sectionDefaults, 0);
    if (set === "D") {
      lines.push("", "| Reader of the balance sheet | Periods | B · rules | B strict | C · with AI | C strict | Unnamed remainders (sections) |", "|---|---|---|---|---|---|---|");
      for (const rd of [...new Set(periods.map((p) => p.reader ?? "—"))]) {
        const q = periods.filter((p) => (p.reader ?? "—") === rd);
        const c = (f: (p: PeriodScore) => boolean) => `${q.filter(f).length} / ${q.length}`;
        lines.push(`| ${rd} | ${q.length} | ${c((p) => p.b)} | ${c((p) => p.b && p.sectionDefaults === 0)} | ${ai ? c((p) => !!p.c) : "—"} | ${ai ? c((p) => !!p.c && p.sectionDefaults === 0) : "—"} | ${q.reduce((t, p) => t + (p.remainders ?? 0), 0)} |`);
      }
      lines.push("", `Periods with at least one unnamed remainder: ${periods.filter((p) => (p.remainders ?? 0) > 0).length} / ${n}.`);
    }
    lines.push("", `Rule proposals used: ${periods.reduce((s, p) => s + p.rules, 0)} word rules, ${sd} section defaults (an unnamed remainder treated as operating, to be confirmed by the analyst); AI proposals: ${periods.reduce((s, p) => s + p.ai, 0)}. Unusual tax rate (a tax question, not counted above): ${periods.filter((p) => p.unusualTax).length} periods.`, "");
    lines.push("| Company | FY | Accession | SIC | Periods (end: A/B/C) | Left after the last stage |", "|---|---|---|---|---|---|");
    for (const r of mine) {
      const ps = r.periods.map((p) => `${p.end}: ${p.a ? "✓" : "✗"}/${p.b ? "✓" : "✗"}/${p.c === null ? "–" : p.c ? "✓" : "✗"}${p.reader ? ` · ${p.reader}` : ""}`).join("<br>");
      const left = r.error ?? r.excluded ?? [...new Set(r.periods.flatMap((p) => p.left))].join("; ").replace(/\|/g, "/");
      lines.push(`| ${r.name} (${r.ticker}) | ${r.fy} | ${r.accession ?? "—"} | ${r.sic ?? "—"} | ${ps || "—"} | ${left || "—"} |`);
    }
    lines.push("");
  }
  return lines.join("\n");
}

it(
  "mapping benchmark",
  async () => {
    const rows: CompanyScore[] = [];
    for (const set of sets) {
      for (const [ticker, fy] of set === "A" ? SET_A : set === "B" ? SET_B : set === "C" ? SET_C : SET_D) {
        try {
          rows.push(await score(set, ticker, fy));
        } catch (e) {
          rows.push({ set, ticker, fy, name: ticker, sic: null, accession: null, error: (e as Error).message, periods: [] });
        }
        console.log(set, ticker, fy, JSON.stringify(rows.at(-1)!.periods.map((p) => [p.a, p.b, p.c])), rows.at(-1)!.error ?? rows.at(-1)!.excluded ?? "");
      }
    }
    const file = process.env.BENCH_OUT ?? `scripts/out/mapping-benchmark-${sets.join("")}${ai ? "-ai" : ""}.md`;
    await writeFile(file, `Generated ${new Date().toISOString()} by npm run benchmark:mapping (BENCH_SET=${sets.join(",")}, BENCH_AI=${ai ? 1 : 0}).\n\n${report(rows)}`);
    await writeFile(file.replace(/\.md$/, ".json"), JSON.stringify(rows, null, 1));
    console.log("written", file);
  },
);
