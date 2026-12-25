import { describe, expect, it } from 'vitest'
import {
  comparePatientPace,
  goalPercentText,
  perDayText,
  planPatients,
  resolveMonthlyTarget,
  summarizeMonthlyGoal,
} from './monthly-goal'

const base = {
  breakEvenCents: 7_507_692,
  suggestedTargetCents: 9_009_230,
  manualGoalCents: null,
  currentRevenueCents: 7_775_000,
  workedDays: 17,
  totalWorkDays: 26,
  remainingWorkDays: 9,
}

describe('resolveMonthlyTarget', () => {
  it('measures against the break-even point while the clinic has no goal', () => {
    expect(resolveMonthlyTarget(100_00, 100_00, null)).toEqual({ targetCents: 100_00, isManual: false })
    expect(resolveMonthlyTarget(100_00, 100_00, 0)).toEqual({ targetCents: 100_00, isManual: false })
  })

  it('respects a goal over the break-even point', () => {
    expect(resolveMonthlyTarget(100_00, 100_00, 110_00)).toEqual({ targetCents: 110_00, isManual: true })
  })

  it('never aims below the break-even point', () => {
    expect(resolveMonthlyTarget(100_00, 100_00, 60_00)).toEqual({ targetCents: 100_00, isManual: false })
  })
})

describe('summarizeMonthlyGoal', () => {
  it('keeps the break-even point and the target as two different numbers', () => {
    const goal = summarizeMonthlyGoal(base)
    expect(goal.targetCents).toBe(9_009_230)
    expect(goal.breakEvenGapCents).toBe(0)
    expect(goal.goalGapCents).toBe(1_234_230)
    expect(goal.breakEvenMarkPercent).toBeCloseTo(83.33, 1)
    expect(goalPercentText(goal.percent)).toBe('86')
  })

  it('projects the days left with the goal that is on screen', () => {
    const goal = summarizeMonthlyGoal({ ...base, manualGoalCents: 20_000_000 })
    // 77,750 in 17 days is 4,573.53 a day, and 122,250 are missing
    expect(goal.daysAtCurrentPace).toBe(27)
    expect(goal.dailyNeededCents).toBe(1_358_334)
  })

  it('does not say 100% before the goal is met', () => {
    const goal = summarizeMonthlyGoal({ ...base, currentRevenueCents: 9_000_000 })
    expect(goalPercentText(goal.percent)).toBe('99')
    expect(goalPercentText(99.98, 1)).toBe('99.9')
    expect(goal.status).not.toBe('success')
    expect(goalPercentText(summarizeMonthlyGoal({ ...base, currentRevenueCents: 9_009_230 }).percent)).toBe('100')
  })

  it('says how far over the goal the month is', () => {
    const goal = summarizeMonthlyGoal({ ...base, currentRevenueCents: 30_000_000 })
    expect(goalPercentText(goal.percent, 1)).toBe('333.0')
    expect(goal.status).toBe('success')
  })

  it('is on track when the income is ahead of the calendar', () => {
    const goal = summarizeMonthlyGoal({ ...base, currentRevenueCents: 2_250_000, workedDays: 5, remainingWorkDays: 21 })
    expect(goal.status).toBe('ontrack')
  })

  it('is on track from the first day, whatever part of the goal that is', () => {
    // $90,092.30 in 26 days are $3,465.09 a day
    const firstDay = { ...base, workedDays: 1, remainingWorkDays: 25 }
    const secondDay = { ...base, workedDays: 2, remainingWorkDays: 24 }

    expect(summarizeMonthlyGoal({ ...firstDay, currentRevenueCents: 400_000 })).toMatchObject({
      status: 'ontrack',
      daysAtCurrentPace: 22,
    })
    expect(summarizeMonthlyGoal({ ...secondDay, currentRevenueCents: 700_000 }).status).toBe('ontrack')
    expect(summarizeMonthlyGoal({ ...secondDay, currentRevenueCents: 600_000 }).status).toBe('warning')
  })

  it('never says on track when the pace does not reach the goal, nor the other way around', () => {
    for (let workedDays = 1; workedDays < 26; workedDays += 1) {
      const remainingWorkDays = 26 - workedDays
      const exact = (9_100_000 / 26) * workedDays
      for (const currentRevenueCents of [exact - 1, exact, exact + 1]) {
        const goal = summarizeMonthlyGoal({
          ...base,
          manualGoalCents: 9_100_000,
          currentRevenueCents,
          workedDays,
          remainingWorkDays,
        })
        expect(goal.status === 'ontrack').toBe(goal.daysAtCurrentPace! <= remainingWorkDays)
      }
    }
  })

  it('has a pace since the first income, even before the calendar counts a working day', () => {
    // A clinic that opens 10 days a month, on the 1st
    const firstDay = { ...base, manualGoalCents: 9_100_000, workedDays: 0, totalWorkDays: 10, remainingWorkDays: 10 }

    expect(summarizeMonthlyGoal({ ...firstDay, currentRevenueCents: 910_000 })).toMatchObject({
      status: 'ontrack',
      daysAtCurrentPace: 9,
    })
    expect(summarizeMonthlyGoal({ ...firstDay, currentRevenueCents: 700_000 })).toMatchObject({
      status: 'warning',
      daysAtCurrentPace: 12,
    })
  })

  it('neither praises nor alarms while the month begins without income', () => {
    const noIncome = { ...base, currentRevenueCents: 0 }

    expect(summarizeMonthlyGoal({ ...noIncome, workedDays: 0, remainingWorkDays: 26 }).status).toBe('empty')
    expect(summarizeMonthlyGoal({ ...noIncome, workedDays: 1, remainingWorkDays: 25 }).status).toBe('empty')
    expect(summarizeMonthlyGoal({ ...noIncome, workedDays: 4, remainingWorkDays: 22 }).status).toBe('danger')
  })

  it('asks for attention a little behind and turns urgent when it is far behind', () => {
    expect(summarizeMonthlyGoal({ ...base, currentRevenueCents: 5_000_000 }).status).toBe('warning')
    expect(summarizeMonthlyGoal({ ...base, currentRevenueCents: 3_000_000 }).status).toBe('danger')
    expect(summarizeMonthlyGoal({ ...base, currentRevenueCents: 0 }).status).toBe('danger')
  })

  it('raises no alarm once the costs are covered, however far the goal is', () => {
    const covered = { ...base, manualGoalCents: 20_000_000 }
    // 39% of the goal with 65% of the month gone
    expect(summarizeMonthlyGoal(covered)).toMatchObject({ status: 'warning', breakEvenGapCents: 0, isManual: true })
    // One cent less and the month still loses money
    expect(summarizeMonthlyGoal({ ...covered, currentRevenueCents: 7_507_691 }).status).toBe('danger')
    // Without costs nobody knows if it loses money or not
    expect(summarizeMonthlyGoal({ ...covered, breakEvenCents: 0, suggestedTargetCents: 0 }).status).toBe('danger')
  })

  it('does not turn good into bad from one day to the next with the same sales', () => {
    const month = Array.from({ length: 26 }, (_, day) => ({ workedDays: day + 1, remainingWorkDays: 25 - day }))
    // Without a goal of the clinic the month is measured against its costs, as buildBreakEven gives them
    const noGoal = { ...base, suggestedTargetCents: base.breakEvenCents }
    const status = (input: Partial<Parameters<typeof summarizeMonthlyGoal>[0]>) =>
      month.map((day) => summarizeMonthlyGoal({ ...noGoal, ...input, ...day }).status)

    expect(new Set(status({}))).toEqual(new Set(['success']))
    expect(status({ manualGoalCents: 20_000_000 })).not.toContain('danger')

    // The materials are measured in the last 90 days, so the costs of the month move a little every day.
    // A month that was enough yesterday and is $750 short today is still not an alarm.
    const dearer = { breakEvenCents: 7_850_000, suggestedTargetCents: 7_850_000 }
    expect(status(dearer)).not.toContain('danger')
    expect(new Set(status(dearer).slice(0, 25))).toEqual(new Set(['ontrack']))
  })

  it('has no projection without income nor plan without days left', () => {
    const goal = summarizeMonthlyGoal({ ...base, currentRevenueCents: 0, remainingWorkDays: 0 })
    expect(goal.daysAtCurrentPace).toBeNull()
    expect(goal.dailyNeededCents).toBe(0)
  })
})

describe('planPatients', () => {
  const input = {
    breakEvenCents: 6_000_000,
    currentRevenueCents: 2_000_000,
    averageTicketCents: 100_000,
    completedTreatments: 10,
    servicePricesCents: [],
    workDays: 20,
    remainingWorkDays: 10,
    finished: false,
  }

  it('spreads what is missing over the days left of an open period', () => {
    expect(planPatients(input)).toMatchObject({ perDay: 4, pendingCents: 4_000_000, days: 10 })
  })

  it('needs nobody else once the costs are covered', () => {
    expect(planPatients({ ...input, currentRevenueCents: 7_000_000 })).toMatchObject({ perDay: 0, isCovered: true })
    expect(planPatients({ ...input, breakEvenCents: 0, currentRevenueCents: 0 })).toMatchObject({ perDay: 0, isCovered: true })
  })

  it('spreads the whole break-even point over the days of a finished period', () => {
    expect(planPatients({ ...input, finished: true, remainingWorkDays: 0 })).toMatchObject({ perDay: 3, days: 20, isCovered: false })
  })

  it('does not ask for a second patient a day when one and a bit are enough', () => {
    // May: 30 patients in 26 days left $77,750 and the break-even point was $75,076.92
    const may = planPatients({
      ...input,
      breakEvenCents: 7_507_692,
      currentRevenueCents: 7_775_000,
      averageTicketCents: 263_333,
      completedTreatments: 30,
      workDays: 26,
      remainingWorkDays: 0,
      finished: true,
    })
    expect(may.perDay).toBeCloseTo(1.097, 3)
    expect(may.isCovered).toBe(true)
    expect(comparePatientPace({ visits: 30, workedDays: 26, neededPerDay: may.perDay })).toMatchObject({
      status: 'ontrack',
      differencePercent: 5,
    })
  })

  it('takes the price of the catalog until there are ten treatments', () => {
    const early = { ...input, servicePricesCents: [60_000, 120_000, 420_000] }

    expect(planPatients({ ...early, completedTreatments: 9 })).toMatchObject({
      perDay: 2,
      ticketCents: 200_000,
      ticketSource: 'services',
    })
    expect(planPatients(early)).toMatchObject({ perDay: 4, ticketCents: 100_000, ticketSource: 'treatments' })
  })

  it('uses the few treatments when no service has a price', () => {
    // $18,461.54 minus $800 in 14 days, with the $800 of the only treatment
    expect(planPatients({
      ...input,
      breakEvenCents: 1_846_154,
      currentRevenueCents: 80_000,
      averageTicketCents: 80_000,
      completedTreatments: 1,
      servicePricesCents: [0],
      remainingWorkDays: 14,
    })).toMatchObject({ perDay: 1_766_154 / 14 / 80_000, ticketCents: 80_000, ticketSource: 'treatments' })
  })

  it('says when it assumes a 500 pesos ticket because there is no price at all', () => {
    expect(planPatients({
      ...input,
      averageTicketCents: 0,
      completedTreatments: 0,
      currentRevenueCents: 0,
    })).toMatchObject({ perDay: 12, ticketCents: 50_000, ticketSource: 'assumed' })
  })
})

describe('comparePatientPace', () => {
  it('compares patients per worked day with patients per working day', () => {
    // 60 patients in 17 worked days are 3.5 a day, more than the 3 needed
    expect(comparePatientPace({ visits: 60, workedDays: 17, neededPerDay: 3 }).status).toBe('ontrack')
    const behind = comparePatientPace({ visits: 20, workedDays: 10, neededPerDay: 4 })
    expect(behind).toMatchObject({ status: 'behind', perWorkedDay: 2, difference: -2, differencePercent: -50 })
  })

  it('takes a difference that rounds to 0% as an equal pace', () => {
    expect(comparePatientPace({ visits: 299, workedDays: 100, neededPerDay: 3 })).toMatchObject({
      status: 'ontrack',
      differencePercent: 0,
    })
  })

  it('measures what is missing with the numbers on the two cards', () => {
    // 1.1765 against 1.5275: the cards say 1.2 and 1.5, and the exact difference would read 0.4
    const behind = comparePatientPace({ visits: 20, workedDays: 17, neededPerDay: 3_620_192 / 9 / 263_333 })
    expect(behind).toMatchObject({ status: 'behind', differencePercent: -23 })
    expect(perDayText(-behind.difference)).toBe('0.3')
  })

  it('does not miss patients when both cards show the same number', () => {
    // 1.1765 against 1.24, both 1.2
    expect(comparePatientPace({ visits: 20, workedDays: 17, neededPerDay: 1.24 })).toMatchObject({
      status: 'ontrack',
      differencePercent: 0,
    })
  })

  it('still sees a slow pace in numbers so small that one decimal hides it', () => {
    // 0.11 against 0.14, both 0.1
    const slow = comparePatientPace({ visits: 11, workedDays: 100, neededPerDay: 0.14 })
    expect(slow).toMatchObject({ status: 'behind', differencePercent: -21 })
    expect(perDayText(-slow.difference)).toBe('0.03')
  })

  it('does not miss patients in a period whose income already paid its costs', () => {
    // Several treatments for each patient cover the costs with fewer people
    const pace = { visits: 20, workedDays: 20, neededPerDay: 3 }
    expect(comparePatientPace(pace)).toMatchObject({ status: 'behind', differencePercent: -67 })
    expect(comparePatientPace({ ...pace, isCovered: true })).toMatchObject({ status: 'ontrack', differencePercent: 0 })
  })

  it('counts a day that the schedule does not work when somebody came', () => {
    expect(comparePatientPace({ visits: 1, workedDays: 0, neededPerDay: 1 })).toMatchObject({
      perWorkedDay: 1,
      workedDays: 1,
      status: 'ontrack',
    })
  })

  it('does not divide by zero nor judge without a target', () => {
    expect(comparePatientPace({ visits: 0, workedDays: 0, neededPerDay: 3 }).perWorkedDay).toBe(0)
    expect(comparePatientPace({ visits: 5, workedDays: 2 }).status).toBe('unknown')
    expect(comparePatientPace({ workedDays: 2, neededPerDay: 3 })).toMatchObject({ status: 'unknown', perWorkedDay: null })
    expect(comparePatientPace({ visits: 5, workedDays: 2, neededPerDay: 0 })).toMatchObject({
      status: 'ontrack',
      differencePercent: 0,
    })
  })
})

describe('perDayText', () => {
  it('writes one decimal, and one more under a tenth', () => {
    expect([0, 1.097, 3, 0.1].map(perDayText)).toEqual(['0.0', '1.1', '3.0', '0.1'])
    expect([0.08, 0.04, 0.0006].map(perDayText)).toEqual(['0.08', '0.04', '0.01'])
  })
})
