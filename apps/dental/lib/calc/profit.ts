/**
 * Profit of a period, in cents.
 *
 * - Real: money collected minus the expenses that were registered and what the lab and the
 *   specialists of those treatments charged, also when nobody wrote it down.
 * - Gross: billed income minus the materials of the treatments.
 * - Theoretical: billed income minus materials, planned fixed costs and depreciation.
 */
export interface ProfitInput {
  /** Collected from completed treatments. */
  revenueCents: number
  /** Price of the completed treatments, collected or not. */
  billedRevenueCents: number
  variableCostsCents: number
  /** Registered expenses. */
  expensesCents: number
  /** Lab and specialists of the charged treatments that are not in the expenses. */
  missingOutsideCents: number
  /** Planned fixed costs and depreciation for the days of the period that already went by. */
  configuredFixedCents: number
  depreciationCents: number
}

export interface ProfitBreakdown {
  real_profit_cents: number
  real_margin_pct: number
  theoretical_profit_cents: number
  theoretical_margin_pct: number
  /**
   * Materials and planned fixed costs minus what was spent. Positive: less was
   * spent than planned. Depreciation is a cost, but nobody pays it or registers it.
   */
  difference_cents: number
  gross_profit_cents: number
  gross_margin_pct: number
  net_profit_cents: number
  net_margin_pct: number
}

/** Percentage of the income with one decimal, or 0 when there was no income. */
function marginPct(profitCents: number, incomeCents: number): number {
  return incomeCents > 0 ? Math.round((profitCents / incomeCents) * 1000) / 10 : 0
}

export function calculateProfit(input: ProfitInput): ProfitBreakdown {
  const plannedCostsCents = input.variableCostsCents + input.configuredFixedCents + input.depreciationCents
  const spentCents = input.expensesCents + input.missingOutsideCents
  const realProfitCents = input.revenueCents - spentCents
  const grossProfitCents = input.billedRevenueCents - input.variableCostsCents
  const theoreticalProfitCents = input.billedRevenueCents - plannedCostsCents
  const realMarginPct = marginPct(realProfitCents, input.revenueCents)

  return {
    real_profit_cents: realProfitCents,
    real_margin_pct: realMarginPct,
    theoretical_profit_cents: theoreticalProfitCents,
    theoretical_margin_pct: marginPct(theoreticalProfitCents, input.billedRevenueCents),
    difference_cents: input.variableCostsCents + input.configuredFixedCents - spentCents,
    gross_profit_cents: grossProfitCents,
    gross_margin_pct: marginPct(grossProfitCents, input.billedRevenueCents),
    net_profit_cents: realProfitCents,
    net_margin_pct: realMarginPct,
  }
}

/**
 * What the profit would be once the appointments that went by are marked as done, with the lab and the
 * specialists that they take. It is an estimate: only the clinic knows if they happened.
 */
export function estimateCompleteProfitCents(
  realProfitCents: number,
  open: { collectedCents: number; outsideCents: number }
): number {
  return realProfitCents + open.collectedCents - open.outsideCents
}

export interface ProfitBridge {
  /** What the treatments left, with the costs that each one should have. */
  treatments_profit_cents: number
  /** Materials, outside work and chair time of those treatments. */
  calculated_costs_cents: number
  /**
   * Calculated costs minus what was spent. Positive: the treatments take away costs that the real
   * profit does not. Negative: the clinic spent on more than its treatments.
   */
  unregistered_cents: number
  /** What the patients still owe, so it is only in the profit of the treatments. */
  receivable_cents: number
  /** Marked as paid with less money written down than the price. Nobody owes it, and it is not collected either. */
  unrecorded_payment_cents: number
  real_profit_cents: number
}

/** Steps from what the treatments left to the real profit. They always add up. */
export function bridgeToRealProfit(input: {
  treatmentsProfitCents: number
  billedCents: number
  collectedCents: number
  /** Balance of the treatments that are not paid yet. */
  owedCents: number
  /** Registered expenses, and the lab and the specialists that are not among them. */
  spentCents: number
}): ProfitBridge {
  const calculatedCosts = input.billedCents - input.treatmentsProfitCents
  const notCollected = input.billedCents - input.collectedCents

  return {
    treatments_profit_cents: input.treatmentsProfitCents,
    calculated_costs_cents: calculatedCosts,
    unregistered_cents: calculatedCosts - input.spentCents,
    receivable_cents: input.owedCents,
    unrecorded_payment_cents: notCollected - input.owedCents,
    real_profit_cents: input.collectedCents - input.spentCents,
  }
}
