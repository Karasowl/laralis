import { describe, expect, it } from 'vitest'
import { getTreatmentProfitCents } from './treatment-profit'

// 30 minutes at $5.00 plus $100.00 of materials: it costs $250.00
const treatment = {
  price_cents: 80_000,
  fixed_per_minute_cents: 500,
  variable_cost_cents: 10_000,
  minutes: 30,
  status: 'completed',
  is_refunded: false,
}

describe('getTreatmentProfitCents', () => {
  it('takes chair time and materials from the price', () => {
    expect(getTreatmentProfitCents(treatment)).toBe(55_000)
  })

  it('counts a refund as the loss of what was already spent, not as a profit', () => {
    expect(getTreatmentProfitCents({ ...treatment, is_refunded: true })).toBe(-25_000)
  })

  it('has nothing to show for a cancelled appointment', () => {
    expect(getTreatmentProfitCents({ ...treatment, status: 'cancelled' })).toBeNull()
  })
})
