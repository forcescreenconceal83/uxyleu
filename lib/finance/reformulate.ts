// Balance-sheet reformulation (CLAUDE.md §5): operating against financing.
// NOA = NOWC + net operating long-term assets; total capital = net debt +
// equity (+ redeemable shares outside equity); the tie-out compares them and never plugs the difference. Pure,
// unit-tested.

import type { MappedLine, SectionMap } from "./mapping";

/** |NOA − total capital| at or below this passes (rounding in the filing). */
export const TIE_OUT_TOLERANCE_M = 0.5;

/** Operating cash: a share of sales, never more than the cash and short-term investments there are. */
export function operatingCash(cashAndStiM: number, revenueM: number, pct: number): number {
  return Math.max(0, Math.min(cashAndStiM, pct * revenueM));
}

export interface BalanceSheetInput {
  sections: SectionMap[];
  equityM: number;
  revenueM: number;
  operatingCashPct: number;
  /** Capitalised operating leases (pre-ASC 842): asset in NOA, liability in net debt. */
  leasePvM: number;
  /** Redeemable shares outside equity (temporary equity): financing, beside net debt and equity. */
  temporaryEquityM?: number;
}

export interface BalanceSheet {
  cashAndStiM: number;
  operatingCashM: number;
  financialCashM: number;
  operatingCurrentAssetsM: number;
  operatingCurrentLiabilitiesM: number;
  nowcM: number;
  operatingLtAssetsM: number;
  operatingLtLiabilitiesM: number;
  leaseAssetM: number;
  noltaM: number;
  noaM: number;
  debtM: number;
  leaseLiabilityM: number;
  ltInvestmentsM: number;
  netDebtM: number;
  equityM: number;
  temporaryEquityM: number;
  totalCapitalM: number;
  tieOut: TieOut;
}

export interface TieOut {
  /** NOA − total capital. */
  differenceM: number;
  ok: boolean;
  /** Lines left out of both sides until the analyst classifies them. */
  unclassified: MappedLine[];
}

const sum = (lines: MappedLine[]) => lines.reduce((s, l) => s + l.valueM, 0);

/** Every line of a section that counts, with the residual once the analyst classified it. */
function counted(s: SectionMap | undefined): MappedLine[] {
  if (!s) return [];
  return [...s.lines.filter((l) => l.side && l.status !== "needs_mapping"), ...(s.residual?.side ? [s.residual] : [])];
}

function unclassifiedOf(s: SectionMap | undefined): MappedLine[] {
  if (!s) return [];
  return [...s.lines.filter((l) => !l.side || l.status === "needs_mapping"), ...(s.residual && !s.residual.side ? [s.residual] : [])];
}

export const nowc = (opCash: number, opCa: number, opCl: number) => opCash + opCa - opCl;
export const nolta = (opLtAssets: number, leaseAsset: number, opLtLiabilities: number) => opLtAssets + leaseAsset - opLtLiabilities;
export const noa = (nowcM: number, noltaM: number) => nowcM + noltaM;
export const netDebt = (debt: number, leaseLiability: number, financialCash: number, ltInvestments: number) => debt + leaseLiability - financialCash - ltInvestments;
export const totalCapital = (netDebtM: number, equity: number, temporaryEquityM = 0) => netDebtM + equity + temporaryEquityM;

export function tieOut(noaM: number, totalCapitalM: number, unclassified: MappedLine[]): TieOut {
  const differenceM = noaM - totalCapitalM;
  return { differenceM, ok: Math.abs(differenceM) <= TIE_OUT_TOLERANCE_M, unclassified };
}

export function reformulateBalanceSheet(input: BalanceSheetInput): BalanceSheet {
  const by = (k: string) => input.sections.find((s) => s.key === k);
  const ca = counted(by("ca"));
  const cl = counted(by("cl"));
  const nca = counted(by("nca"));
  const ncl = counted(by("ncl"));
  const side = (lines: MappedLine[], s: "operating" | "financial") => lines.filter((l) => l.side === s);

  const cashAndStiM = sum(side(ca, "financial"));
  const operatingCashM = operatingCash(cashAndStiM, input.revenueM, input.operatingCashPct);
  const financialCashM = cashAndStiM - operatingCashM;
  const operatingCurrentAssetsM = sum(side(ca, "operating"));
  const operatingCurrentLiabilitiesM = sum(side(cl, "operating"));
  const nowcM = nowc(operatingCashM, operatingCurrentAssetsM, operatingCurrentLiabilitiesM);
  const operatingLtAssetsM = sum(side(nca, "operating"));
  const operatingLtLiabilitiesM = sum(side(ncl, "operating"));
  const leaseAssetM = input.leasePvM;
  const noltaM = nolta(operatingLtAssetsM, leaseAssetM, operatingLtLiabilitiesM);
  const noaM = noa(nowcM, noltaM);
  const debtM = sum(side(cl, "financial")) + sum(side(ncl, "financial"));
  const leaseLiabilityM = input.leasePvM;
  const ltInvestmentsM = sum(side(nca, "financial"));
  const netDebtM = netDebt(debtM, leaseLiabilityM, financialCashM, ltInvestmentsM);
  const temporaryEquityM = input.temporaryEquityM ?? 0;
  const totalCapitalM = totalCapital(netDebtM, input.equityM, temporaryEquityM);
  const unclassified = ["ca", "cl", "nca", "ncl"].flatMap((k) => unclassifiedOf(by(k)));
  return {
    cashAndStiM,
    operatingCashM,
    financialCashM,
    operatingCurrentAssetsM,
    operatingCurrentLiabilitiesM,
    nowcM,
    operatingLtAssetsM,
    operatingLtLiabilitiesM,
    leaseAssetM,
    noltaM,
    noaM,
    debtM,
    leaseLiabilityM,
    ltInvestmentsM,
    netDebtM,
    equityM: input.equityM,
    temporaryEquityM,
    totalCapitalM,
    tieOut: tieOut(noaM, totalCapitalM, unclassified),
  };
}
