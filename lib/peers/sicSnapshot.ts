// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
// The stored company lists by SIC code (data/peers/sic-lists.json). Written from the SEC's nightly
// bulk submissions file (npm run data:sic-lists-bulk: every SIC code, so a code absent from the file
// has no company), or code by code from EDGAR's company search (npm run data:sic-lists), which can
// take 30–45 s per page. Step 6 reads these lists first, whatever their age, and says when and where
// they were stored; EDGAR is read only for a code the file does not hold. Pure, unit-tested.

import file from "../../data/peers/sic-lists.json";

export interface StoredSicList {
  ciks: number[];
  /** The day the source was read or built (YYYY-MM-DD). */
  storedOn: string;
  /** EDGAR company-search pages read (lists from the bulk file have none). */
  pages?: number;
  /** False when the list stopped at the page limit (more companies exist). */
  complete: boolean;
  /**
   * The list is not confirmed: read before EDGAR's answer was checked to be its Atom feed (an empty
   * list could then be an error page). Step 6 uses it and says so; the script reads it again.
   */
  recheck?: boolean;
}

export interface SicListsFile {
  schema: "footnote.sic-lists.v1";
  source: string;
  /** Where the lists come from, as the notes say it ("the SEC's bulk submissions file"). */
  sourceLabel?: string;
  /** Every SIC code is in the file: a code absent from it has no company (from the bulk file). */
  coversAllCodes?: boolean;
  /** The day the whole file was built, when it was built at once. */
  storedOn?: string;
  /** The 3-digit industry groups whose codes are all in the file. */
  groups: string[];
  lists: Record<string, StoredSicList>;
}

export const SIC_LISTS = file as SicListsFile;

/** Where the stored lists come from, for the notes. */
export const sourceLabelOf = (f: SicListsFile = SIC_LISTS) => f.sourceLabel ?? "EDGAR's company search";

/** The stored list for one 4-digit SIC code; an empty list when the file covers every code; else null. */
export function storedSicList(sic: string, f: SicListsFile = SIC_LISTS): StoredSicList | null {
  const l = f.lists[sic];
  if (l) return l;
  if (f.coversAllCodes && f.storedOn && /^\d{4}$/.test(sic)) return { ciks: [], storedOn: f.storedOn, complete: true };
  return null;
}
