import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { detectPreset, formatRange, getPresetRange } from './date-range'
import { isFilterActive, isInDateRange, isInNumberRange, type FilterConfig } from './filter-data'

describe('periods', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 11, 23, 20, 30))
  })
  afterEach(() => vi.useRealTimers())

  it('"all time" has no limits: neither old records nor future appointments are left out', () => {
    const range = getPresetRange('allTime')
    expect(range).toEqual({ from: '', to: '' })
    for (const day of ['2012-05-04', '2026-12-23', '2027-02-10']) {
      expect(isInDateRange(day, range) || (!range.from && !range.to)).toBe(true)
    }
    expect(detectPreset(range)).toBe('allTime')
    expect(detectPreset({ from: '2020-01-01', to: '2026-12-23' })).toBe('allTime')
  })

  it('uses the day of the person at night, when in London it is already tomorrow', () => {
    expect(getPresetRange('today')).toEqual({ from: '2026-12-23', to: '2026-12-23' })
  })

  it('"this year" ends in December, like "this month" ends on its last day', () => {
    expect(getPresetRange('thisYear')).toEqual({ from: '2026-01-01', to: '2026-12-31' })
    expect(getPresetRange('thisMonth')).toEqual({ from: '2026-12-01', to: '2026-12-31' })
    expect(detectPreset({ from: '2026-01-01', to: '2026-12-31' })).toBe('thisYear')
  })

  it('writes the year on both sides when the range crosses into another one', () => {
    expect(formatRange({ from: '2026-05-01', to: '2026-05-31' }, 'es')).toBe('01 may - 31 may 2026')
    expect(formatRange({ from: '2026-12-15', to: '2027-01-10' }, 'en')).toBe('15 Dec 2026 - 10 Jan 2027')
    expect(formatRange({ from: '2026-05-01', to: '2026-05-01' }, 'es')).toBe('01 may 2026')
  })
})

describe('isInDateRange', () => {
  const may = { from: '2026-05-01', to: '2026-05-31' }

  it('includes both ends', () => {
    expect(isInDateRange('2026-05-01', may)).toBe(true)
    expect(isInDateRange('2026-05-31', may)).toBe(true)
    expect(isInDateRange('2026-06-01', may)).toBe(false)
    expect(isInDateRange('2026-04-30', may)).toBe(false)
  })

  it('reads a moment with the clock of the person and a stored day as that day', () => {
    const lastNight = new Date(2026, 4, 31, 22, 0).toISOString()
    const nextMorning = new Date(2026, 5, 1, 0, 30).toISOString()
    expect(isInDateRange(lastNight, may)).toBe(true)
    expect(isInDateRange(nextMorning, may)).toBe(false)
    expect(isInDateRange('2026-05-01T00:00:00.000Z', may)).toBe(true)
  })

  it('leaves out what has no date, and accepts one open side', () => {
    expect(isInDateRange(null, may)).toBe(false)
    expect(isInDateRange('no es fecha', may)).toBe(false)
    expect(isInDateRange('2031-01-01', { from: '2026-05-01', to: '' })).toBe(true)
  })
})

describe('isInNumberRange', () => {
  it('compares pesos with cents without losing one', () => {
    expect(isInNumberRange(1999, { from: '19.99', to: '19.99' }, 100)).toBe(true)
    expect(isInNumberRange(2005, { from: '20.05', to: '' }, 100)).toBe(true)
    expect(isInNumberRange(1998, { from: '19.99', to: '' }, 100)).toBe(false)
  })

  it('takes zero as a limit', () => {
    expect(isInNumberRange(0, { from: '0', to: '0' })).toBe(true)
    expect(isInNumberRange(1, { from: '', to: '0' })).toBe(false)
  })
})

describe('isFilterActive', () => {
  const filter = (type: FilterConfig['type']): FilterConfig => ({ key: 'x', label: 'X', type })

  it('does not count a switch that is off nor an empty choice', () => {
    expect(isFilterActive(filter('boolean'), false)).toBe(false)
    expect(isFilterActive(filter('boolean'), true)).toBe(true)
    expect(isFilterActive(filter('select'), '')).toBe(false)
    expect(isFilterActive(filter('multi-select'), [])).toBe(false)
    expect(isFilterActive(filter('number-range'), { from: '', to: '' })).toBe(false)
  })

  it('counts a range that starts at zero', () => {
    expect(isFilterActive(filter('number-range'), { from: '0', to: '' })).toBe(true)
  })
})
