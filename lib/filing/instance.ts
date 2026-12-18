// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
// The company's own XBRL elements from the filing's instance document
// (*_htm.xml in the filing index): EDGAR's companyfacts drops them, so a line
// tagged "ptc:AccruedExpensesAndOtherLiabilityCurrent" has no fact there. Only
// USD facts without dimensions are kept (face-statement values), with their
// period. Pure, unit-tested; the server fetches the file (lib/sec/instance.ts).

import { Parser } from "htmlparser2";
import type { ExtensionFact, LeaseLocation } from "../finance/printedLines";

/** Prefixes that are not the company's own (standard taxonomies). */
const STANDARD = new Set(["us-gaap", "dei", "srt", "country", "currency", "ecd", "iso4217", "link", "xbrli", "xbrldi", "xlink", "xsi", "utr", "xhtml", "exch", "naics", "sic", "stpr", "invest", "cyd"]);

/** The company's own elements only (names for printed lines). */
export const extensionFacts = (xml: string): ExtensionFact[] => instanceFacts(xml, (prefix) => !STANDARD.has(prefix));

type RawFact = { name: string; context: string; unit: string; text: string };

/** The instance's contexts, units and the facts `want` keeps (by element name and unit; "" when non-numeric). */
function scan(xml: string, want: (name: string, unit: string) => boolean) {
  const contexts = new Map<string, { start?: string; end: string; dims: boolean }>();
  const units = new Map<string, string>();
  const raw: RawFact[] = [];
  let ctx: { id: string; start?: string; end?: string; dims: boolean } | null = null;
  let unitId: string | null = null;
  let field: "start" | "end" | "instant" | "measure" | null = null;
  let fact: RawFact | null = null;

  const local = (n: string) => n.slice(n.indexOf(":") + 1).toLowerCase();
  const parser = new Parser(
    {
      onopentag(name, attrs) {
        const l = local(name);
        if (l === "context" && attrs.id) ctx = { id: attrs.id, dims: false };
        else if (ctx && (l === "segment" || l === "scenario" || l === "explicitmember" || l === "typedmember")) ctx.dims = true;
        else if (ctx && (l === "startdate" || l === "enddate" || l === "instant")) field = l === "startdate" ? "start" : l === "enddate" ? "end" : "instant";
        else if (l === "unit" && attrs.id) unitId = attrs.id;
        else if (unitId && l === "measure") field = "measure";
        else {
          // XML keeps the attribute case: contextRef, unitRef.
          const context = attrs.contextRef ?? attrs.contextref;
          const unit = attrs.unitRef ?? attrs.unitref ?? "";
          if (context && name.includes(":") && !["xbrli", "link", "xlink", "xbrldi", "iso4217"].includes(name.slice(0, name.indexOf(":"))) && want(name, unit)) fact = { name, context, unit, text: "" };
        }
      },
      ontext(text) {
        if (fact) fact.text += text;
        else if (field && ctx) {
          const t = text.trim();
          if (field === "start") ctx.start = t;
          else if (field === "end" || field === "instant") ctx.end = t;
        } else if (field === "measure" && unitId) units.set(unitId, (units.get(unitId) ?? "") + text.trim());
      },
      onclosetag(name) {
        const l = local(name);
        if (fact && name === fact.name) {
          raw.push(fact);
          fact = null;
        } else if (l === "context" && ctx) {
          if (ctx.end) contexts.set(ctx.id, { ...(ctx.start ? { start: ctx.start } : {}), end: ctx.end, dims: ctx.dims });
          ctx = null;
        } else if (l === "unit") unitId = null;
        if (l === "startdate" || l === "enddate" || l === "instant" || l === "measure") field = null;
      },
    },
    { xmlMode: true, decodeEntities: true },
  );
  parser.write(xml);
  parser.end();
  return { contexts, units, raw };
}

/** Every USD fact without dimensions whose prefix passes `keep` (all of them by default): the values of the face statements. */
export function instanceFacts(xml: string, keep: (prefix: string) => boolean = () => true): ExtensionFact[] {
  const { contexts, units, raw } = scan(xml, (name, unit) => !!unit && keep(name.slice(0, name.indexOf(":"))));
  const out: ExtensionFact[] = [];
  const seen = new Set<string>();
  for (const f of raw) {
    const c = contexts.get(f.context);
    if (!c || c.dims || !/usd$/i.test(units.get(f.unit) ?? f.unit)) continue;
    const valueUsd = Number(f.text.trim());
    if (!Number.isFinite(valueUsd)) continue;
    const k = `${f.name}|${c.start ?? ""}|${c.end}|${valueUsd}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ name: f.name, end: c.end, ...(c.start ? { start: c.start } : {}), valueUsd });
  }
  return out;
}

const LEASE_LOCATION = /^us-gaap:((?:Operating|Finance)LeaseLiability(?:Current|Noncurrent)?)StatementOfFinancialPositionExtensibleList$/;

/**
 * Where the filing says each lease liability sits on its balance sheet when it is not a line of its own
 * (us-gaap:*LeaseLiability*StatementOfFinancialPositionExtensibleList, e.g. AMD's current operating lease
 * liability → OtherLiabilitiesCurrent): the element and the balance-sheet elements it names.
 */
export function leaseLocations(xml: string): LeaseLocation[] {
  const { contexts, raw } = scan(xml, (name, unit) => !unit && LEASE_LOCATION.test(name));
  const out: LeaseLocation[] = [];
  const seen = new Set<string>();
  for (const f of raw) {
    const c = contexts.get(f.context);
    if (!c || c.dims || c.start) continue;
    const located = f.text.trim().split(/\s+/).map((u) => u.slice(u.indexOf("#") + 1)).filter(Boolean);
    const element = LEASE_LOCATION.exec(f.name)![1];
    const k = `${element}|${c.end}`;
    if (!located.length || seen.has(k)) continue;
    seen.add(k);
    out.push({ element, end: c.end, located });
  }
  return out;
}
