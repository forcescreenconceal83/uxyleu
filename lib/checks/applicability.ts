// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
// Applicability from the data, not only the SIC code (docs/decisions.md,
// "Step 7: applicability signals"). The SIC screen (lib/finance/applicability.ts)
// blocks a SPAC and puts a banner on a bank, an insurer or a REIT; the XBRL facts
// can tell the same story when the SIC is elsewhere:
// - SPAC: assets held in trust, no revenue, redeemable shares (temporary equity);
// - bank: customer deposits or loans above 30% of total assets;
// - insurer: policy and claims reserves above 30% of total assets.
// When the SIC and the data disagree, both reasons are shown. Pure, unit-tested.

import { applicability, type Applicability } from "../finance/applicability";
import { findFact, type FactSet } from "../finance/facts";
import { IS_LINES, SUBTOTAL_TAGS } from "../finance/tags";
import { DEPOSIT_TAGS, INSURANCE_TAGS, LOAN_TAGS, TRUST_TAGS } from "./signals";

/** A balance-sheet signal counts above this share of total assets. */
export const SIGNAL_SHARE = 0.3;

export interface Signal {
  kind: "spac" | "bank" | "insurer";
  /** "Deposits are 56.1% of total assets (Deposits, 2,406,032.0 M$)". */
  reason: string;
  tag: string | null;
}

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const m1 = (n: number) => `${n < 0 ? "−" : ""}${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`;

const first = (facts: FactSet, tags: readonly string[], kind: "instant" | "duration") => {
  for (const t of tags) {
    const f = findFact(facts, t, "current", kind);
    if (f) return { tag: t, valueM: f.valueM };
  }
  return null;
};

/**
 * Redeemable shares outside equity, from the facts alone (before step 4 maps the statements): the
 * tagged carrying amount, else — when an accretion to redemption value is reported — liabilities and
 * equity less liabilities less equity, as step 4 derives it.
 */
export function temporaryEquityFromFacts(facts: FactSet): number {
  const te = first(facts, SUBTOTAL_TAGS.temporaryEquity, "instant");
  if (te) return te.valueM;
  const hint = SUBTOTAL_TAGS.temporaryEquityHint.some((t) => findFact(facts, t, "current", "duration") || findFact(facts, t, "current", "instant"));
  const v = (t: string) => findFact(facts, t, "current", "instant")?.valueM;
  const le = v("LiabilitiesAndStockholdersEquity");
  const l = v("Liabilities");
  const e = v("StockholdersEquity");
  return hint && le !== undefined && l !== undefined && e !== undefined ? Math.max(0, le - l - e) : 0;
}

/** What the XBRL facts say about the kind of company, current year. `temporaryEquityM`: from the mapped statements (else from the facts). */
export function dataSignals(facts: FactSet, temporaryEquityM = temporaryEquityFromFacts(facts)): Signal[] {
  const assets = findFact(facts, "Assets", "current", "instant")?.valueM ?? null;
  const out: Signal[] = [];
  const share = (tags: readonly string[], kind: Signal["kind"], what: string) => {
    const f = first(facts, tags, "instant");
    if (!f || !assets || assets <= 0) return;
    const s = f.valueM / assets;
    if (s > SIGNAL_SHARE) out.push({ kind, tag: f.tag, reason: `${what} are ${pct(s)} of total assets (${f.tag}, ${m1(f.valueM)} M$)` });
  };
  share(DEPOSIT_TAGS, "bank", "Customer deposits");
  share(LOAN_TAGS, "bank", "Loans to customers");
  share(INSURANCE_TAGS, "insurer", "Policy and claims reserves");

  const trust = first(facts, TRUST_TAGS, "instant");
  const revenue = first(facts, IS_LINES.revenue.tags, "duration");
  const noRevenue = !revenue || revenue.valueM === 0;
  if (trust && trust.valueM > 0 && noRevenue && temporaryEquityM > 0)
    out.push({ kind: "spac", tag: trust.tag, reason: `${m1(trust.valueM)} M$ held in a trust account (${trust.tag}), no revenue, and ${m1(temporaryEquityM)} M$ of redeemable shares outside equity` });
  return out;
}

export interface Fit {
  /** What the desk applies: the SIC screen, or the data when they disagree and the data is the stronger case. */
  applicability: Applicability;
  sic: Applicability;
  signals: Signal[];
  /** The SIC and the data tell different stories. */
  disagree: boolean;
  /** Both reasons, in words, when they disagree. */
  reason: string;
}

const SIC_WORD: Record<Applicability["kind"], string> = { operating: "an operating company", blocked: "a blank-check company (SPAC)", financial: "a bank or insurer", reit: "a real-estate investment trust" };
const SIGNAL_WORD: Record<Signal["kind"], string> = { spac: "a blank-check company (SPAC)", bank: "a bank", insurer: "an insurer" };

/** The SIC screen combined with the data signals. A data SPAC is blocked like a SIC SPAC; a data bank or insurer gets the banner. */
export function fitFrom(sic: string | null | undefined, facts: FactSet | null, temporaryEquityM?: number): Fit {
  const bySic = applicability(sic);
  const signals = facts ? dataSignals(facts, temporaryEquityM ?? temporaryEquityFromFacts(facts)) : [];
  const spac = signals.find((s) => s.kind === "spac");
  const fin = signals.find((s) => s.kind !== "spac");
  const fromData: Applicability | null = spac ? applicability("6770") : fin ? applicability("6000") : null;
  const dataKind = fromData?.kind ?? "operating";
  // A REIT holds real estate, not deposits: its SIC is not contradicted by an absence of bank signals.
  const disagree = bySic.kind === "reit" ? !!fromData : dataKind !== bySic.kind;
  const sicText = sic ? `SIC ${sic} says ${SIC_WORD[bySic.kind]}` : `No SIC code is on file, which says ${SIC_WORD.operating}`;
  const dataText = signals.length ? `the data says ${SIGNAL_WORD[(spac ?? fin)!.kind]}: ${signals.map((s) => s.reason).join("; ")}` : "the data shows no deposits, loans, insurance reserves or trust account above the thresholds";
  // The stricter treatment wins: blocked > banner > nothing.
  const rank = (a: Applicability) => (a.kind === "blocked" ? 3 : a.kind === "operating" ? 0 : a.kind === "financial" ? 2 : 1);
  const applied = fromData && rank(fromData) > rank(bySic) ? fromData : bySic;
  return { applicability: applied, sic: bySic, signals, disagree, reason: disagree ? `${sicText}; ${dataText}.` : "" };
}
