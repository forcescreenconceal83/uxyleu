// free signals: https://194-242-56-10.sslip.io/m/gh
// Economic earnings = (ROIC − WACC) × NOA (CLAUDE.md §5), on the same balances as the ROIC
// (ending, or the average of the two year-ends), recorded with the result so the desk says
// which balance it used. Pure, unit-tested.

import { nm, val, type Ratio, type RatioSet } from "./ratios";

export interface EconomicEarnings {
  /** M$. */
  value: Ratio;
  /** ROIC − WACC. */
  spreadOverWacc: Ratio;
  roic: Ratio;
  wacc: Ratio;
  noaM: number;
  basis: RatioSet["balances"]["basis"];
  fallback: string | null;
  end: string;
}

export function economicEarnings(s: RatioSet, wacc: Ratio): EconomicEarnings {
  const roic = s.alternative.roic;
  const spreadOverWacc = !roic.ok ? roic : !wacc.ok ? nm(`WACC is not available: ${wacc.nm}`) : val(roic.value - wacc.value);
  return {
    value: spreadOverWacc.ok ? val(spreadOverWacc.value * s.balances.noaM) : spreadOverWacc,
    spreadOverWacc,
    roic,
    wacc,
    noaM: s.balances.noaM,
    basis: s.balances.basis,
    fallback: s.balances.fallback,
    end: s.end,
  };
}
