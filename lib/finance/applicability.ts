// free signals: https://194-242-56-10.sslip.io/m/gh
// Does Footnote's method fit the company? (docs/decisions.md, "SIC screening")
// From the SIC code in the SEC submissions JSON:
// - 6770 (blank checks / SPACs): blocked in step 1 — no operations, revenue or
//   operating assets, so NOPAT and ROIC are not meaningful;
// - 6000–6499 (banks, credit institutions, brokers, insurance): allowed with a
//   banner in every step — debt is part of their business;
// - 6798 (real-estate investment trusts): a banner in every step — they are
//   measured on funds from operations.
// Everything else: no message. Pure, unit-tested.

export type Applicability =
  | { kind: "operating" }
  | { kind: "blocked"; badge: string; text: string }
  | { kind: "financial"; badge: string; text: string }
  | { kind: "reit"; badge: string; text: string };

export const SPAC_TEXT = "This is a blank-check company (SPAC): it has no operations, revenue or operating assets, so NOPAT and ROIC are not meaningful. Footnote's method is designed for operating companies.";
export const FINANCIAL_TEXT = "For banks and insurers, debt is part of the business: NOPAT, net debt and ROIC as defined here are not meaningful. Results are shown for illustration only.";

export const REIT_TEXT = "Real-estate investment trusts are measured differently (funds from operations); results are for illustration only.";

export function applicability(sic: string | null | undefined): Applicability {
  const n = Number(sic);
  if (!sic || !Number.isInteger(n)) return { kind: "operating" };
  if (n === 6770) return { kind: "blocked", badge: "Blank check (SPAC)", text: SPAC_TEXT };
  if (n >= 6000 && n <= 6499) return { kind: "financial", badge: "Bank / insurer", text: FINANCIAL_TEXT };
  if (n === 6798) return { kind: "reit", badge: "REIT", text: REIT_TEXT };
  return { kind: "operating" };
}
