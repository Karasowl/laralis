import { describe, expect, it } from 'vitest'
import { profitPlan } from './profit-goal'

const costs = { fixedCostsCents: 2_000_000, contributionMargin: 75, workDays: 20 }
describe('monthly profit goal', () => {
  it('covers all fixed costs including salaries and equipment before earning the goal', () => {
    expect(profitPlan(1_000_000, costs)).toEqual({ profitCents: 1_000_000, revenueCents: 4_000_000, dailyCents: 200_000 })
    expect(profitPlan(1_500_000, costs)).toMatchObject({ revenueCents: 4_666_667, dailyCents: 233_334 })
  })

  it('recalculates when costs or the share of each payment change', () => {
    expect(profitPlan(1_000_000, { ...costs, contributionMargin: 60 })?.revenueCents).toBe(5_000_000)
    expect(profitPlan(1_000_000, { ...costs, fixedCostsCents: 2_300_000 })?.revenueCents).toBe(4_400_000)
    expect(profitPlan(1_000_000, { ...costs, workDays: 0 })?.dailyCents).toBeNull()
  })

  it('never promises a result without a margin, or treats an empty goal as a profit goal', () => {
    expect(profitPlan(1_000_000, { ...costs, contributionMargin: 0 })).toBeNull()
    for (const goal of [null, undefined, 0, -1, 0.01, Number.MAX_SAFE_INTEGER]) expect(profitPlan(goal, costs)).toBeNull()
  })
})
