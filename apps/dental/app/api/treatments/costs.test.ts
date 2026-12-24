import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/convex/server', () => ({
  listConvexDocumentsByClinic: vi.fn(),
  listConvexTable: vi.fn(),
}))

import { calculateFixedCostPerMinute, calculateRecipeCostCents } from './costs'

describe('calculateRecipeCostCents', () => {
  const supplies = [
    { id: 'gauze', name: 'Gauze', price_cents: 10000, portions: 100 },
    { id: 'resin', name: 'Resin', price_cents: 100000, portions: 3 },
    { id: 'empty', name: 'No portions', price_cents: 5000, portions: 0 },
  ]

  it('adds what each portion costs times the amount used', () => {
    // 5 x $1.00 + 2 x $333.33
    expect(
      calculateRecipeCostCents(
        [
          { supply_id: 'gauze', qty: 5 },
          { supply_id: 'resin', qty: 2 },
        ],
        supplies
      )
    ).toBe(500 + 66667)
  })

  it('leaves out supplies that were deleted or can not be divided', () => {
    expect(
      calculateRecipeCostCents(
        [
          { supply_id: 'gone', qty: 1 },
          { supply_id: 'empty', qty: 1 },
          { supply_id: 'gauze', qty: 0 },
        ],
        supplies
      )
    ).toBe(0)
  })
})

describe('calculateFixedCostPerMinute', () => {
  const time = { work_days: 20, hours_per_day: 7, real_pct: 75 }

  it('spreads fixed costs and depreciation over the minutes really worked', () => {
    // ($18,000 + $36,000 / 36 months) / (20 x 7 x 60 x 75%)
    expect(
      calculateFixedCostPerMinute(
        time,
        [{ amount_cents: 1800000 }],
        [{ purchase_price_cents: 3600000, depreciation_months: 36 }]
      )
    ).toBe(Math.round(1900000 / 6300))
  })

  it('charges nothing for equipment without a useful life, as the time screen does', () => {
    expect(
      calculateFixedCostPerMinute(
        time,
        [{ amount_cents: 1800000 }],
        [{ purchase_price_cents: 3600000, depreciation_months: null }, { purchase_price_cents: 3600000, depreciation_months: 0 }]
      )
    ).toBe(Math.round(1800000 / 6300))
  })

  it('reads the hours the way the time screen saves them', () => {
    const fromTheScreen = { working_days_per_month: 20, hours_per_day: 7, real_hours_percentage: 0.75 }

    expect(calculateFixedCostPerMinute(fromTheScreen, [{ amount_cents: 1800000 }], [])).toBe(Math.round(1800000 / 6300))
  })

  it('is zero while the clinic has not set its hours', () => {
    expect(calculateFixedCostPerMinute(null, [{ amount_cents: 1800000 }], [])).toBe(0)
  })
})
