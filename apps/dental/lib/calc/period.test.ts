import { describe, expect, it } from 'vitest'
import {
  ALL_TIME_START,
  elapsedDaysPeriod,
  firstRecordDate,
  plannedCostsPeriod,
  resolveAllTimeStart,
} from './period'

const context = { today: '2026-12-08', firstRecord: '2026-10-15' }

describe('firstRecordDate', () => {
  it('ignores empty dates and appointments that have not come', () => {
    expect(firstRecordDate([null, '', '2026-11-02', '2026-10-15T10:00:00Z', '2027-01-01'], '2026-12-08')).toBe('2026-10-15')
    expect(firstRecordDate(['2027-01-01', undefined], '2026-12-08')).toBeNull()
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

  it('leaves out the months of the year that have not started', () => {
    expect(plannedCostsPeriod({ from: '2026-01-01', to: '2026-12-31' }, { today: '2026-06-10', firstRecord: '2025-03-01' }))
      .toEqual({ from: '2026-01-01', to: '2026-06-30' })
  })

  it('charges only this month to a clinic without records', () => {
    expect(plannedCostsPeriod({ from: ALL_TIME_START, to: '2026-12-08' }, { today: '2026-12-08', firstRecord: null }))
      .toEqual({ from: '2026-12-01', to: '2026-12-08' })
  })

  it('gives an empty period before the clinic existed, and the plan of a future month', () => {
    const past = plannedCostsPeriod({ from: '2026-02-01', to: '2026-02-28' }, context)
    expect(past.from > past.to).toBe(true)
    expect(plannedCostsPeriod({ from: '2027-01-01', to: '2027-01-31' }, context)).toEqual({ from: '2027-01-01', to: '2027-01-31' })
  })
})
