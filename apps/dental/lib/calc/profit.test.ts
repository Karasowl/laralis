import { describe, expect, it } from 'vitest'
import { bridgeToRealProfit, calculateProfit, estimateCompleteProfitCents } from './profit'

const may = {
  revenueCents: 7775000,
  billedRevenueCents: 7900000,
  variableCostsCents: 344000,
  expensesCents: 1090000,
  missingOutsideCents: 0,
  configuredFixedCents: 4680000,
  depreciationCents: 200000,
}

describe('profit of a period', () => {
  it('subtracts the registered expenses from the collected income', () => {
    expect(calculateProfit(may)).toMatchObject({ real_profit_cents: 6685000, real_margin_pct: 86 })
  })

  it('subtracts the lab and the specialists that nobody wrote down as if they were', () => {
    expect(calculateProfit({ ...may, expensesCents: 1000000, missingOutsideCents: 90000 })).toEqual(calculateProfit(may))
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

it('estimates the profit with the open appointments and the work that somebody else did in them', () => {
  expect(estimateCompleteProfitCents(2_000_000, { collectedCents: 400_000, outsideCents: 250_000 })).toBe(2_150_000)
})

describe('the way from the profit of the treatments to the real one', () => {
  const adds = (bridge: ReturnType<typeof bridgeToRealProfit>) =>
    bridge.treatments_profit_cents + bridge.unregistered_cents
    - bridge.receivable_cents - bridge.unrecorded_payment_cents

  it('explains a bigger real profit with the costs that are not in the expenses', () => {
    const bridge = bridgeToRealProfit({
      treatmentsProfitCents: 900_000, billedCents: 3_000_000, collectedCents: 3_000_000, owedCents: 0, spentCents: 1_000_000,
    })
    expect(bridge).toMatchObject({ calculated_costs_cents: 2_100_000, unregistered_cents: 1_100_000, real_profit_cents: 2_000_000 })
    expect(adds(bridge)).toBe(bridge.real_profit_cents)
  })

  it('explains a smaller one with the other expenses and what is still to be collected', () => {
    const bridge = bridgeToRealProfit({
      treatmentsProfitCents: 1_500_000, billedCents: 3_000_000, collectedCents: 2_600_000, owedCents: 150_000, spentCents: 2_000_000,
    })
    // $1,500 are owed. The other $2,500 say that they were paid and have less money written down
    expect(bridge).toMatchObject({
      unregistered_cents: -500_000, receivable_cents: 150_000, unrecorded_payment_cents: 250_000, real_profit_cents: 600_000,
    })
    expect(adds(bridge)).toBe(bridge.real_profit_cents)
  })
})
