// The XBRL tags step 7 reads to tell a SPAC, a bank or an insurer from its
// data, whatever its SIC code says (lib/checks/applicability.ts). Kept apart so
// lib/finance/tags.ts can add them to the facts the server sends.

/** Cash and securities held in a SPAC's trust account. */
export const TRUST_TAGS = ["AssetsHeldInTrustNoncurrent", "AssetsHeldInTrustCurrent", "AssetsHeldInTrust"] as const;
/** Customer deposits: a bank's main funding. */
export const DEPOSIT_TAGS = ["Deposits"] as const;
/** Loans to customers: a bank's main asset. */
export const LOAN_TAGS = ["LoansAndLeasesReceivableNetReportedAmount", "LoansAndLeasesReceivableNetOfDeferredIncome", "LoansAndLeasesReceivableGrossCarryingAmount"] as const;
/** Policy and claims reserves: an insurer's main liability. */
export const INSURANCE_TAGS = ["LiabilityForFuturePolicyBenefits", "LiabilityForUnpaidClaimsAndClaimsAdjustmentExpense", "LiabilityForClaimsAndClaimsAdjustmentExpense", "PolicyholderFunds"] as const;

export const SIGNAL_TAGS = [...TRUST_TAGS, ...DEPOSIT_TAGS, ...LOAN_TAGS, ...INSURANCE_TAGS] as const;
