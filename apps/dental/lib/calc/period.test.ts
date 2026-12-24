import { describe, expect, it } from 'vitest'
import {
  firstActivityDate,
  ALL_TIME_START,
  chargedCostsPeriod,
  elapsedDaysPeriod,
  firstRecordDate,
  monthsCoverage,
  plannedCostsPeriod,
  resolveAllTimeStart,
} from './period'

const context = { today: '2026-12-08', firstRecord: '2026-10-15' }

describe('firstRecordDate', () => {
  it('ignores empty dates, mistyped years and appointments that have not come', () => {
    expect(firstRecordDate([null, '', '0026-12-05', '2026-11-02', '2026-10-15T10:00:00Z', '2027-01-01'], '2026-12-08')).toBe('2026-10-15')
    expect(firstRecordDate(['2027-01-01', undefined], '2026-12-08')).toBeNull()
    expect(firstRecordDate(['2026-02-31', '2026-11-02'], '2026-12-08')).toBe('2026-11-02')
  })
})

describe('firstActivityDate', () => {
  it('starts with a treatment that was not cancelled or with an expense', () => {
    const treatments = [
      { treatment_date: '2026-11-28', status: 'cancelled' },
      { treatment_date: '2026-12-01', status: 'completed' },
    ]
    expect(firstActivityDate(treatments, [], '2026-12-08')).toBe('2026-12-01')
    expect(firstActivityDate(treatments, [{ expense_date: '2026-11-30' }], '2026-12-08')).toBe('2026-11-30')
    expect(firstActivityDate([], [], '2026-12-08')).toBeNull()
  })
})

describe('resolveAllTimeStart', () => {
  it('starts "all time" at the first record and respects a chosen period', () => {
    expect(resolveAllTimeStart(ALL_TIME_START, context)).toBe('2026-10-15')
    expect(resolveAllTimeStart(ALL_TIME_START, { ...context, firstRecord: null })).toBe('2026-12-08')
    expect(resolveAllTimeStart('2026-01-01', context)).toBe('2026-01-01')
  })
})

describe('elapsedDaysPeriod', () => {
  it('ends today when the period is still running', () => {
    expect(elapsedDaysPeriod({ from: '2026-12-01', to: '2026-12-31' }, context)).toEqual({ from: '2026-12-01', to: '2026-12-08' })
  })

  it('does not count today until something is done, or every morning the average falls', () => {
    const morning = { ...context, workedToday: false }
    expect(elapsedDaysPeriod({ from: '2026-12-01', to: '2026-12-31' }, morning)).toEqual({ from: '2026-12-01', to: '2026-12-07' })
    expect(elapsedDaysPeriod({ from: '2026-12-01', to: '2026-12-31' }, { ...context, workedToday: true }).to).toBe('2026-12-08')
    // A finished month stays as it is, and on the first morning of a month nothing has passed
    expect(elapsedDaysPeriod({ from: '2026-11-01', to: '2026-11-30' }, morning)).toEqual({ from: '2026-11-01', to: '2026-11-30' })
    expect(elapsedDaysPeriod({ from: '2026-12-08', to: '2026-12-31' }, morning)).toEqual({ from: '2026-12-08', to: '2026-12-07' })
  })

  it('has no days in a period that has not started', () => {
    expect(elapsedDaysPeriod({ from: '2027-01-01', to: '2027-01-31' }, context)).toEqual({ from: '2027-01-01', to: '2026-12-08' })
  })

  it('has no days before the first patient of a clinic', () => {
    expect(elapsedDaysPeriod({ from: '2026-12-01', to: '2026-12-31' }, { today: '2026-12-08', firstRecord: null, workedToday: false }))
      .toEqual({ from: '2026-12-08', to: '2026-12-07' })
  })

  it('starts with the first record of the clinic', () => {
    expect(elapsedDaysPeriod({ from: ALL_TIME_START, to: '2026-12-08' }, context)).toEqual({ from: '2026-10-15', to: '2026-12-08' })
  })

  it('does not touch a finished period or one before the first record', () => {
    expect(elapsedDaysPeriod({ from: '2026-11-01', to: '2026-11-30' }, context)).toEqual({ from: '2026-11-01', to: '2026-11-30' })
    expect(elapsedDaysPeriod({ from: '2026-02-01', to: '2026-02-28' }, context)).toEqual({ from: '2026-02-01', to: '2026-02-28' })
  })
})

describe('plannedCostsPeriod', () => {
  it('keeps the first and the current month whole', () => {
    expect(plannedCostsPeriod({ from: ALL_TIME_START, to: '2026-12-31' }, context)).toEqual({ from: '2026-10-01', to: '2026-12-31' })
    expect(plannedCostsPeriod({ from: '2026-12-01', to: '2026-12-31' }, context)).toEqual({ from: '2026-12-01', to: '2026-12-31' })
  })

  it('plans "all time" with the current month whole, like the year', () => {
    expect(plannedCostsPeriod({ from: ALL_TIME_START, to: '2026-12-08' }, context)).toEqual({ from: '2026-10-01', to: '2026-12-31' })
    // Dates chosen by the person stay as they are
    expect(plannedCostsPeriod({ from: '2026-12-01', to: '2026-12-08' }, context)).toEqual({ from: '2026-12-01', to: '2026-12-08' })
  })

  it('leaves out the months of the year that have not started', () => {
    expect(plannedCostsPeriod({ from: '2026-01-01', to: '2026-12-31' }, { today: '2026-06-10', firstRecord: '2025-03-01' }))
      .toEqual({ from: '2026-01-01', to: '2026-06-30' })
  })

  it('charges only this month to a clinic without records', () => {
    expect(plannedCostsPeriod({ from: ALL_TIME_START, to: '2026-12-08' }, { today: '2026-12-08', firstRecord: null }))
      .toEqual({ from: '2026-12-01', to: '2026-12-31' })
  })

  it('is empty before the clinic existed and in months that have not started', () => {
    for (const period of [{ from: '2026-02-01', to: '2026-02-28' }, { from: '2027-01-01', to: '2027-01-31' }]) {
      const planned = plannedCostsPeriod(period, context)
      expect(planned.from > planned.to).toBe(true)
    }
  })
})

describe('monthsCoverage', () => {
  it.each([
    ['whole', 'a month that is over', '2026-11-01', '2026-11-30'],
    ['whole', 'several months', '2026-02-01', '2026-11-30'],
    ['open', 'the current month', '2026-12-01', '2026-12-31'],
    ['open', 'the current month until today', '2026-12-01', '2026-12-08'],
    ['open', 'all the months until this one', '2026-10-01', '2026-12-31'],
    ['partial', 'a week', '2026-12-07', '2026-12-13'],
    ['partial', 'the first days of a month', '2026-12-01', '2026-12-05'],
    ['partial', 'the last 30 days', '2026-11-09', '2026-12-08'],
  ])('is %s for %s', (coverage, _name, from, to) => {
    expect(monthsCoverage({ from, to }, '2026-12-08')).toBe(coverage)
  })

  it('counts the last day of the month as the end, like the rest of the panel', () => {
    expect(monthsCoverage({ from: '2026-12-01', to: '2026-12-31' }, '2026-12-31')).toBe('whole')
  })
})

describe('chargedCostsPeriod', () => {
  it('charges a month only until today, and the ones that are over whole', () => {
    expect(chargedCostsPeriod({ from: '2026-12-01', to: '2026-12-31' }, context)).toEqual({ from: '2026-12-01', to: '2026-12-08' })
    expect(chargedCostsPeriod({ from: '2026-11-01', to: '2026-11-30' }, context)).toEqual({ from: '2026-11-01', to: '2026-11-30' })
    expect(chargedCostsPeriod({ from: ALL_TIME_START, to: '2026-12-08' }, context)).toEqual({ from: '2026-10-01', to: '2026-12-08' })
  })

  it('charges nothing for the days to come', () => {
    const charged = chargedCostsPeriod({ from: '2026-12-20', to: '2026-12-26' }, context)
    expect(charged.from > charged.to).toBe(true)
  })
})
