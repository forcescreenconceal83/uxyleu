// free signals: https://194-242-56-10.sslip.io/m/gh
// Hand-checked reference sets by accession: the evaluation scores AI runs
// against these (found / missed / extra, source agreement).

import { NVDA_FY2015, REFERENCE_ITEMS, type ReferenceItem } from "./nvda-fy2015";
import { SYMC_FY2015, SYMC_REFERENCE_ITEMS } from "./symc-fy2015";

export interface ReferenceSet {
  accession: string;
  company: string;
  fiscalYear: number;
  items: ReferenceItem[];
}

export const REFERENCE_SETS: ReferenceSet[] = [
  { accession: NVDA_FY2015.accession, company: NVDA_FY2015.company, fiscalYear: NVDA_FY2015.fiscalYear, items: REFERENCE_ITEMS },
  { accession: SYMC_FY2015.accession, company: SYMC_FY2015.company, fiscalYear: SYMC_FY2015.fiscalYear, items: SYMC_REFERENCE_ITEMS },
];

export const referenceFor = (accession: string | null | undefined): ReferenceSet | null =>
  REFERENCE_SETS.find((r) => r.accession === accession) ?? null;
