import { describe, expect, it } from 'vitest'
import { EquilibriumCalculator } from './equilibrium'

describe('break-even point', () => {
  it('matches the reference spreadsheet', () => {
    // Punto Equilibrio: 18,545.33 of fixed costs, 35% of materials, 28,531.28
    const result = EquilibriumCalculator.calculate(1854533, 35, 20, 20)

    expect(result.contributionMargin).toBe(65)
    expect(result.breakEvenRevenueCents).toBe(2853128)
    expect(result.monthlyTargetCents).toBe(3423754)
    expect(result.safetyMarginCents).toBe(570626)
    expect(result.dailyTargetCents).toBe(171188)
  })

  it('needs exactly the fixed costs when there are no materials', () => {
    expect(EquilibriumCalculator.calculate(5000000, 0, 20, 0)).toMatchObject({
      breakEvenRevenueCents: 5000000,
      monthlyTargetCents: 5000000,
    })
  })

  it('adds nothing to the break-even point when nobody asked for it', () => {
    expect(EquilibriumCalculator.calculate(6500000, 35, 20)).toMatchObject({ monthlyTargetCents: 10000000, safetyMarginCents: 0 })
  })

  it('keeps a manual goal, but never below the break-even point', () => {
    expect(EquilibriumCalculator.calculate(6500000, 35, 20, 20, 20000000).monthlyTargetCents).toBe(20000000)
    expect(EquilibriumCalculator.calculate(6500000, 35, 20, 20, 100).monthlyTargetCents).toBe(10000000)
  })

  it('puts the goal out of reach when the materials cost as much as the price', () => {
    const result = EquilibriumCalculator.calculate(5000000, 100, 20, 20)

    // Zero would say that the goal is already reached
    expect(result).toMatchObject({ contributionMargin: 0, breakEvenRevenueCents: 500000000 })
    for (const value of Object.values(result)) expect(Number.isFinite(value)).toBe(true)
    expect(EquilibriumCalculator.calculateProgress(8000000, result.monthlyTargetCents, result.dailyTargetCents, 10))
      .toMatchObject({ daysToBreakEven: 740 })
  })

  it('has nothing to cover without fixed costs', () => {
    expect(EquilibriumCalculator.calculate(0, 100, 20)).toMatchObject({ breakEvenRevenueCents: 0, monthlyTargetCents: 0 })
  })
})

describe('progress to the goal', () => {
  it('uses the pace of the days already worked', () => {
    // 40,000 in 8 days is 5,000 a day. 60,000 are missing.
    expect(EquilibriumCalculator.calculateProgress(4000000, 10000000, 500000, 8)).toEqual({
      revenueGapCents: 6000000,
      daysToBreakEven: 12,
      progressPercentage: 40,
    })
  })

  it('shows how far the income went over the goal', () => {
    expect(EquilibriumCalculator.calculateProgress(15000000, 10000000, 500000, 20)).toEqual({
      revenueGapCents: 0,
      daysToBreakEven: 0,
      progressPercentage: 150,
    })
  })

  it('counts the days at the daily goal when there is no income yet', () => {
    expect(EquilibriumCalculator.calculateProgress(0, 10000000, 500000, 3).daysToBreakEven).toBe(20)
    expect(EquilibriumCalculator.calculateProgress(0, 0, 0, 0)).toEqual({
      revenueGapCents: 0,
      daysToBreakEven: 0,
      progressPercentage: 0,
    })
  })

  it('does not add a day because of the rounding of the daily goal', () => {
    // 27,692.30 in 18 days are 1,538.4611 a day, which is stored as 1,538.46
    const { monthlyTargetCents, dailyTargetCents } = EquilibriumCalculator.calculate(1500000, 35, 18, 20)
    expect([monthlyTargetCents, dailyTargetCents]).toEqual([2769230, 153846])
    expect(EquilibriumCalculator.calculateProgress(0, monthlyTargetCents, dailyTargetCents, 5).daysToBreakEven).toBe(18)
    // 1,000 in 11 days and 1,000 more to go
    expect(EquilibriumCalculator.calculateProgress(100000, 200000, 0, 11).daysToBreakEven).toBe(11)
    // One day and a bit are two days
    expect(EquilibriumCalculator.calculateProgress(100000, 211000, 0, 1).daysToBreakEven).toBe(2)
  })
})
