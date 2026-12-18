import "server-only";
import { faceFromInline, faceFromLinkbase, faceFromRPages, filingSummary, statementKindOf, type FaceSet, type FaceStatement } from "@/lib/filing/faceStatements";
import { instanceFacts } from "@/lib/filing/instance";
import { emptyLinkbases, readLinkbases, type Linkbases } from "@/lib/filing/linkbase";
import { cached } from "@/lib/serverCache";
import { secFetchJson, secFetchText } from "./client";
import { SEC_ARCHIVES } from "./parse";

export const FACE_VERSION = "face.v2";

export interface FaceResult extends FaceSet {
  /** Which reader produced each statement; "none" when the filing's structure could not be read. */
  sources: { balance: FaceStatement["source"] | "none"; income: FaceStatement["source"] | "none" };
  /** SEC requests made to build it (cold), for the fair-access budget. */
  requests: number;
  ms: number;
}

/**
 * The face balance sheet and income statement of one 10-K, from the filing's own XBRL structure
 * (lib/filing/faceStatements.ts): inline XBRL, else the linkbases and the instance, else the
 * SEC-rendered statements. Every request goes through the SEC client (throttled, User-Agent);
 * a filing never changes, so the result is cached per accession without expiry.
 */
export function getFaceStatements(cik: string, accession: string, primaryDocument: string, ends: string[]): Promise<FaceResult> {
  const base = `${SEC_ARCHIVES}/${Number(cik)}/${accession.replace(/-/g, "")}`;
  return cached("sec-face", `${FACE_VERSION}|${base}|${ends.join(",")}`, null, async () => {
    const t0 = Date.now();
    let requests = 0;
    const text = async (name: string) => {
      requests++;
      return secFetchText(`${base}/${name}`);
    };
    requests++;
    const index = await secFetchJson<{ directory: { item: { name: string }[] } }>(`${base}/index.json`);
    const names = index.directory.item.map((i) => i.name);
    const find = (re: RegExp) => names.find((n) => re.test(n)) ?? null;

    // Linkbases: separate files, else embedded in the company schema.
    const lb: Linkbases = emptyLinkbases();
    const files = [find(/_pre\.xml$/i), find(/_cal\.xml$/i), find(/_lab\.xml$/i)].filter((x): x is string => !!x);
    const schema = find(/\.xsd$/i);
    for (const f of files.length ? files : schema ? [schema] : []) readLinkbases(await text(f), lb);
    if (files.length && schema && !lb.calculation.size) readLinkbases(await text(schema), lb);

    const summaryName = find(/^FilingSummary\.xml$/i);
    const reports = summaryName ? filingSummary(await text(summaryName)) : [];
    const named = reports.filter((r) => /statement/i.test(r.category) || statementKindOf(r.shortName)).map((r) => ({ role: r.role, name: r.shortName }));

    const out: FaceSet = { balance: null, income: null };
    const fill = (s: FaceSet) => {
      out.balance ??= s.balance;
      if (!out.income && s.income) {
        out.income = s.income;
        if (s.incomeDetail) out.incomeDetail = s.incomeDetail;
      }
    };
    // (a) inline XBRL in the primary document.
    if (/\.htm/i.test(primaryDocument) && find(/_htm\.xml$/i)) fill(faceFromInline(await text(primaryDocument), ends, lb));
    // (b) the presentation linkbase with the instance's values.
    if ((!out.balance || !out.income) && lb.presentation.size) {
      const inst = find(/_htm\.xml$/i) ?? names.find((n) => /\.xml$/i.test(n) && !/(_cal|_def|_lab|_pre)\.xml$|FilingSummary|MetaLinks/i.test(n)) ?? null;
      if (inst) fill(faceFromLinkbase(lb, instanceFacts(await text(inst)), ends, named));
    }
    // (c) the SEC-rendered statement pages.
    if ((!out.balance || !out.income) && reports.length) {
      const pages: Partial<Record<FaceStatement["kind"], { html: string; role: string }>> = {};
      for (const kind of ["balance", "income"] as const) {
        if (out[kind]) continue;
        const r = reports.find((x) => statementKindOf(x.shortName) === kind && /\.htm$/i.test(x.file));
        if (r) pages[kind] = { html: await text(r.file), role: r.role };
      }
      fill(faceFromRPages(pages, ends, lb));
    }
    return { ...out, sources: { balance: out.balance?.source ?? "none", income: out.income?.source ?? "none" }, requests, ms: Date.now() - t0 };
  });
}
