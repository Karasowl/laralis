import { describe, expect, it } from 'vitest'
import type { BreakEvenNumbers } from '@/components/dashboard/panel/break-even'
import { summarizeMonthlyGoal } from '@/components/dashboard/panel/monthly-goal'
import {
  baseScenario, evaluateScenario, isSameScenario, parseScenarioForm, scenarioToForm, withoutZeroCents,
} from './scenario'

// $40,000 of fixed costs with 20% of variable cost: the break-even point is $50,000
const data = {
  fixedCostsCents: 4_000_000,
  variableCostPercentage: 20,
  safetyMarginPercentage: 0,
  workDays: 20,
  workedDays: 10,
  remainingWorkDays: 10,
} as BreakEvenNumbers
const INCOME = 3_000_000

describe('evaluateScenario', () => {
  it('measures against the costs while the clinic has no goal', () => {
    const result = evaluateScenario(data, INCOME, baseScenario(data, null))
    expect(result).toMatchObject({
      breakEvenRevenueCents: 5_000_000,
      monthlyTargetCents: 5_000_000,
      dailyTargetCents: 250_000,
      safetyMarginCents: 0,
      revenueGapCents: 2_000_000,
      breakEvenGapCents: 2_000_000,
      daysToTarget: 7,
      targetSource: 'breakEven',
    })
  })

  it('only asks for something extra when the person tries it', () => {
    const extra = { ...baseScenario(data, null), safetyMarginPercentage: 20 }
    expect(evaluateScenario(data, INCOME, extra)).toMatchObject({
      monthlyTargetCents: 6_000_000,
      safetyMarginCents: 1_000_000,
      targetSource: 'margin',
    })
  })

  it('tells the costs of the month from the goal', () => {
    const goal = baseScenario(data, 9_000_000)
    expect(evaluateScenario(data, INCOME, goal)).toMatchObject({ breakEvenGapCents: 2_000_000, revenueGapCents: 6_000_000 })
    expect(evaluateScenario(data, 5_500_000, goal)).toMatchObject({ breakEvenGapCents: 0, revenueGapCents: 3_500_000 })
  })

  it('uses the goal that the clinic saved', () => {
    const result = evaluateScenario(data, INCOME, baseScenario(data, 9_000_000))
    expect(result).toMatchObject({ monthlyTargetCents: 9_000_000, targetSource: 'goal' })
  })

  it('keeps the break-even point when the goal does not cover the costs', () => {
    const result = evaluateScenario(data, INCOME, baseScenario(data, 2_000_000))
    expect(result).toMatchObject({ monthlyTargetCents: 5_000_000, targetSource: 'goalBelowBreakEven' })
  })

  it('has no break-even point when the variable cost takes all the income', () => {
    const result = evaluateScenario(data, INCOME, { ...baseScenario(data, null), variableCostPercentage: 100 })
    expect(result.status).toBe('unreachable')
  })

  it('does not celebrate a goal that does not exist', () => {
    const empty = { ...data, fixedCostsCents: 0 }
    expect(evaluateScenario(empty, 0, baseScenario(empty, null)).status).toBe('noCosts')
  })

  it('follows the goal of a clinic that has not typed its costs', () => {
    const empty = { ...data, fixedCostsCents: 0 }
    expect(evaluateScenario(empty, INCOME, baseScenario(empty, 6_000_000))).toMatchObject({
      status: 'pending',
      progressPercentage: 50,
    })
  })

  it('has no pace to project while nothing was collected', () => {
    const result = evaluateScenario(data, 0, baseScenario(data, null))
    expect(result).toMatchObject({ status: 'pending', daysToTarget: null, dailyNeededCents: 500_000 })
  })

  it('gives the same days as the panel for the same month', () => {
    // $75,000 are missing after $25,000 in 9 days: 27 days, although 75000 / (25000 / 9) goes a hair over
    const goal = { fixedCostsCents: 0, breakEvenCents: 0, suggestedTargetCents: 0, workDays: 26, remainingWorkDays: 17 }
    const month = { ...data, ...goal, workedDays: 9 }
    expect(evaluateScenario(month, 2_500_000, baseScenario(month, 10_000_000)).daysToTarget).toBe(27)
    expect(summarizeMonthlyGoal({
      ...goal,
      manualGoalCents: 10_000_000,
      currentRevenueCents: 2_500_000,
      workedDays: 9,
      totalWorkDays: 26,
    }).daysAtCurrentPace).toBe(27)
  })

  it('counts the days left with the simulated ones', () => {
    const base = baseScenario(data, null)
    expect(evaluateScenario(data, INCOME, base)).toMatchObject({ daysToTarget: 7, remainingWorkingDays: 10 })
    // Half of a month of 5 days went by, three of them at $10,000 a day
    expect(evaluateScenario(data, INCOME, { ...base, workDays: 5 })).toMatchObject({
      daysToTarget: 2,
      remainingWorkingDays: 2,
    })
  })

  it('does not give back the days before the clinic opened', () => {
    // Opened on the 17th with 26 days a month: 3 went by and 9 are left
    const opened = { ...data, workDays: 26, workedDays: 3, remainingWorkDays: 9 }
    const simulated = { ...baseScenario(opened, null), workDays: 13 }
    expect(evaluateScenario(opened, INCOME, simulated)).toMatchObject({ daysToTarget: 2, remainingWorkingDays: 4 })
  })

  it('says when the goal is reached', () => {
    expect(evaluateScenario(data, 18_000_000, baseScenario(data, null))).toMatchObject({
      status: 'reached',
      revenueGapCents: 0,
      progressPercentage: 360,
    })
  })
})

describe('parseScenarioForm', () => {
  const base = baseScenario(data, null)
  const form = scenarioToForm(base)

  it('goes back and forth without changing the values', () => {
    const withGoal = baseScenario(data, 1_234_550)
    const parsed = parseScenarioForm(scenarioToForm(withGoal), withGoal)
    expect(parsed.invalid).toEqual([])
    expect(isSameScenario(parsed.scenario!, withGoal)).toBe(true)
  })

  it('does not move the variable cost when only the days change', () => {
    const exact = { ...base, variableCostPercentage: 4.3543 }
    const parsed = parseScenarioForm({ ...scenarioToForm(exact), workDays: '12' }, exact)
    expect(parsed.scenario).toEqual({ ...exact, workDays: 12 })
  })

  it('does not take an empty field as a zero', () => {
    const parsed = parseScenarioForm({ ...form, variableCostPercentage: '', workDays: ' ' }, base)
    expect(parsed.scenario).toBeUndefined()
    expect(parsed.invalid).toEqual(['workDays', 'variableCostPercentage'])
  })

  it('rejects values out of range', () => {
    expect(parseScenarioForm({ ...form, workDays: '32' }, base).invalid).toEqual(['workDays'])
    expect(parseScenarioForm({ ...form, workDays: '10.5' }, base).invalid).toEqual(['workDays'])
    expect(parseScenarioForm({ ...form, variableCostPercentage: '101' }, base).invalid).toEqual(['variableCostPercentage'])
    expect(parseScenarioForm({ ...form, safetyMarginPercentage: '-1' }, base).invalid).toEqual(['safetyMarginPercentage'])
    expect(parseScenarioForm({ ...form, manualMonthlyTarget: '-5' }, base).invalid).toEqual(['manualMonthlyTarget'])
  })

  it('takes an empty goal as no goal and keeps the cents exact', () => {
    expect(parseScenarioForm({ ...form, manualMonthlyTarget: '' }, base).scenario?.manualTargetCents).toBe(0)
    expect(parseScenarioForm({ ...form, manualMonthlyTarget: '1999.99' }, base).scenario?.manualTargetCents).toBe(199_999)
  })
})

describe('withoutZeroCents', () => {
  it('drops the cents that say nothing, in every way of writing money', () => {
    expect(['$100.00', '$65.00', '$4.40', '$1,000.00', 'S/ 100.00', '100,00 €', '$0.00'].map(withoutZeroCents))
      .toEqual(['$100', '$65', '$4.40', '$1,000', 'S/ 100', '100 €', '$0'])
  })
})
