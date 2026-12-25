import { describe, expect, it } from 'vitest'
import { getTreatmentProfit } from './treatment-profit'

// 30 minutes at $5.00 plus $100.00 of materials: it costs $250.00
const treatment = {
  price_cents: 80_000,
  fixed_per_minute_cents: 500,
  variable_cost_cents: 10_000,
  minutes: 30,
  status: 'completed',
  is_refunded: false,
}

describe('getTreatmentProfit', () => {
  it('takes chair time and materials from the price', () => {
    expect(getTreatmentProfit(treatment)).toEqual({ profitCents: 55_000, isCostMissing: false })
  })

  it('counts a refund as the loss of what was already spent, not as a profit', () => {
    expect(getTreatmentProfit({ ...treatment, is_refunded: true })).toEqual({ profitCents: -25_000, isCostMissing: false })
  })

  it.each(['pending', 'cancelled', 'no_show'])('has nothing to show for one that is not done: %s', (status) => {
    expect(getTreatmentProfit({ ...treatment, status })).toBeNull()
  })

  it('says that nobody recorded the cost, or the whole price would pass for the profit', () => {
    const free = { ...treatment, fixed_per_minute_cents: 0, variable_cost_cents: null }
    expect(getTreatmentProfit(free)?.isCostMissing).toBe(true)
  })
})
