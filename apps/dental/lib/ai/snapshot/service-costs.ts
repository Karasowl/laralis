/**
 * Cost, markup and margin of each service, as the Services screen shows them. Pure functions.
 *
 * margin_pct in the database is MARKUP (profit over cost). Here each one has its own name.
 */
import { calculateMonthlyDepreciation } from '@/lib/calc/depreciacion'
import { calculateFixedCostPerMinute, calculateTotalMinutesPerMonth } from '@/lib/calc/tiempo'
import { cents, round2, type Row } from './rows'

export interface CostInputs {
  timeSettings: Row | null
  fixedCosts: Row[]
  assets: Row[]
}

export interface ServiceCost {
  id: string
  name: string
  est_minutes: number
  price_cents: number
  original_price_cents: number | null
  discount_type: string
  discount_value: number
  supplies_count: number
  fixed_cost_cents: number
  variable_cost_cents: number
  total_cost_cents: number
  profit_cents: number
  /** Profit over cost. null without a cost */
  markup_pct: number | null
  /** Profit over price. null without a price */
  margin_on_price_pct: number | null
  has_price: boolean
}

export const assetDepreciation = (asset: Row): number => {
  const months = Number(asset.depreciation_months) || 0
  const price = Number(asset.purchase_price_cents) || 0
  return months > 0 && price > 0 ? calculateMonthlyDepreciation(price, months) : 0
}

export function monthlyFixedCosts({ fixedCosts, assets }: Pick<CostInputs, 'fixedCosts' | 'assets'>) {
  const manual_cents = fixedCosts.reduce((total, row) => total + cents(row.amount_cents), 0)
  const depreciation_cents = assets.reduce((total, row) => total + assetDepreciation(row), 0)
  return { manual_cents, depreciation_cents, total_cents: manual_cents + depreciation_cents }
}

export interface Schedule {
  work_days: number
  hours_per_day: number
  productivity_pct: number
  total_minutes: number
  /** Not rounded: the screens divide by the exact value */
  effective_minutes: number
}

/** null until the clinic saves its schedule. Reads both generations of column names */
export function clinicSchedule(row: Row | null): Schedule | null {
  if (!row) return null
  const work_days = Number(row.working_days_per_month ?? row.work_days) || 0
  const hours_per_day = Number(row.hours_per_day) || 0
  const productivity = Number(row.real_hours_percentage ?? row.real_pct ?? 0) || 0
  const factor = productivity <= 1 ? productivity : productivity / 100
  const total_minutes = calculateTotalMinutesPerMonth(work_days, hours_per_day)
  return {
    work_days,
    hours_per_day,
    productivity_pct: round2(factor * 100),
    total_minutes,
    effective_minutes: total_minutes * factor,
  }
}

export function fixedCostPerMinute(inputs: CostInputs): number {
  const minutes = clinicSchedule(inputs.timeSettings)?.effective_minutes ?? 0
  return minutes > 0 ? calculateFixedCostPerMinute(monthlyFixedCosts(inputs).total_cents, minutes) : 0
}

export function serviceCosts(
  rows: CostInputs & { services: Row[]; recipes: Row[]; supplies: Row[] }
): ServiceCost[] {
  const perMinute = fixedCostPerMinute(rows)
  const supplies = new Map(rows.supplies.map((row) => [String(row.id), row]))

  return rows.services.map((service) => {
    const recipe = rows.recipes.filter((row) => String(row.service_id) === String(service.id))
    const variable = recipe.reduce((total, item) => {
      const supply = supplies.get(String(item.supply_id))
      const portions = Number(supply?.portions) || 0
      const qty = Number(item.qty) || 0
      if (portions <= 0 || qty <= 0) return total
      return total + Math.round(((Number(supply?.price_cents) || 0) / portions) * qty)
    }, 0)
    const est_minutes = Number(service.est_minutes) || 0
    const fixed = Math.round(est_minutes * perMinute)
    const cost = fixed + variable
    const price = cents(service.price_cents)

    return {
      id: String(service.id),
      name: String(service.name ?? ''),
      est_minutes,
      price_cents: price,
      original_price_cents: service.original_price_cents == null ? null : cents(service.original_price_cents),
      discount_type: String(service.discount_type || 'none'),
      discount_value: Number(service.discount_value) || 0,
      supplies_count: recipe.length,
      fixed_cost_cents: fixed,
      variable_cost_cents: variable,
      total_cost_cents: cost,
      profit_cents: price - cost,
      markup_pct: cost > 0 ? round2(((price - cost) / cost) * 100) : null,
      margin_on_price_pct: price > 0 ? round2(((price - cost) / price) * 100) : null,
      has_price: price > 0,
    }
  })
}
