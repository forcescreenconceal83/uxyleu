// free signals: https://194-242-56-10.sslip.io/m/gh
// Step 8 on the demo runs, as the tests use it: step 5's figures (test/roicRuns.ts), the diluted
// EPS read from the EDGAR fixtures (test/fixtures/eps) and the rating at the default neutral band.
import aapl from "./fixtures/eps/aapl-fy2024.json";
import abnb from "./fixtures/eps/abnb-fy2023.json";
import nvda from "./fixtures/eps/nvda-fy2015.json";
import symc from "./fixtures/eps/symc-fy2015.json";
import { roicOf, type RoicKey } from "./roicRuns";
import { epsFrom } from "../lib/report/eps";
import { roicAssumptionEntry } from "../lib/roic/decisions";
import { ratingFor, ratingInput } from "../lib/report/rating";

const EPS = { NVDA: nvda, SYMC: symc, AAPL: aapl, ABNB: abnb } as const;
export type RatingKey = keyof typeof EPS;

/**
 * Airbnb's SIC (7370) maps to several industries: step 5 asks the analyst. The tests settle it
 * as a labelled test decision (an online platform: Software (Internet)).
 */
function step5Journal(key: RatingKey) {
  if (key !== "ABNB") return [];
  const base = roicOf("ABNB").state.assumptions;
  return [roicAssumptionEntry([], "industry", "Software (Internet)", { reason: "Test decision: an online marketplace, priced like internet software", base, now: new Date("2026-11-01T09:00:00Z") })];
}

export function ratingOf(key: RatingKey, opts: { neutralBand?: number; noEps?: boolean } = {}) {
  const n = roicOf(key as RoicKey, { journal: step5Journal(key) });
  const eps = opts.noEps ? null : epsFrom(EPS[key] as never, n.facts.accession, n.facts.periodEnd, n.facts.priorEnd);
  const input = ratingInput(n.ratios, n.wacc.wacc, { eps, statements: n.r.current.statements });
  return { ...n, eps, input, rating: ratingFor(input, { neutralBand: opts.neutralBand }) };
}
