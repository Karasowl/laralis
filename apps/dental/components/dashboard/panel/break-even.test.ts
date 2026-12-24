import { describe, expect, it } from 'vitest'
import { buildBreakEven, type BreakEvenAnswers } from './break-even'

const MAY = { from: '2026-05-01', to: '2026-05-31' }
const MAY_20 = new Date(2026, 4, 20, 12)

const answers = (changes: Partial<BreakEvenAnswers> = {}): BreakEvenAnswers => ({
  fixedCosts: { data: [{ amount_cents: 3_000_000 }, { amount_cents: 1_680_000 }] },
  assets: { data: { monthly_depreciation_cents: 200_000 } },
  time: { data: { work_days: 26 } },
  variableCost: { data: { variableCostPercentage: 0, sampleSize: 0, period: { days: 90 } } },
  ...changes,
})

describe('buildBreakEven', () => {
  it('covers the fixed costs and the depreciation of a whole month', () => {
    expect(buildBreakEven(answers(), MAY, MAY_20)).toMatchObject({
      status: 'ready',
      fixedCostsCents: 4_880_000,
      variableCostPercentage: 35,
      variableCostSource: 'fallback',
      contributionMargin: 65,
      breakEvenCents: 7_507_692,
      suggestedTargetCents: 9_009_230,
      workDays: 26,
      workedDays: 17,
      remainingWorkDays: 9,
    })
  })

  it('uses the real cost of the treatments when there are some', () => {
    const variableCost = { data: { variableCostPercentage: 4.4, sampleSize: 30, period: { days: 90 } } }
    expect(buildBreakEven(answers({ variableCost }), MAY, MAY_20)).toMatchObject({
      variableCostPercentage: 4.4,
      variableCostSource: 'calculated',
      variableCostSampleSize: 30,
      breakEvenCents: Math.round(4_880_000 / 0.956),
    })
  })

  it('only counts the part of the month that was chosen', () => {
    const result = buildBreakEven(answers(), { from: '2026-05-01', to: '2026-05-10' }, MAY_20)
    expect(result.fixedCostsCents).toBe(Math.round((4_880_000 * 10) / 31))
    expect(result.remainingWorkDays).toBe(0)
  })

  it('follows the week days that the clinic works', () => {
    const weekdays = {
      monday: true, tuesday: true, wednesday: true, thursday: true, friday: true, saturday: false, sunday: false,
    }
    const time = { data: { work_days: 26, working_days_config: { useHistorical: false, manual: weekdays } } }
    // Monday to Friday in May 2026
    expect(buildBreakEven(answers({ time: time as BreakEvenAnswers['time'] }), MAY, MAY_20).workDays).toBe(21)
  })

  it('has nothing to cover in a clinic that has not set anything', () => {
    const empty = answers({
      fixedCosts: { data: [] },
      assets: { data: { monthly_depreciation_cents: 0 } },
      time: { data: null },
    })
    expect(buildBreakEven(empty, MAY, MAY_20)).toMatchObject({
      status: 'noCosts',
      fixedCostsCents: 0,
      breakEvenCents: 0,
      suggestedTargetCents: 0,
      workDays: 20,
    })
  })

  it('has no break-even point when the variable cost takes all the income', () => {
    const variableCost = { data: { variableCostPercentage: 100, sampleSize: 4 } }
    expect(buildBreakEven(answers({ variableCost }), MAY, MAY_20)).toMatchObject({
      status: 'unreachable',
      contributionMargin: 0,
      breakEvenCents: 0,
      suggestedTargetCents: 0,
      fixedCostsCents: 4_880_000,
    })
  })
})
