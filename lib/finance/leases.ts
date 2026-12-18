// Operating leases (CLAUDE.md §5, lib/filing/leaseRegime.ts). Pre-ASC 842 the
// future minimum payments are capitalised: present value at an editable rate,
// "thereafter" spread evenly over an editable number of years, each payment
// discounted at the end of its year; implied interest = rate × PV. Under ASC
// 842 the leases are already on the balance sheet: nothing is capitalised; the
// interest inside lease cost is added back (lib/finance/reformulation.ts).
// Pure, unit-tested.

import type { LeaseRegime } from "../filing/leaseRegime";

export interface LeasePvRow {
  year: number;
  paymentM: number;
  factor: number;
  pvM: number;
  /** Part of the "thereafter" amount. */
  spread: boolean;
}

export interface LeasePv {
  pvM: number;
  rows: LeasePvRow[];
  rate: number;
  thereafterYears: number;
}

/** `schedule` = years 1–5 then "thereafter", in M$. */
export function leasePV(schedule: readonly number[], rate: number, thereafterYears: number): LeasePv {
  if (!Number.isFinite(rate) || rate <= -1) throw new RangeError("The lease rate must be above −100%.");
  const n = Math.max(1, Math.round(thereafterYears));
  const years = schedule.slice(0, 5);
  const thereafter = schedule[5] ?? 0;
  const payments = [...years.map((p) => ({ p, spread: false })), ...(thereafter ? Array.from({ length: n }, () => ({ p: thereafter / n, spread: true })) : [])];
  const rows = payments.map(({ p, spread }, i) => {
    const factor = 1 / (1 + rate) ** (i + 1);
    return { year: i + 1, paymentM: p, factor, pvM: p * factor, spread };
  });
  return { pvM: rows.reduce((s, r) => s + r.pvM, 0), rows, rate, thereafterYears: n };
}

export const impliedLeaseInterest = (rate: number, pvM: number) => rate * pvM;

export interface LeaseRegimeInfo {
  regime: LeaseRegime;
  /** How it was established. */
  basis: "step 3 lease rule" | "XBRL lease lines" | "date only";
  text: string;
}

/**
 * The regime: the step-3 lease rule when a lease item was classified (it read
 * the filing), else ASC 842 when the facts carry lease right-of-use or lease
 * liability tags, else the fiscal-year start date (flagged).
 */
export function leaseRegimeFor(ruleIds: (string | null | undefined)[], hasAsc842Lines: boolean, regimeByDate: LeaseRegime | null): LeaseRegimeInfo {
  if (ruleIds.includes("lease-asc842")) return { regime: "asc842", basis: "step 3 lease rule", text: "ASC 842: leases are already on the balance sheet — not capitalised again" };
  if (ruleIds.includes("lease-asc840")) return { regime: "asc840", basis: "step 3 lease rule", text: "Pre-ASC 842: operating leases are off the balance sheet — future minimum payments are capitalised" };
  if (hasAsc842Lines) return { regime: "asc842", basis: "XBRL lease lines", text: "ASC 842 (lease right-of-use / liability lines in the XBRL facts): already on the balance sheet — not capitalised again" };
  const regime = regimeByDate ?? "asc840";
  return { regime, basis: "date only", text: `${regime === "asc842" ? "ASC 842" : "Pre-ASC 842"} by date only — check the filing` };
}
