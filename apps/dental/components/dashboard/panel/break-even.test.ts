import { describe, expect, it } from 'vitest'
import { buildBreakEven, type BreakEvenAnswers, type PeriodActivity } from './break-even'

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
      // Nobody asked for more, so the app does not add anything on top
      suggestedTargetCents: 7_507_692,
      safetyMarginPercentage: 0,
      workDays: 26,
      workDaysSource: 'monthly',
      workedDays: 17,
      remainingWorkDays: 9,
    })
  })

  it('covers the rent that the month had, not the one of today', () => {
    const rent = {
      amount_cents: 1_200_000, effective_from: '2026-06', previous_amounts: [{ from: null, amount_cents: 1_000_000 }],
    }
    const fixedCosts = { data: [rent] }
    const june = { from: '2026-06-01', to: '2026-06-30' }
    expect(buildBreakEven(answers({ fixedCosts }), MAY, MAY_20).fixedCostsCents).toBe(1_200_000)
    expect(buildBreakEven(answers({ fixedCosts }), june, MAY_20).fixedCostsCents).toBe(1_400_000)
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
    expect(buildBreakEven(answers({ time: time as BreakEvenAnswers['time'] }), MAY, MAY_20)).toMatchObject({
      workDays: 21,
      workDaysSource: 'weekdays',
    })
  })

  it('says when the days are the ones that the clinic usually opens, not the ones it marked', () => {
    const manual = {
      monday: true, tuesday: true, wednesday: true, thursday: true, friday: true, saturday: false, sunday: false,
    }
    const pattern = { monday: 1, tuesday: 1, wednesday: 1, thursday: 1, friday: 1, saturday: 1, sunday: 0 }
    const week = (confidence: number) => answers({
      time: {
        data: { working_days_config: { useHistorical: true, manual, detected: { pattern, confidence } } },
      } as unknown as BreakEvenAnswers['time'],
    })
    expect(buildBreakEven(week(90), MAY, MAY_20)).toMatchObject({ workDays: 26, workDaysSource: 'detected' })
    expect(buildBreakEven(week(20), MAY, MAY_20)).toMatchObject({ workDays: 21, workDaysSource: 'weekdays' })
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
      workDaysSource: 'assumed',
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

describe('buildBreakEven with what the clinic did', () => {
  const may = (activity: PeriodActivity) => buildBreakEven(answers(), MAY, MAY_20, activity)

  it('does not count as worked the days before the clinic opened', () => {
    // Opened on the 17th: 4 days of 31 went by, 3 of its 26 working days
    const opened = { active_from: '2026-05-01', elapsed_from: '2026-05-17', elapsed_to: '2026-05-20', worked_days: 3 }
    expect(may(opened)).toMatchObject({
      fixedCostsCents: 4_880_000, workDays: 26, workedDays: 3, remainingWorkDays: 9,
    })
  })

  it('leaves today ahead until the first patient is seen', () => {
    const morning = { elapsed_from: '2026-05-01', elapsed_to: '2026-05-19', worked_days: 15 }
    expect(may(morning)).toMatchObject({ workedDays: 16, remainingWorkDays: 10 })
  })

  it('counts the days that the clinic opened over the ones of its settings', () => {
    const busy = { elapsed_from: '2026-05-01', elapsed_to: '2026-05-20', worked_days: 20 }
    expect(may(busy)).toMatchObject({ workDays: 26, workedDays: 20, remainingWorkDays: 9 })
  })

  it('has the whole period ahead while none of its days went by', () => {
    const first = { elapsed_from: '2026-05-01', elapsed_to: '2026-04-30', worked_days: 0 }
    expect(may(first)).toMatchObject({ workedDays: 0, remainingWorkDays: 26 })
  })

  it('does not charge all time with the costs of the years before the first record', () => {
    const allTime = { from: '2000-01-01', to: '2026-05-20' }
    const activity = {
      active_from: '2026-04-01', elapsed_from: '2026-04-10', elapsed_to: '2026-05-20', worked_days: 30,
    }
    expect(buildBreakEven(answers(), allTime, MAY_20, activity)).toMatchObject({
      fixedCostsCents: Math.round(4_880_000 + (4_880_000 * 20) / 31),
      // 26 of April and 17 of May
      workDays: 43,
      // From the 10th of April on, 18 and 17
      workedDays: 35,
      remainingWorkDays: 0,
    })
  })

  it('has nothing to pay in a month before the clinic opened', () => {
    const april = { from: '2026-04-01', to: '2026-04-30' }
    const activity = { active_from: '2026-05-01', elapsed_from: '2026-04-01', elapsed_to: '2026-04-30', worked_days: 0 }
    expect(buildBreakEven(answers(), april, MAY_20, activity)).toMatchObject({
      status: 'ready', fixedCostsCents: 0, breakEvenCents: 0, remainingWorkDays: 0,
    })
  })
})
