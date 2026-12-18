// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
// Registrant names over time (EDGAR submissions `formerNames`). Pure: used by
// the server prompts and by the desk header.

export interface FormerName {
  name: string;
  /** ISO timestamps from EDGAR. */
  from: string;
  to: string;
}

/**
 * The registrant's name when it filed: a 2015 Symantec 10-K is "SYMANTEC
 * CORP", not today's "Gen Digital Inc.". Prompts use this name so the model
 * is never told a name the filing does not use.
 */
export function nameAt(company: { name: string; formerNames?: FormerName[] }, isoDate: string): string {
  const t = Date.parse(isoDate);
  if (Number.isNaN(t)) return company.name;
  const former = (company.formerNames ?? []).find((f) => t >= Date.parse(f.from) && t <= Date.parse(f.to) + 24 * 3600 * 1000);
  return former?.name ?? company.name;
}
