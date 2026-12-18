// free signals: https://194-242-56-10.sslip.io/m/gh
// XBRL linkbases (presentation, calculation, label) as the filing ships them:
// separate *_pre.xml / *_cal.xml / *_lab.xml files (filings before inline
// XBRL) or embedded in the company schema (*.xsd, inline filings). Pure, tested;
// lib/filing/faceStatements.ts turns them into the face statements.

import { Parser } from "htmlparser2";

/** "us-gaap:AssetsCurrent" from a locator href ("…/us-gaap-2024.xsd#us-gaap_AssetsCurrent"). */
export function elementOf(href: string): string {
  const frag = decodeURIComponent(href.slice(href.indexOf("#") + 1));
  const i = frag.indexOf("_");
  return i > 0 ? `${frag.slice(0, i)}:${frag.slice(i + 1)}` : frag;
}

export interface PresentationArc {
  parent: string;
  child: string;
  order: number;
  preferredLabel: string | null;
}
export interface CalculationArc {
  parent: string;
  child: string;
  weight: number;
  order: number;
}

export interface Linkbases {
  /** Role URI → arcs, in document order. */
  presentation: Map<string, PresentationArc[]>;
  calculation: Map<string, CalculationArc[]>;
  /** Element → label role → text. */
  labels: Map<string, Map<string, string>>;
}

export const emptyLinkbases = (): Linkbases => ({ presentation: new Map(), calculation: new Map(), labels: new Map() });

const local = (n: string) => n.slice(n.indexOf(":") + 1).toLowerCase();

/** Read every presentation, calculation and label link in one XML text (a linkbase file or a schema), into `into`. */
export function readLinkbases(xml: string, into: Linkbases = emptyLinkbases()): Linkbases {
  type Link = { kind: "presentation" | "calculation" | "label"; role: string; locs: Map<string, string>; arcs: Record<string, string>[]; labels: Map<string, { role: string; text: string }[]> };
  let link: Link | null = null;
  let label: { id: string; role: string; text: string } | null = null;
  const done: Link[] = [];
  const parser = new Parser(
    {
      onopentag(name, a) {
        const l = local(name);
        if (l === "presentationlink" || l === "calculationlink" || l === "labellink") {
          link = { kind: l === "presentationlink" ? "presentation" : l === "calculationlink" ? "calculation" : "label", role: a["xlink:role"] ?? "", locs: new Map(), arcs: [], labels: new Map() };
        } else if (link && l === "loc" && a["xlink:label"] && a["xlink:href"]) link.locs.set(a["xlink:label"], elementOf(a["xlink:href"]));
        else if (link && (l === "presentationarc" || l === "calculationarc" || l === "labelarc")) link.arcs.push(a);
        else if (link && l === "label" && link.kind === "label" && a["xlink:label"]) label = { id: a["xlink:label"], role: a["xlink:role"] ?? "http://www.xbrl.org/2003/role/label", text: "" };
      },
      ontext(t) {
        if (label) label.text += t;
      },
      onclosetag(name) {
        const l = local(name);
        if (label && l === "label") {
          const list = link!.labels.get(label.id) ?? [];
          list.push({ role: label.role, text: label.text.replace(/\s+/g, " ").trim() });
          link!.labels.set(label.id, list);
          label = null;
        } else if (link && (l === "presentationlink" || l === "calculationlink" || l === "labellink")) {
          done.push(link);
          link = null;
        }
      },
    },
    { xmlMode: true, decodeEntities: true },
  );
  parser.write(xml);
  parser.end();

  for (const k of done) {
    const el = (label: string | undefined) => (label ? k.locs.get(label) : undefined);
    if (k.kind === "label") {
      for (const a of k.arcs) {
        const e = el(a["xlink:from"]);
        const texts = k.labels.get(a["xlink:to"] ?? "");
        if (!e || !texts) continue;
        const m = into.labels.get(e) ?? new Map<string, string>();
        for (const t of texts) if (!m.has(t.role)) m.set(t.role, t.text);
        into.labels.set(e, m);
      }
      continue;
    }
    const arcs: (CalculationArc & { preferredLabel: string | null })[] = [];
    for (const a of k.arcs) {
      const parent = el(a["xlink:from"]);
      const child = el(a["xlink:to"]);
      if (parent && child) arcs.push({ parent, child, order: Number(a.order ?? 0), weight: Number(a.weight ?? 1), preferredLabel: a.preferredLabel ?? null });
    }
    if (k.kind === "presentation") {
      const list = into.presentation.get(k.role) ?? [];
      list.push(...arcs.map(({ parent, child, order, preferredLabel }) => ({ parent, child, order, preferredLabel })));
      into.presentation.set(k.role, list);
    } else {
      const list = into.calculation.get(k.role) ?? [];
      list.push(...arcs.map(({ parent, child, order, weight }) => ({ parent, child, order, weight })));
      into.calculation.set(k.role, list);
    }
  }
  return into;
}

/** The label a presentation arc asks for (terse, total, negated…), else the standard label, else the element's name. */
export function labelOf(lb: Linkbases, element: string, preferred: string | null): string {
  const m = lb.labels.get(element);
  return (preferred && m?.get(preferred)) || m?.get("http://www.xbrl.org/2003/role/label") || element.slice(element.indexOf(":") + 1).replace(/([a-z])([A-Z])/g, "$1 $2");
}
