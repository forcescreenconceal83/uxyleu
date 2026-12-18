// Why a registrant has no 10-K, from the forms it has filed (SEC submissions
// `filings.*.form`). Pure and client-safe: the server collects the forms, the
// step-1 palette builds the message.

import type { FilingColumns } from "./parse";
import { fiscalYearEndMonth } from "./search";

/** Forms that tell a foreign filer or a recent IPO apart from other non-10-K registrants. */
const SIGNAL_FORMS = new Set(["20-F", "20-F/A", "40-F", "40-F/A", "S-1", "S-1/A", "424B4", "F-1", "F-1/A"]);

/** Distinct signal forms in one page of submissions columns. */
export function signalForms(cols: Pick<FilingColumns, "form">): string[] {
  return [...new Set(cols.form.filter((f) => SIGNAL_FORMS.has(f)))];
}

export type NoTenKReason =
  | { kind: "foreign"; form: "20-F" | "40-F" }
  | { kind: "newlyListed"; prospectus: "S-1" | "F-1" }
  | { kind: "none" };

export function noTenKReason(forms: readonly string[]): NoTenKReason {
  const has = (...f: string[]) => f.some((x) => forms.includes(x));
  if (has("20-F", "20-F/A")) return { kind: "foreign", form: "20-F" };
  if (has("40-F", "40-F/A")) return { kind: "foreign", form: "40-F" };
  const s1 = has("S-1", "S-1/A");
  const f1 = has("F-1", "F-1/A");
  if (s1 || f1 || has("424B4")) return { kind: "newlyListed", prospectus: f1 && !s1 ? "F-1" : "S-1" };
  return { kind: "none" };
}

/** The step-1 sentence shown when a company has no 10-K. */
export function noTenKMessage(input: { name: string; fiscalYearEnd: string | null | undefined; forms: readonly string[] }): string {
  const { name } = input;
  const reason = noTenKReason(input.forms);
  if (reason.kind === "foreign") {
    return `${name} has no 10-K on EDGAR. Foreign companies file a ${reason.form} instead, which Footnote doesn’t analyse.`;
  }
  if (reason.kind === "newlyListed") {
    if (reason.prospectus === "F-1") {
      return `${name} has no annual report on EDGAR yet. It listed recently as a foreign company: it will file a 20-F, which Footnote doesn’t analyse.`;
    }
    const month = fiscalYearEndMonth(input.fiscalYearEnd);
    return (
      `${name} has no 10-K on EDGAR yet. It listed recently: newly public companies file their first 10-K after their first full fiscal year` +
      `${month ? ` (fiscal year ends ${month})` : ""}. Footnote doesn’t analyse IPO prospectuses (S-1).`
    );
  }
  return `${name} has no 10-K on EDGAR, so Footnote can’t analyse it.`;
}
