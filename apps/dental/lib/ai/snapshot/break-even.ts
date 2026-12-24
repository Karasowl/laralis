/**
 * Monthly break-even, as the panel and the break-even screen calculate it. Pure function.
 *
 * The share of materials comes from the completed treatments of the last 90 days. Without
 * any, the screen assumes 35%, and so does this.
 */
import { calculateBreakEvenPoint, calculateRequiredServices } from '@/lib/calc/puntoEquilibrio'
import { cents, dayOf, round2, type Row } from './rows'
import { inRange, lastDays } from './period-totals'
import { monthlyFixedCosts } from './service-costs'

const LOOKBACK_DAYS = 90
const ASSUMED_VARIABLE_COST_PCT = 35

export interface BreakEven {
  fixed_costs_cents: number
  depreciation_cents: number
  fixed_total_cents: number
  variable_cost_pct: number
  contribution_margin_pct: number
  variable_cost_source: 'last_90_days' | 'assumed'
  treatments_used: number
  /** null when the materials cost as much as the price: no income is enough */
  revenue_needed_cents: number | null
  average_treatment_cents: number | null
  treatments_needed: number | null
}

export function breakEven(
  rows: { treatments: Row[]; fixedCosts: Row[]; assets: Row[] },
  today: string
): BreakEven {
  const fixed = monthlyFixedCosts(rows)
  // Both ends count, so 90 days back are 91 calendar days
  const range = lastDays(today, LOOKBACK_DAYS + 1)
  const sample = rows.treatments.filter(
    (row) => row.status === 'completed' && cents(row.price_cents) > 0 && inRange(dayOf(row.treatment_date), range)
  )
  const billed = sample.reduce((total, row) => total + cents(row.price_cents), 0)
  const materials = sample.reduce(
    (total, row) => total + Math.min(cents(row.variable_cost_cents), cents(row.price_cents)),
    0
  )
  const share = sample.length > 0 ? materials / billed : ASSUMED_VARIABLE_COST_PCT / 100
  const needed =
    share < 1
      ? calculateBreakEvenPoint({ monthlyFixedCostsCents: fixed.total_cents, averageVariablePercentage: share })
          .breakEvenRevenueCents
      : null
  const average = sample.length > 0 ? Math.round(billed / sample.length) : null

  return {
    fixed_costs_cents: fixed.manual_cents,
    depreciation_cents: fixed.depreciation_cents,
    fixed_total_cents: fixed.total_cents,
    variable_cost_pct: round2(share * 100),
    contribution_margin_pct: round2((1 - share) * 100),
    variable_cost_source: sample.length > 0 ? 'last_90_days' : 'assumed',
    treatments_used: sample.length,
    revenue_needed_cents: needed,
    average_treatment_cents: average,
    treatments_needed: needed !== null && average ? calculateRequiredServices(needed, average) : null,
  }
}
