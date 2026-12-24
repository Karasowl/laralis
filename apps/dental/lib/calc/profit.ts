/**
 * Profit of a period, in cents.
 *
 * - Real: money collected minus the expenses that were registered.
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
   * Materials and planned fixed costs minus registered expenses. Positive: less was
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
  const realProfitCents = input.revenueCents - input.expensesCents
  const grossProfitCents = input.billedRevenueCents - input.variableCostsCents
  const theoreticalProfitCents = input.billedRevenueCents - plannedCostsCents
  const realMarginPct = marginPct(realProfitCents, input.revenueCents)

  return {
    real_profit_cents: realProfitCents,
    real_margin_pct: realMarginPct,
    theoretical_profit_cents: theoreticalProfitCents,
    theoretical_margin_pct: marginPct(theoreticalProfitCents, input.billedRevenueCents),
    difference_cents: input.variableCostsCents + input.configuredFixedCents - input.expensesCents,
    gross_profit_cents: grossProfitCents,
    gross_margin_pct: marginPct(grossProfitCents, input.billedRevenueCents),
    net_profit_cents: realProfitCents,
    net_margin_pct: realMarginPct,
  }
}
