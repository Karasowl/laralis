import { describe, expect, it } from 'vitest'
import { comparablePeriods, sameDays } from './comparison'

const week = { from: '2026-12-21', to: '2026-12-27' }
const december = { from: '2026-12-01', to: '2026-12-31' }

describe('comparablePeriods', () => {
  it('compares a week on Thursday with Monday to Thursday of the week before', () => {
    expect(comparablePeriods(week, 'previous', '2026-12-24')).toEqual({
      current: { from: '2026-12-21', to: '2026-12-24' },
      previous: { from: '2026-12-14', to: '2026-12-17' },
    })
  })

  it('compares the 24th with the first 24 days of the month before, or of the same month last year', () => {
    const current = { from: '2026-12-01', to: '2026-12-24' }
    expect(comparablePeriods(december, 'previous', '2026-12-24')).toEqual({ current, previous: { from: '2026-11-01', to: '2026-11-24' } })
    expect(comparablePeriods(december, 'last-year', '2026-12-24')).toEqual({ current, previous: { from: '2025-12-01', to: '2025-12-24' } })
  })

  it('never goes past the end of a shorter month', () => {
    const march = { from: '2027-03-01', to: '2027-03-31' }
    expect(comparablePeriods(march, 'previous', '2027-03-30').previous).toEqual({ from: '2027-02-01', to: '2027-02-28' })
    expect(comparablePeriods(march, 'previous', '2027-03-28').previous).toEqual({ from: '2027-02-01', to: '2027-02-28' })
    expect(comparablePeriods(march, 'previous', '2027-03-27').previous).toEqual({ from: '2027-02-01', to: '2027-02-27' })
  })

  it('takes only the same days of a longer month until the last day is over', () => {
    const february = { from: '2027-02-01', to: '2027-02-28' }
    expect(comparablePeriods(february, 'previous', '2027-02-28').previous).toEqual({ from: '2027-01-01', to: '2027-01-28' })
    expect(comparablePeriods(february, 'previous', '2027-03-01')).toEqual({ current: february, previous: { from: '2027-01-01', to: '2027-01-31' } })
  })

  it('compares the quarter and the year with the same date, whatever the length of their months', () => {
    const quarter = { from: '2026-10-01', to: '2026-12-31' }
    const year = { from: '2028-01-01', to: '2028-12-31' }
    expect(comparablePeriods(quarter, 'previous', '2026-12-24').previous).toEqual({ from: '2026-07-01', to: '2026-09-24' })
    expect(comparablePeriods(quarter, 'previous', '2026-12-31').previous).toEqual({ from: '2026-07-01', to: '2026-09-30' })
    // 2028 has a 29 February, and 10 March is still compared with 10 March
    expect(comparablePeriods(year, 'previous', '2028-03-10').previous).toEqual({ from: '2027-01-01', to: '2027-03-10' })
  })

  it('compares the first days of dates chosen by the person', () => {
    // 19 days, and 15 of them have gone by
    expect(comparablePeriods({ from: '2026-12-10', to: '2026-12-28' }, 'previous', '2026-12-24')).toEqual({
      current: { from: '2026-12-10', to: '2026-12-24' },
      previous: { from: '2026-11-21', to: '2026-12-05' },
    })
  })

  it.each([
    ['today', { from: '2026-12-24', to: '2026-12-24' }, { from: '2026-12-23', to: '2026-12-23' }],
    ['the last 30 days', { from: '2026-11-25', to: '2026-12-24' }, { from: '2026-10-26', to: '2026-11-24' }],
    ['a month that is over', { from: '2026-11-01', to: '2026-11-30' }, { from: '2026-10-01', to: '2026-10-31' }],
    ['a period that has not started', { from: '2027-01-04', to: '2027-01-10' }, { from: '2026-12-28', to: '2027-01-03' }],
  ])('keeps %s whole', (_name, current, previous) => {
    expect(comparablePeriods(current, 'previous', '2026-12-24')).toEqual({ current, previous })
  })
})

describe('sameDays', () => {
  it('cuts any other period at the same day', () => {
    expect(sameDays(december, { from: '2026-05-01', to: '2026-05-31' }, '2026-12-24').previous).toEqual({ from: '2026-05-01', to: '2026-05-24' })
    expect(sameDays(week, { from: '2026-12-07', to: '2026-12-13' }, '2026-12-24').previous).toEqual({ from: '2026-12-07', to: '2026-12-10' })
  })
})
