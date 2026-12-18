import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { faceFromInline, faceFromLinkbase, faceFromRPages, filingSummary, statementKindOf, type FaceSet } from "../filing/faceStatements";
import { instanceFacts } from "../filing/instance";
import { readLinkbases } from "../filing/linkbase";
import { REFERENCE_ASSUMPTIONS } from "../reformulate/decisions";
import { openLines, proposalsFor, ruleSide, withProposals, withoutLineChoices } from "../reformulate/lineProposals";
import type { FactSet } from "./facts";
import type { PrintedInput } from "./printedLines";
import { computeReformulation } from "./reformulation";
import { faceSections } from "./structureMapping";

const load = (n: string) => ({
  facts: JSON.parse(readFileSync(`test/fixtures/xbrl/${n}.json`, "utf8")) as FactSet,
  printed: JSON.parse(readFileSync(`test/fixtures/statements/${n}.json`, "utf8")) as PrintedInput,
  face: JSON.parse(readFileSync(`test/fixtures/face/${n}.json`, "utf8")) as FaceSet & { sources: Record<string, string> },
});

/** Step 4 as the desk runs it: the filing's structure, then the rule proposals applied. */
function desk(n: string) {
  const { facts, printed, face } = load(n);
  const input = { ...printed, face };
  const first = computeReformulation(facts, [], REFERENCE_ASSUMPTIONS, withoutLineChoices([]), input);
  const proposals = proposalsFor(openLines(first), {});
  return { face, proposals, r: computeReformulation(facts, [], REFERENCE_ASSUMPTIONS, withProposals([], proposals), input), plain: computeReformulation(facts, [], REFERENCE_ASSUMPTIONS, [], printed) };
}

describe("face statements from the filing's own structure", () => {
  const cases: [string, string][] = [
    ["ptc-fy2024", "inline XBRL"],
    ["aapl-fy2024", "inline XBRL"],
    ["sbux-fy2024", "inline XBRL"],
    ["abnb-fy2023", "inline XBRL"],
    ["nvda-fy2015", "XBRL presentation"],
  ];
  for (const [n, source] of cases) {
    it(`${n}: read from ${source}; every section ties out, no unnamed remainder, both years`, () => {
      const { face, r } = desk(n);
      expect(face.sources).toEqual({ balance: source, income: source });
      for (const p of [r.current, r.prior!]) {
        expect(p.statements.structure.balance).toBe(source);
        expect(p.statements.sections.filter((s) => s.residual)).toEqual([]);
        // Lines no rule classifies wait for the AI or the analyst: they are left out of both sides until then.
        const open = p.bs.tieOut.unclassified.reduce((t, l) => t + l.valueM, 0);
        expect(Math.abs(Math.abs(p.bs.tieOut.differenceM) - Math.abs(open)), `${n} ${p.period}`).toBeLessThanOrEqual(0.5);
      }
      expect(r.blocking).toEqual([]);
    });
  }

  it("PTC: only the prior year's 'Deferred acquisition payments' (620.0, no rule) waits for the AI; the 0 of FY2024 is not a line", () => {
    const { r } = desk("ptc-fy2024");
    expect(r.prior!.bs.tieOut.unclassified.map((l) => [l.label, l.valueM])).toEqual([["Deferred acquisition payments", 620.04]]);
    expect(r.current.bs.tieOut.unclassified).toEqual([]);
    expect(Math.abs(r.current.bs.tieOut.differenceM)).toBeLessThanOrEqual(0.5);
  });

  it("PTC: the company's own line, with its element and parent; the rule proposes operating", () => {
    const { r, proposals } = desk("ptc-fy2024");
    const line = r.current.statements.sections.find((s) => s.key === "cl")!.lines.find((l) => l.face?.tag === "ptc:AccruedExpensesAndOtherLiabilityCurrent")!;
    expect(line).toMatchObject({ label: "Accrued expenses and other current liabilities", valueM: 129.528, side: "operating", face: { parentLabel: "Total current liabilities", source: "inline XBRL" } });
    expect(proposals.find((p) => p.key === `side:current:cl:${line.key}`)).toMatchObject({ by: "rule", reason: "accrued → operating" });
  });

  it("Starbucks: the face's equity investments follow the equity-method rule (operating: income inside operating income)", () => {
    const { r } = desk("sbux-fy2024");
    const em = r.current.statements.sections.find((s) => s.key === "nca")!.lines.find((l) => l.key === "equityMethod")!;
    expect(em).toMatchObject({ side: "operating", valueM: 463.9, note: "operating: its income is reported inside operating income" });
    expect(r.current.statements.netIncome.source!.tag).toBe("ProfitLoss");
  });

  it("NOPAT is unchanged by the source of the face lines (NVIDIA, Apple, Airbnb, PTC)", () => {
    for (const n of ["nvda-fy2015", "aapl-fy2024", "abnb-fy2023", "ptc-fy2024"]) {
      const { r, plain } = desk(n);
      expect(r.current.nopat.topDownM, n).toBeCloseTo(plain.current.nopat.topDownM, 6);
    }
  });

  it("NVIDIA: the SEC-rendered statements (R pages) give the same lines and values as the linkbases", () => {
    const { face } = load("nvda-fy2015");
    const ends = ["2015-01-25", "2014-01-26"];
    // With the calculation links of the linkbase reader (the R pages have none of their own).
    const lb = { presentation: new Map(), calculation: new Map([["c", face.balance!.lines.concat(face.income!.lines).filter((l) => l.parent).map((l) => ({ parent: l.parent!, child: l.tag, weight: l.weight, order: l.order }))]]), labels: new Map() };
    const r = faceFromRPages({ balance: { html: readFileSync("test/fixtures/face/nvda-fy2015-R5.htm", "utf8"), role: "R5" }, income: { html: readFileSync("test/fixtures/face/nvda-fy2015-R2.htm", "utf8"), role: "R2" } }, ends, lb);
    for (const kind of ["balance", "income"] as const) {
      const a = Object.fromEntries(face[kind]!.lines.map((l) => [l.tag, l.values]));
      const b = Object.fromEntries(r[kind]!.lines.filter((l) => a[l.tag]).map((l) => [l.tag, l.values]));
      expect(Object.keys(b).length / Object.keys(a).length, kind).toBeGreaterThan(0.9);
      for (const [tag, v] of Object.entries(b)) for (const e of ends) if (a[tag][e] !== undefined) expect(v[e], `${kind} ${tag} ${e}`).toBeCloseTo(a[tag][e], 3);
    }
  });
});

describe("the readers on small samples", () => {
  const CAL = `<link:linkbase xmlns:link="http://www.xbrl.org/2003/linkbase" xmlns:xlink="http://www.w3.org/1999/xlink">
    <link:calculationLink xlink:role="http://x/role/BalanceSheet">
      <link:loc xlink:href="a.xsd#us-gaap_AssetsCurrent" xlink:label="ac"/><link:loc xlink:href="a.xsd#us-gaap_Cash" xlink:label="c"/><link:loc xlink:href="x.xsd#abc_Funds" xlink:label="f"/>
      <link:calculationArc xlink:from="ac" xlink:to="c" weight="1" order="1"/><link:calculationArc xlink:from="ac" xlink:to="f" weight="1" order="2"/>
    </link:calculationLink>
    <link:presentationLink xlink:role="http://x/role/ConsolidatedBalanceSheets">
      <link:loc xlink:href="a.xsd#us-gaap_AssetsCurrent" xlink:label="ac"/><link:loc xlink:href="a.xsd#us-gaap_Cash" xlink:label="c"/><link:loc xlink:href="x.xsd#abc_Funds" xlink:label="f"/>
      <link:presentationArc xlink:from="ac" xlink:to="c" order="1"/><link:presentationArc xlink:from="ac" xlink:to="f" order="2" preferredLabel="http://www.xbrl.org/2003/role/terseLabel"/>
    </link:presentationLink>
    <link:labelLink><link:loc xlink:href="x.xsd#abc_Funds" xlink:label="lf"/><link:label xlink:label="l1" xlink:role="http://www.xbrl.org/2003/role/terseLabel">Funds held</link:label><link:labelArc xlink:from="lf" xlink:to="l1"/></link:labelLink>
  </link:linkbase>`;
  const INSTANCE = `<xbrl><context id="c"><entity><identifier>1</identifier></entity><period><instant>2024-12-31</instant></period></context><unit id="usd"><measure>iso4217:USD</measure></unit>
    <us-gaap:AssetsCurrent contextRef="c" unitRef="usd">30000000</us-gaap:AssetsCurrent><us-gaap:Cash contextRef="c" unitRef="usd">10000000</us-gaap:Cash><abc:Funds contextRef="c" unitRef="usd">20000000</abc:Funds></xbrl>`;

  it("linkbases + instance: order, terse label, parent and the company's own element", () => {
    const lb = readLinkbases(CAL);
    const set = faceFromLinkbase(lb, instanceFacts(INSTANCE), ["2024-12-31"]);
    expect(set.balance!.source).toBe("XBRL presentation");
    expect(set.balance!.lines.map((l) => [l.tag, l.label, l.parent, l.values["2024-12-31"]])).toEqual([
      ["us-gaap:AssetsCurrent", "Assets Current", null, 30],
      ["us-gaap:Cash", "Cash", "us-gaap:AssetsCurrent", 10],
      ["abc:Funds", "Funds held", "us-gaap:AssetsCurrent", 20],
    ]);
    expect(faceSections(set.balance!, "2024-12-31").ca!.map((x) => [x.line.tag, x.valueM])).toEqual([["us-gaap:Cash", 10], ["abc:Funds", 20]]);
  });

  it("inline XBRL: the row label as printed, scale and sign applied, a figure in the label cell ignored, no dimensions", () => {
    const html = `<html><body><ix:header><ix:resources>
      <xbrli:context id="c1"><xbrli:entity><xbrli:identifier>1</xbrli:identifier></xbrli:entity><xbrli:period><xbrli:instant>2024-12-31</xbrli:instant></xbrli:period></xbrli:context>
      <xbrli:context id="c2"><xbrli:entity><xbrli:identifier>1</xbrli:identifier><xbrli:segment><xbrldi:explicitMember dimension="d">m</xbrldi:explicitMember></xbrli:segment></xbrli:entity><xbrli:period><xbrli:instant>2024-12-31</xbrli:instant></xbrli:period></xbrli:context>
      <xbrli:unit id="usd"><xbrli:measure>iso4217:USD</xbrli:measure></xbrli:unit></ix:resources></ix:header>
      <table><tr><td>Receivables, net of allowance of $<ix:nonFraction name="us-gaap:Allowance" contextRef="c1" unitRef="usd" scale="3">5</ix:nonFraction></td><td><ix:nonFraction name="us-gaap:AccountsReceivableNetCurrent" contextRef="c1" unitRef="usd" scale="3" format="ixt:num-dot-decimal">1,200</ix:nonFraction></td></tr>
      <tr><td>Other</td><td>(<ix:nonFraction name="abc:Other" contextRef="c1" unitRef="usd" scale="6" sign="-">2.5</ix:nonFraction>)</td><td><ix:nonFraction name="abc:Other" contextRef="c2" unitRef="usd" scale="6">9</ix:nonFraction></td></tr>
      <tr><td>Total current assets</td><td><ix:nonFraction name="us-gaap:AssetsCurrent" contextRef="c1" unitRef="usd" scale="6">-1.3</ix:nonFraction></td></tr>
      <tr><td>Total liabilities and equity</td><td><ix:nonFraction name="us-gaap:LiabilitiesAndStockholdersEquity" contextRef="c1" unitRef="usd" scale="6">10</ix:nonFraction></td></tr></table></body></html>`;
    const set = faceFromInline(html, ["2024-12-31"], null);
    expect(set.balance!.lines.map((l) => [l.label, l.tag, l.values["2024-12-31"]])).toEqual([
      ["Receivables, net of allowance of $5", "us-gaap:AccountsReceivableNetCurrent", 1.2],
      ["Other", "abc:Other", -2.5],
      ["Total current assets", "us-gaap:AssetsCurrent", -1.3],
      ["Total liabilities and equity", "us-gaap:LiabilitiesAndStockholdersEquity", 10],
    ]);
  });

  it("FilingSummary and statement names", () => {
    const xml = `<FilingSummary><MyReports><Report instance="x"><HtmlFileName>R2.htm</HtmlFileName><ShortName>CONSOLIDATED STATEMENTS OF INCOME</ShortName><MenuCategory>Statements</MenuCategory><Role>http://x/role/Income</Role></Report><Report><HtmlFileName>R4.htm</HtmlFileName><ShortName>CONSOLIDATED BALANCE SHEETS (Parenthetical)</ShortName><MenuCategory>Statements</MenuCategory><Role>r4</Role></Report></MyReports></FilingSummary>`;
    expect(filingSummary(xml)).toEqual([
      { shortName: "CONSOLIDATED STATEMENTS OF INCOME", file: "R2.htm", role: "http://x/role/Income", category: "Statements" },
      { shortName: "CONSOLIDATED BALANCE SHEETS (Parenthetical)", file: "R4.htm", role: "r4", category: "Statements" },
    ]);
    expect(statementKindOf("CONSOLIDATED STATEMENTS OF INCOME")).toBe("income");
    expect(statementKindOf("Consolidated Statements of Financial Position")).toBe("balance");
    expect(statementKindOf("CONSOLIDATED BALANCE SHEETS (Parenthetical)")).toBeNull();
    expect(statementKindOf("Consolidated Statements of Comprehensive Income")).toBeNull();
  });
});

describe("classification rules added this round", () => {
  it("digital assets, crypto and securities read as financing on the asset side", () => {
    expect(ruleSide("Digital assets, net", "nca")).toMatchObject({ side: "financial" });
    expect(ruleSide("Cryptocurrency held", "ca")).toMatchObject({ side: "financial" });
    expect(ruleSide("Equity securities", "nca")).toMatchObject({ side: "financial" });
  });

  it("the other year's decision is proposed again: 'same as FY2024 (confirmed)'", () => {
    const { facts, printed, face } = load("ptc-fy2024");
    const input = { ...printed, face };
    const open = openLines(computeReformulation(facts, [], REFERENCE_ASSUMPTIONS, [], input));
    const prior = open.find((o) => o.period === "prior" && o.label === "Deferred acquisition payments")!;
    const decided = [{ kind: "side" as const, period: "current" as const, section: prior.section, line: prior.lineKey, side: "financial" as const }];
    const p = proposalsFor(open, {}, decided, { current: "2024", prior: "2023" }).find((x) => x.key === prior.key)!;
    // No rule or AI proposed the current line, so the analyst's choice reads as a change.
    expect(p).toMatchObject({ by: "rule", side: "financial", reason: "same as FY2024 (changed)", needsConfirm: false });
  });
});
