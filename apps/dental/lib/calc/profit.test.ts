import { describe, expect, it } from 'vitest'
import { calculateProfit } from './profit'

const may = {
  revenueCents: 7775000,
  billedRevenueCents: 7900000,
  variableCostsCents: 344000,
  expensesCents: 1090000,
  configuredFixedCents: 4680000,
  depreciationCents: 200000,
}

describe('profit of a period', () => {
  it('subtracts the registered expenses from the collected income', () => {
    expect(calculateProfit(may)).toMatchObject({ real_profit_cents: 6685000, real_margin_pct: 86 })
  })

  it('subtracts the materials from the billed income', () => {
    expect(calculateProfit(may)).toMatchObject({ gross_profit_cents: 7556000, gross_margin_pct: 95.6 })
  })

  it('subtracts materials, fixed costs and depreciation for the theoretical profit', () => {
    expect(calculateProfit(may)).toMatchObject({ theoretical_profit_cents: 2676000, theoretical_margin_pct: 33.9 })
  })

  it('says how much less was spent than planned, without mixing pending payments', () => {
    // Planned: 344,000 + 4,680,000. Registered: 1,090,000.
    expect(calculateProfit(may).difference_cents).toBe(3934000)
    // The same expenses with everything still to be collected
    expect(calculateProfit({ ...may, revenueCents: 0 }).difference_cents).toBe(3934000)
    expect(calculateProfit({ ...may, expensesCents: 6000000 }).difference_cents).toBe(-976000)
  })

  it('sees no difference when exactly the plan was spent, because nobody registers depreciation', () => {
    expect(calculateProfit({ ...may, expensesCents: 344000 + 4680000 }).difference_cents).toBe(0)
  })

  it('has no margin without income', () => {
    expect(calculateProfit({ ...may, revenueCents: 0, billedRevenueCents: 0 })).toMatchObject({
      real_profit_cents: -1090000,
      real_margin_pct: 0,
      gross_margin_pct: 0,
      theoretical_margin_pct: 0,
    })
  })
})
