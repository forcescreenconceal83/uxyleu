// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
// dei:EntityPublicFloat, the market value of the shares held by non-affiliates at the end of the
// second fiscal quarter, from the 10-K's cover page (XBRL company facts, "dei" taxonomy). Step 5
// uses it to approximate equity at market value in the WACC weights, labelled
// "approximation: public float". Pure, unit-tested; the server fetches the company facts.

export interface PublicFloat {
  valueM: number;
  /** The date the float is measured at (end of Q2), not the fiscal-year end. */
  date: string;
  accession: string;
  /** "9,375,465,755 USD → 9,375.5 M$". */
  conversion: string;
}

interface DeiFacts {
  facts: { dei?: Record<string, { units: Record<string, { end: string; val: number; accn: string; form?: string }[]> }> };
}

const fmt = (n: number, d: number) => n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });

/** The public float the run's own 10-K reports (the latest date when it lists several classes' dates). */
export function publicFloatFrom(json: DeiFacts, accession: string): PublicFloat | null {
  const rows = (json.facts.dei?.EntityPublicFloat?.units.USD ?? []).filter((r) => r.accn === accession && r.val > 0);
  if (!rows.length) return null;
  const latest = rows.map((r) => r.end).sort().at(-1)!;
  // Several share classes on the same date are reported as separate facts: their sum is the float.
  const usd = rows.filter((r) => r.end === latest).reduce((s, r) => s + r.val, 0);
  return { valueM: usd / 1e6, date: latest, accession, conversion: `${fmt(usd, 0)} USD → ${fmt(usd / 1e6, 1)} M$` };
}
