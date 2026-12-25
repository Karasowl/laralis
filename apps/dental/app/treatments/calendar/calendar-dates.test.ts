import { describe, expect, it } from 'vitest'
import { formatLongDay, formatPeriod, getMonthRange, getVisibleDays, stepDate } from './calendar-dates'

describe('stepDate', () => {
  it('does not skip a month when it leaves from the 31st', () => {
    expect(stepDate('2027-01-31', 'month', 1)).toBe('2027-02-01')
    expect(stepDate('2027-03-31', 'month', -1)).toBe('2027-02-01')
    expect(stepDate('2026-12-31', 'month', 1)).toBe('2027-01-01')
    expect(stepDate('2027-01-31', 'month', -1)).toBe('2026-12-01')
  })

  it('moves by whole weeks and days across months and years', () => {
    expect(stepDate('2026-12-28', 'week', 1)).toBe('2027-01-04')
    expect(stepDate('2027-01-04', 'week', -1)).toBe('2026-12-28')
    expect(stepDate('2026-12-31', 'day', 1)).toBe('2027-01-01')
    expect(stepDate('2027-03-01', 'day', -1)).toBe('2027-02-28')
  })
})

describe('getVisibleDays', () => {
  it('shows the whole month', () => {
    const days = getVisibleDays('2028-02-15', 'month')

    expect(days).toHaveLength(29)
    expect([days[0], days[28]]).toEqual(['2028-02-01', '2028-02-29'])
  })

  it('shows the week from Sunday to Saturday, even between two years', () => {
    const week = ['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']

    expect(getVisibleDays('2026-12-27', 'week')).toEqual(week)
    expect(getVisibleDays('2027-01-02', 'week')).toEqual(week)
  })

  it('shows only the day', () => {
    expect(getVisibleDays('2027-01-15', 'day')).toEqual(['2027-01-15'])
  })
})

describe('getMonthRange', () => {
  it('goes from the first to the last day', () => {
    expect(getMonthRange('2027-02-10')).toEqual({ from: '2027-02-01', to: '2027-02-28' })
    expect(getMonthRange('2026-12-31')).toEqual({ from: '2026-12-01', to: '2026-12-31' })
  })
})

describe('formatPeriod', () => {
  it('writes in the language of the app, not in the one of the browser', () => {
    expect(formatPeriod(getVisibleDays('2027-01-15', 'month'), 'month', 'es')).toBe('enero de 2027')
    expect(formatPeriod(getVisibleDays('2027-01-15', 'month'), 'month', 'en')).toBe('January 2027')
    expect(formatPeriod(['2027-01-15'], 'day', 'es')).toBe('viernes, 15 de enero de 2027')
    expect(formatPeriod(['2027-01-15'], 'day', 'en')).toBe('Friday, January 15, 2027')
  })

  it('names both months when the week belongs to two', () => {
    expect(formatPeriod(getVisibleDays('2027-01-01', 'week'), 'week', 'es')).toBe('diciembre de 2026 - enero de 2027')
    expect(formatPeriod(getVisibleDays('2027-01-15', 'week'), 'week', 'es')).toBe('enero de 2027')
  })
})

describe('formatLongDay', () => {
  it('says the year only when it is not this one', () => {
    expect(formatLongDay('2026-12-28', 'es', '2026-12-24')).toBe('lunes, 28 de diciembre')
    expect(formatLongDay('2027-03-05', 'es', '2026-12-24')).toBe('viernes, 5 de marzo de 2027')
    expect(formatLongDay('2025-11-03', 'en', '2026-12-24')).toBe('Monday, November 3, 2025')
  })
})
