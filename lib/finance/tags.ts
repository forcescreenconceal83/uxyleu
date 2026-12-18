// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
// Which XBRL tags can stand for each statement line (docs/decisions.md,
// "Step 4: statement mapping"). Tags are listed in priority order; the fit in
// lib/finance/fit.ts decides which present tags make up a section, and a line
// that stays ambiguous is shown as "Needs mapping", never guessed. us-gaap only.

import { SIGNAL_TAGS } from "../checks/signals";

export type Side = "operating" | "financial";

export interface LineDef {
  key: string;
  label: string;
  /** Alternatives for the same line, in priority order. */
  tags: string[];
  side: Side;
  /** A face-statement line: fits that include it are preferred over fits that do not. */
  anchor?: boolean;
  /** A financial line that filers often fold into an "other" line (carved out when not on its own). */
  nestable?: boolean;
  /** An "accrued / other" line that can hold a nested financial line. */
  container?: boolean;
  /** The side is decided by a rule (equity-method investments: where their income is reported). */
  sideRule?: "equityMethod";
  /** Other tags the line goes by on the face of a filing's own statements (never used in the company-facts fit). */
  faceTags?: string[];
}

export type SectionKey = "ca" | "cl" | "nca" | "ncl";

export interface SectionDef {
  key: SectionKey;
  label: string;
  lines: LineDef[];
}

export const SECTIONS: SectionDef[] = [
  {
    key: "ca",
    label: "Current assets",
    lines: [
      { key: "cash", label: "Cash and cash equivalents", tags: ["CashAndCashEquivalentsAtCarryingValue", "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents", "Cash"], side: "financial", anchor: true },
      {
        key: "sti",
        label: "Short-term investments",
        tags: ["MarketableSecuritiesCurrent", "ShortTermInvestments", "AvailableForSaleSecuritiesCurrent", "AvailableForSaleSecuritiesDebtSecuritiesCurrent", "HeldToMaturitySecuritiesCurrent"],
        side: "financial",
      },
      { key: "receivables", label: "Accounts receivable", tags: ["AccountsReceivableNetCurrent"], side: "operating", anchor: true },
      // Customer money held by a platform (offset by the amounts payable to customers).
      { key: "customerFunds", label: "Funds held for customers", tags: ["FundsHeldForClients"], side: "operating" },
      { key: "nontrade", label: "Other receivables", tags: ["NontradeReceivablesCurrent", "OtherReceivablesNetCurrent"], side: "operating" },
      { key: "inventory", label: "Inventories", tags: ["InventoryNet"], side: "operating", anchor: true },
      { key: "prepaid", label: "Prepaid expenses and other current assets", tags: ["PrepaidExpenseAndOtherAssetsCurrent", "PrepaidExpenseCurrent"], side: "operating" },
      { key: "otherCa", label: "Other current assets", tags: ["OtherAssetsCurrent"], side: "operating" },
      { key: "dtaCurrent", label: "Deferred income taxes (current)", tags: ["DeferredTaxAssetsNetCurrent"], side: "operating" },
      // Tags without current/non-current in their name (Symantec's deferred commissions): the fit places them.
      { key: "deferredCosts", label: "Deferred costs (current)", tags: ["DeferredCostsCurrent", "OtherDeferredCostsNet", "DeferredSalesCommission"], side: "operating" },
    ],
  },
  {
    key: "cl",
    label: "Current liabilities",
    lines: [
      { key: "currentDebt", label: "Current portion of long-term debt", tags: ["LongTermDebtCurrent", "DebtCurrent", "ConvertibleNotesPayableCurrent"], side: "financial" },
      { key: "shortBorrowings", label: "Short-term borrowings", tags: ["ShortTermBorrowings"], side: "financial" },
      { key: "commercialPaper", label: "Commercial paper", tags: ["CommercialPaper"], side: "financial" },
      { key: "capLeaseCurrent", label: "Capital lease obligations (current)", tags: ["CapitalLeaseObligationsCurrent"], side: "financial", nestable: true },
      { key: "finLeaseCurrent", label: "Finance lease liabilities (current)", tags: ["FinanceLeaseLiabilityCurrent"], side: "financial", nestable: true },
      { key: "opLeaseCurrent", label: "Operating lease liabilities (current, ASC 842)", tags: ["OperatingLeaseLiabilityCurrent"], side: "financial", nestable: true },
      { key: "payables", label: "Accounts payable", tags: ["AccountsPayableCurrent"], side: "operating", anchor: true },
      { key: "payablesAndAccrued", label: "Accounts payable and accrued liabilities", tags: ["AccountsPayableAndAccruedLiabilitiesCurrent"], side: "operating", container: true },
      { key: "customerLiability", label: "Amounts payable to customers", tags: ["ContractWithCustomerLiability"], side: "operating" },
      { key: "accrued", label: "Accrued liabilities", tags: ["AccruedLiabilitiesCurrent"], side: "operating", container: true },
      { key: "employee", label: "Employee-related liabilities", tags: ["EmployeeRelatedLiabilitiesCurrent"], side: "operating" },
      { key: "deferredRevenueCurrent", label: "Deferred revenue (current)", tags: ["DeferredRevenueCurrent", "ContractWithCustomerLiabilityCurrent"], side: "operating" },
      { key: "taxesPayable", label: "Income taxes payable", tags: ["AccruedIncomeTaxesCurrent", "TaxesPayableCurrent"], side: "operating" },
      { key: "restructuringReserve", label: "Restructuring reserve", tags: ["RestructuringReserveCurrent"], side: "operating" },
      { key: "otherCl", label: "Other current liabilities", tags: ["OtherLiabilitiesCurrent"], side: "operating", container: true },
    ],
  },
  {
    key: "nca",
    label: "Non-current assets",
    lines: [
      {
        key: "lti",
        label: "Long-term investments",
        tags: ["LongTermInvestments", "MarketableSecuritiesNoncurrent", "AvailableForSaleSecuritiesNoncurrent", "AvailableForSaleSecuritiesDebtSecuritiesNoncurrent", "HeldToMaturitySecuritiesNoncurrent"],
        side: "financial",
      },
      { key: "otherInvestments", label: "Other investments", tags: ["OtherInvestments"], side: "financial" },
      // Operating when its income is reported inside operating income, financial when below (mapping.ts).
      { key: "equityMethod", label: "Equity-method investments", tags: ["EquityMethodInvestments"], side: "operating", sideRule: "equityMethod", faceTags: ["InvestmentsInAffiliatesSubsidiariesAssociatesAndJointVentures", "InvestmentsInAffiliatesSubsidiariesAssociatesAndJointVenturesFairValueDisclosure", "EquityMethodInvestmentsFairValueDisclosure"] },
      { key: "ppe", label: "Property, plant and equipment", tags: ["PropertyPlantAndEquipmentNet"], side: "operating", anchor: true },
      { key: "goodwill", label: "Goodwill", tags: ["Goodwill"], side: "operating", anchor: true },
      { key: "goodwillAndIntangibles", label: "Goodwill and intangible assets", tags: ["IntangibleAssetsNetIncludingGoodwill"], side: "operating" },
      { key: "intangibles", label: "Intangible assets", tags: ["IntangibleAssetsNetExcludingGoodwill", "FiniteLivedIntangibleAssetsNet"], side: "operating" },
      { key: "rou", label: "Operating lease right-of-use assets (ASC 842)", tags: ["OperatingLeaseRightOfUseAsset"], side: "operating" },
      { key: "dtaNoncurrent", label: "Deferred income taxes", tags: ["DeferredIncomeTaxAssetsNet", "DeferredTaxAssetsNetNoncurrent"], side: "operating" },
      { key: "deferredCostsNoncurrent", label: "Deferred costs (non-current)", tags: ["DeferredCostsNoncurrent", "DeferredSalesCommission", "OtherDeferredCostsNet"], side: "operating" },
      { key: "otherNca", label: "Other non-current assets", tags: ["OtherAssetsNoncurrent"], side: "operating" },
    ],
  },
  {
    key: "ncl",
    label: "Non-current liabilities",
    lines: [
      { key: "ltDebt", label: "Long-term debt", tags: ["LongTermDebtNoncurrent", "LongTermDebt", "ConvertibleNotesPayable"], side: "financial" },
      { key: "capLeaseNoncurrent", label: "Capital lease obligations", tags: ["CapitalLeaseObligationsNoncurrent"], side: "financial", nestable: true },
      { key: "finLeaseNoncurrent", label: "Finance lease liabilities", tags: ["FinanceLeaseLiabilityNoncurrent"], side: "financial", nestable: true },
      { key: "opLeaseNoncurrent", label: "Operating lease liabilities (ASC 842)", tags: ["OperatingLeaseLiabilityNoncurrent"], side: "financial", nestable: true },
      { key: "deferredRevenueNoncurrent", label: "Deferred revenue (non-current)", tags: ["DeferredRevenueNoncurrent", "ContractWithCustomerLiabilityNoncurrent"], side: "operating" },
      { key: "dtl", label: "Deferred income taxes", tags: ["DeferredTaxLiabilitiesNoncurrent", "DeferredIncomeTaxLiabilitiesNet"], side: "operating" },
      { key: "taxNoncurrent", label: "Long-term income taxes payable", tags: ["AccruedIncomeTaxesNoncurrent", "LiabilityForUncertainTaxPositionsNoncurrent"], side: "operating" },
      { key: "aro", label: "Asset retirement obligations", tags: ["AssetRetirementObligationsNoncurrent"], side: "operating" },
      { key: "otherNcl", label: "Other long-term liabilities", tags: ["OtherLiabilitiesNoncurrent", "DeferredTaxAndOtherLiabilitiesNoncurrent"], side: "operating", container: true },
    ],
  },
];

/** Section subtotals; the first that resolves is used (see mapping.ts). */
export const SUBTOTAL_TAGS = {
  assetsCurrent: ["AssetsCurrent"],
  liabilitiesCurrent: ["LiabilitiesCurrent"],
  assets: ["Assets"],
  assetsNoncurrent: ["AssetsNoncurrent"],
  liabilities: ["Liabilities"],
  liabilitiesNoncurrent: ["LiabilitiesNoncurrent"],
  liabilitiesAndEquity: ["LiabilitiesAndStockholdersEquity"],
  equity: ["StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest", "StockholdersEquity"],
  minorityInterest: ["MinorityInterest"],
  /** Redeemable shares outside equity (SPAC trust shares, redeemable preferred): a financing claim. */
  temporaryEquity: ["TemporaryEquityCarryingAmountIncludingPortionAttributableToNoncontrollingInterests", "TemporaryEquityCarryingAmountAttributableToParent", "TemporaryEquityRedemptionValue"],
  /** Signs that redeemable shares exist when their carrying amount is not tagged (then derived from the balance sheet). */
  temporaryEquityHint: ["TemporaryEquityAccretionToRedemptionValueAdjustment", "TemporaryEquityAccretionToRedemptionValue"],
};

/** Income statement lines (annual durations). */
export const IS_LINES = {
  revenue: { label: "Revenue", tags: ["Revenues", "RevenueFromContractWithCustomerExcludingAssessedTax", "RevenueFromContractWithCustomerIncludingAssessedTax", "SalesRevenueNet", "SalesRevenueGoodsNet"] },
  operatingIncome: { label: "Operating income", tags: ["OperatingIncomeLoss"] },
  pretax: {
    label: "Income before income taxes",
    tags: [
      "IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest",
      "IncomeLossFromContinuingOperationsBeforeIncomeTaxesMinorityInterestAndIncomeLossFromEquityMethodInvestments",
      "IncomeLossFromContinuingOperationsBeforeIncomeTaxesDomesticAndForeign",
    ],
  },
  tax: { label: "Income tax expense", tags: ["IncomeTaxExpenseBenefit"] },
  netIncome: { label: "Net income", tags: ["NetIncomeLoss", "ProfitLoss"] },
} as const;

export type IsLineKey = keyof typeof IS_LINES;

/** The non-operating lines between operating income and pre-tax income; sign = effect on pre-tax income. */
export const NONOP_LINES: (LineDef & { sign: 1 | -1 })[] = [
  { key: "interestExpense", label: "Interest expense", tags: ["InterestExpense", "InterestAndDebtExpense", "InterestExpenseNonoperating", "InterestExpenseDebt"], side: "financial", sign: -1, anchor: true },
  { key: "interestIncome", label: "Interest income", tags: ["InvestmentIncomeInterest", "InvestmentIncomeNet", "InvestmentIncomeInterestAndDividend", "InterestAndOtherIncome", "InvestmentIncomeNonoperating"], side: "financial", sign: 1, anchor: true },
  // A net figure (positive = net income); some filers use it for interest expense alone (Airbnb's "Interest expense").
  { key: "netInterest", label: "Interest income (expense), net", tags: ["InterestIncomeExpenseNonoperatingNet", "InterestIncomeExpenseNet"], side: "financial", sign: 1 },
  { key: "otherNonop", label: "Other income (expense), net", tags: ["OtherNonoperatingIncomeExpense", "NonoperatingIncomeExpense"], side: "financial", sign: 1 },
  // Only when needed to reach pre-tax income: then it is reported below operating income.
  { key: "equityMethodIncome", label: "Income from equity-method investments", tags: ["IncomeLossFromEquityMethodInvestments"], side: "financial", sign: 1 },
];

/** After-tax items between pre-tax income less tax and net income (kept out of NOPAT); sign = effect on net income. */
export const AFTER_TAX_LINES: { key: string; label: string; tags: string[]; sign: 1 | -1 }[] = [
  { key: "equityMethod", label: "Equity-method income", tags: ["IncomeLossFromEquityMethodInvestments"], sign: 1 },
  { key: "discontinued", label: "Discontinued operations", tags: ["IncomeLossFromDiscontinuedOperationsNetOfTax"], sign: 1 },
];

/** Cash returned through buybacks, or treasury stock held: the first reason for negative equity. */
export const BUYBACK_TAGS = ["PaymentsForRepurchaseOfCommonStock", "TreasuryStockValue", "TreasuryStockCommonValue"] as const;

/**
 * One-off tax items in the income-tax Note's rate reconciliation (lib/finance/taxItems.ts): the amount
 * (USD) when tagged, else the percentage of pre-tax income. Cross-checks are shown, never used.
 */
export const TAX_ITEM_TAGS = [
  { key: "valuationAllowance", label: "Change in the valuation allowance on deferred tax assets", usd: "IncomeTaxReconciliationChangeInDeferredTaxAssetsValuationAllowance", pct: "EffectiveIncomeTaxRateReconciliationChangeInDeferredTaxAssetsValuationAllowance", crossCheck: "ValuationAllowanceDeferredTaxAssetChangeInAmount" },
  { key: "transitionTax", label: "One-time transition tax (Tax Cuts and Jobs Act)", usd: "TaxCutsAndJobsActOf2017IncompleteAccountingTransitionTaxForAccumulatedForeignEarningsProvisionalIncomeTaxExpense", pct: "EffectiveIncomeTaxRateReconciliationTaxCutsAndJobsActOf2017Percent", crossCheck: null },
  { key: "taxActChange", label: "Remeasurement of deferred taxes for a change in tax law", usd: "IncomeTaxReconciliationChangeInEnactedTaxRate", pct: "EffectiveIncomeTaxRateReconciliationChangeInEnactedTaxRate", crossCheck: null },
  { key: "repatriation", label: "Tax on repatriation of foreign earnings", usd: "IncomeTaxReconciliationRepatriationOfForeignEarnings", pct: "EffectiveIncomeTaxRateReconciliationRepatriationOfForeignEarnings", crossCheck: null },
  { key: "settlements", label: "Tax settlements", usd: "IncomeTaxReconciliationTaxSettlements", pct: "EffectiveIncomeTaxRateReconciliationTaxSettlements", crossCheck: null },
] as const;

export const STATUTORY_RATE_TAG = "EffectiveIncomeTaxRateReconciliationAtFederalStatutoryIncomeTaxRate";
/** Net income attributable to noncontrolling interest (ProfitLoss − NetIncomeLoss). */
export const NCI_INCOME_TAG = "NetIncomeLossAttributableToNoncontrollingInterest";
/** ASC 842: the disclosed weighted-average discount rate of operating leases (informational). */
export const LEASE_DISCOUNT_RATE_TAG = "OperatingLeaseWeightedAverageDiscountRatePercent";

/** Pre-ASC 842 future minimum operating lease payments (Note), year 1 … 5 and thereafter. */
export const LEASE_SCHEDULE_TAGS = [
  "OperatingLeasesFutureMinimumPaymentsDueCurrent",
  "OperatingLeasesFutureMinimumPaymentsDueInTwoYears",
  "OperatingLeasesFutureMinimumPaymentsDueInThreeYears",
  "OperatingLeasesFutureMinimumPaymentsDueInFourYears",
  "OperatingLeasesFutureMinimumPaymentsDueInFiveYears",
  "OperatingLeasesFutureMinimumPaymentsDueThereafter",
] as const;
export const LEASE_TOTAL_TAG = "OperatingLeasesFutureMinimumPaymentsDue";

/** Every tag step 4 reads (the facts route sends only these). */
export const ALL_TAGS = new Set<string>([
  ...SECTIONS.flatMap((s) => s.lines.flatMap((l) => l.tags)),
  ...Object.values(SUBTOTAL_TAGS).flat(),
  ...Object.values(IS_LINES).flatMap((l) => l.tags),
  ...NONOP_LINES.flatMap((l) => l.tags),
  ...AFTER_TAX_LINES.flatMap((l) => l.tags),
  STATUTORY_RATE_TAG,
  NCI_INCOME_TAG,
  ...BUYBACK_TAGS,
  ...TAX_ITEM_TAGS.flatMap((t) => [t.usd, t.pct, ...(t.crossCheck ? [t.crossCheck] : [])]),
  LEASE_DISCOUNT_RATE_TAG,
  ...LEASE_SCHEDULE_TAGS,
  LEASE_TOTAL_TAG,
  // Step 7: data signals of a SPAC, a bank or an insurer.
  ...SIGNAL_TAGS,
]);
