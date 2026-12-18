// Chapter ③: one box per assumption — its name, its value, one short line,
// and where it comes from (the default's source, or the analyst's change).
// Under ASC 842 the lease box is the rate of the interest inside rent; without
// a lease to capitalise, one muted box. Pure, unit-tested; the drawer copy is here too.

import type { Reformulation } from "../finance/reformulation";
import type { AssumptionKey, Assumptions } from "./decisions";
import type { DataDefaults } from "./defaults";
import { SOURCES } from "./sources";
import { num } from "./story";

export interface AssumptionBox {
  /** "leases" for the muted ASC 842 / no-schedule box. */
  key: AssumptionKey | "leases";
  name: string;
  value: string;
  sub?: string;
  line: string;
  pill: string;
  edited: boolean;
  muted?: boolean;
  /** Waiting for the analyst (a value or a choice is needed): hatched on the desk. */
  open?: boolean;
}

/** 0.05 → "5%", 0.1646 → "16.5%"; rates with two decimals keep them (0.05 → "5.00%"). */
const pct = (x: number, d = 1) => `${d === 1 ? (x * 100).toFixed(1).replace(/\.0$/, "") : (x * 100).toFixed(d)}%`;

export function assumptionBoxes(r: Reformulation, a: Assumptions, d: DataDefaults | null, edited: Set<AssumptionKey>, reasons: Partial<Record<AssumptionKey, string>>): AssumptionBox[] {
  const c = r.current;
  const pill = (k: AssumptionKey, fallback: string) => (edited.has(k) || (k === "taxMode" && edited.has("taxRate")) ? `changed by analyst · ${reasons[k] ?? reasons.taxRate ?? ""}`.trim() : (d?.meta[k]?.pill ?? fallback));
  const taxEdited = edited.has("taxMode") || edited.has("taxRate");
  const other = Math.abs(c.statements.nonop.find((l) => l.key === "otherNonop")?.valueM ?? 0);
  const boxes: AssumptionBox[] = [
    {
      key: "taxMode",
      name: "Tax rate",
      value: pct(c.nopat.taxRate),
      sub: a.taxRate !== null ? "custom" : a.taxMode,
      line: c.provisionalTax ? "Effective rate unusual: statutory rate for now." : "Taxes the adjustments.",
      pill: pill("taxMode", "from the 10-K"),
      edited: taxEdited,
    },
    {
      key: "operatingCashPct",
      name: "Operating cash",
      value: pct(a.operatingCashPct),
      sub: `of sales · ${num(c.bs.operatingCashM)}`,
      line: "Cash the business needs day to day.",
      pill: pill("operatingCashPct", SOURCES.mauboussin2022.short),
      edited: edited.has("operatingCashPct"),
    },
    {
      key: "nonOperatingOut",
      name: "Other income",
      value: a.nonOperatingOut ? "Out" : "In",
      sub: `${num(other)} M$`,
      line: a.nonOperatingOut ? "Not from operations, so kept out of NOPAT." : "Kept in NOPAT by the analyst.",
      pill: pill("nonOperatingOut", SOURCES.mauboussin2022.short),
      edited: edited.has("nonOperatingOut"),
    },
  ];
  if (c.lease.regime.regime === "asc840" && c.lease.capitalised) {
    boxes.push(
      {
        key: "leaseRate",
        name: "Lease rate",
        value: d?.leaseRateNeeded && !edited.has("leaseRate") ? "—" : pct(a.leaseRate, 2),
        sub: d?.leaseRateNeeded && !edited.has("leaseRate") ? "rate needed" : undefined,
        line: "Turns future rent into debt today.",
        pill: pill("leaseRate", "from the 10-K · pre-tax cost of debt (Damodaran)"),
        edited: edited.has("leaseRate"),
      },
      {
        key: "thereafterYears",
        name: "Rent after year 5",
        value: `${a.thereafterYears} yr${a.thereafterYears === 1 ? "" : "s"}`,
        sub: c.lease.schedule ? `${num(c.lease.schedule[5] ?? 0)} M$ spread` : undefined,
        line: "One amount after year 5, spread out.",
        pill: pill("thereafterYears", "from the 10-K · implied"),
        edited: edited.has("thereafterYears"),
      },
    );
  } else if (c.lease.embedded) {
    boxes.push({
      key: "leaseRate",
      name: "Lease interest rate",
      value: d?.leaseRateNeeded && !edited.has("leaseRate") ? "—" : pct(a.leaseRate, 2),
      sub: d?.leaseRateNeeded && !edited.has("leaseRate") ? "rate needed" : `${num(c.lease.interestM)} M$ added back`,
      line: "Interest inside rent, added back.",
      pill: pill("leaseRate", SOURCES.mauboussin2022.short),
      edited: edited.has("leaseRate"),
    });
  } else {
    const asc842 = c.lease.regime.regime === "asc842";
    boxes.push({
      key: "leases",
      name: "Leases",
      value: asc842 && d?.disclosedLeaseRate !== null && d?.disclosedLeaseRate !== undefined ? pct(d.disclosedLeaseRate, 2) : "—",
      sub: asc842 && d?.disclosedLeaseRate ? "disclosed discount rate" : undefined,
      line: asc842 ? "Already on the balance sheet, nothing added." : "No lease schedule to capitalise, nothing added.",
      pill: "from the 10-K",
      edited: false,
      muted: true,
    });
  }
  return boxes;
}

/** The drawer's "what it does" (two sentences) for each box. */
export const BOX_WHAT: Record<AssumptionBox["key"], string> = {
  taxMode: "The rate applied to the adjustments, the lease interest and the interest the company pays when NOPAT is computed. The tax the company paid stays as filed, so the rate moves NOPAT only through those items.",
  taxRate: "The analyst's own tax rate, replacing the effective or the statutory rate. It applies the same way: to the adjustments and the interest items.",
  operatingCashPct: "The share of sales kept as cash the business needs to operate; it stays in net operating assets. The rest of cash and short-term investments is spare and counts against debt.",
  nonOperatingOut: "Interest earned, investment gains and other income outside operations. Removed, it does not count in NOPAT; kept, it does.",
  leaseRate: "Before ASC 842: the rate used to discount the future minimum rent into a debt today, and the interest hidden in each year's rent. Under ASC 842: the rate of the interest inside the operating lease cost, on the average lease liability; it is added back to operating income and counted as financing.",
  thereafterYears: "The 10-K gives the rent for years 1 to 5 one by one, then one amount for all later years. That amount is spread evenly over this many years before discounting.",
  leaseSchedule: "The future minimum rent by year, from the lease Note, when the XBRL facts do not carry it.",
  provisionalTaxAccepted: "While the effective rate is unusual, operating income is taxed at the statutory rate and the tax that rate does not explain is taken out of tax as a provisional line. Accepting it confirms that treatment; taking the one-off tax item out in step 3 replaces it.",
  leases: "Since ASC 842 (fiscal years from 2019), operating leases are on the balance sheet: the right-of-use asset is in net operating assets and the lease liability in net debt. Nothing is capitalised again.",
};
