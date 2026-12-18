// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
// A ticker can move to a new registrant that has not filed a 10-K yet (XOM →
// ExxonMobil Holdings Corp, a holding company formed in 2026; the 10-Ks are
// still filed by EXXON MOBIL CORP, CIK 34088). These pure helpers find the
// related filer in EDGAR's entity suggestions by name family; lib/sec/company.ts
// fetches the suggestions and keeps a candidate only if it really files 10-Ks.

import { normalizeName } from "./search";

export const ENTITY_SUGGEST_URL = "https://efts.sec.gov/LATEST/search-index";

/** One hit of EDGAR's entity suggestions ({_id: CIK, _source.entity: name}). */
export interface EntityHit {
  _id: string;
  _source: { entity: string };
}

export interface RelatedEntity {
  cik: number;
  name: string;
}

/** "ExxonMobil Holdings Corp" and "EXXON MOBIL CORP" are one name family: "exxonmobil". */
export const nameFamily = (name: string) => normalizeName(name.replace(/\s*\([A-Z.\-, ]+\)\s*$/, "")).replace(/ /g, "");

/**
 * Queries for the suggestions: the name without its legal form, then the first
 * half of its first word ("exxonmobil" alone does not find "EXXON MOBIL").
 */
export function suggestionQueries(name: string): string[] {
  const words = normalizeName(name).split(" ");
  const first = words[0] ?? "";
  const prefix = first.slice(0, Math.max(4, Math.ceil(first.length / 2)));
  return [...new Set([words.join(" "), prefix].filter((q) => q.length >= 3))];
}

/** Other entities of the same name family, in suggestion order. */
export function relatedCandidates(name: string, cik: number, hits: EntityHit[]): RelatedEntity[] {
  const family = nameFamily(name);
  const seen = new Set<number>([cik]);
  const out: RelatedEntity[] = [];
  for (const h of hits) {
    const other = Number(h._id);
    if (!Number.isInteger(other) || seen.has(other)) continue;
    seen.add(other);
    if (nameFamily(h._source.entity) === family) out.push({ cik: other, name: h._source.entity.replace(/\s*\([A-Z.\-, ]+\)\s*$/, "") });
  }
  return out;
}
