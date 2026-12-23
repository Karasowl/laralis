import { describe, expect, it } from 'vitest'
import { fixedCostPerMinuteCents } from './clinic-costs'

const schedule = { work_days: 22, hours_per_day: 8, real_pct: 0.8 }
const fixedCosts = [{ amount_cents: 1850000 }, { amount_cents: 325050 }, { amount_cents: 1200000 }]
const assets = [
  { purchase_price_cents: 9600000, depreciation_months: 60 },
  { purchase_price_cents: 1800000, depreciation_months: 36 },
]

describe('fixedCostPerMinuteCents', () => {
  it('shares the monthly costs and the depreciation among the productive minutes', () => {
    // 35,850.50 pesos / 8,448 minutes
    expect(fixedCostPerMinuteCents(schedule, fixedCosts, assets)).toBe(424)
  })

  it('reads the monthly days and the percentage in either of their stored forms', () => {
    const stored = { work_days: 6, working_days_per_month: 22, hours_per_day: 8, real_hours_percentage: 80 }
    expect(fixedCostPerMinuteCents(stored, fixedCosts, assets)).toBe(424)
  })

  it('leaves out an asset without months, as the assets screen does', () => {
    const incomplete = { purchase_price_cents: 5000000, depreciation_months: null }
    expect(fixedCostPerMinuteCents(schedule, fixedCosts, [...assets, incomplete])).toBe(424)
  })

  it('is zero while the schedule or the costs are missing', () => {
    expect(fixedCostPerMinuteCents(null, fixedCosts, assets)).toBe(0)
    expect(fixedCostPerMinuteCents({ ...schedule, real_pct: 0 }, fixedCosts, assets)).toBe(0)
    expect(fixedCostPerMinuteCents({ hours_per_day: 8, real_pct: 80 }, fixedCosts, assets)).toBe(0)
    expect(fixedCostPerMinuteCents(schedule, [], [])).toBe(0)
  })
})
