import { describe, expect, it } from 'vitest'
import { calculateVariableCostShare, resolveVariableCostWindow } from './variable-cost-share'

const row = (price_cents: number, variable_cost_cents: number, extra = {}) => ({
  status: 'completed',
  treatment_date: '2026-05-10',
  price_cents,
  variable_cost_cents,
  ...extra,
})

describe('variable cost share of the income', () => {
  it('divides all the materials by all the income', () => {
    expect(calculateVariableCostShare([row(100000, 10000), row(300000, 90000)])).toEqual({
      percentage: 25,
      revenueCents: 400000,
      variableCostCents: 100000,
      sampleSize: 2,
    })
  })

  it('keeps the materials of free and refunded treatments, they were used', () => {
    const share = calculateVariableCostShare([
      row(100000, 10000),
      row(0, 5000),
      row(100000, 10000, { is_refunded: true }),
    ])
    expect(share).toEqual({ percentage: 25, revenueCents: 100000, variableCostCents: 25000, sampleSize: 3 })
  })

  it('ignores cancelled and pending treatments', () => {
    const share = calculateVariableCostShare([
      row(100000, 10000),
      row(100000, 90000, { status: 'cancelled' }),
      row(100000, 90000, { status: 'scheduled' }),
    ])
    expect(share.percentage).toBe(10)
    expect(share.sampleSize).toBe(1)
  })

  it('has no share without income, and never goes over 100', () => {
    expect(calculateVariableCostShare([])).toMatchObject({ percentage: 0, sampleSize: 0 })
    expect(calculateVariableCostShare([row(0, 5000)])).toMatchObject({ percentage: 0, sampleSize: 0 })
    expect(calculateVariableCostShare([row(1000, 5000)]).percentage).toBe(100)
  })
})

describe('days used to measure the variable cost', () => {
  it('uses the last 90 days when no period is selected', () => {
    expect(resolveVariableCostWindow({ today: '2026-12-23' })).toEqual({ from: '2026-09-25', to: '2026-12-23', days: 90 })
  })

  it('ends with the selected period, so an old month keeps its own percentage', () => {
    expect(resolveVariableCostWindow({ today: '2026-12-23', from: '2026-05-01', to: '2026-05-31' }))
      .toEqual({ from: '2026-03-03', to: '2026-05-31', days: 90 })
  })

  it('never goes past today: the month in progress uses the same days as the break-even page', () => {
    expect(resolveVariableCostWindow({ today: '2026-12-23', from: '2026-12-01', to: '2026-12-31' }))
      .toEqual({ from: '2026-09-25', to: '2026-12-23', days: 90 })
  })

  it('covers the whole period when it is longer than 90 days', () => {
    expect(resolveVariableCostWindow({ today: '2026-12-23', from: '2026-01-01', to: '2026-12-31' }))
      .toEqual({ from: '2026-01-01', to: '2026-12-23', days: 357 })
  })

  it('falls back to the last 90 days for a future or invalid period', () => {
    const lastDays = { from: '2026-09-25', to: '2026-12-23', days: 90 }
    expect(resolveVariableCostWindow({ today: '2026-12-23', from: '2027-02-01', to: '2027-02-28' })).toEqual(lastDays)
    expect(resolveVariableCostWindow({ today: '2026-12-23', from: 'x', to: 'y' })).toEqual(lastDays)
  })
})
