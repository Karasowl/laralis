import { describe, expect, it } from 'vitest'
import { buildBuckets, buildChartPeriods, findBucketKey } from './buckets'
import { parseLocalDate } from '@/lib/date-utils'

const periods = (from: string, to: string, granularity: 'day' | 'week' | 'biweek' | 'month', locale?: 'es' | 'en') =>
  buildChartPeriods(parseLocalDate(from), parseLocalDate(to), granularity, locale)

describe('periods of the income chart', () => {
  it('covers every day of the range once, across months and years', () => {
    const days = periods('2025-12-16', '2026-01-15', 'day')
    expect(days).toHaveLength(31)
    expect(days[0]).toMatchObject({ start: '2025-12-16', end: '2025-12-16', label: '16 dic' })
    expect(days[16]).toMatchObject({ start: '2026-01-01', label: '1 ene' })
  })

  it('does not add fortnights outside the range', () => {
    expect(periods('2025-12-16', '2026-01-15', 'biweek')).toEqual([
      { key: '2025-12-16', start: '2025-12-16', end: '2025-12-31', label: 'Dic 16-31 2025' },
      { key: '2026-01-01', start: '2026-01-01', end: '2026-01-15', label: 'Ene 1-15 2026' },
    ])
    expect(periods('2026-02-01', '2026-02-28', 'biweek').map(item => item.label)).toEqual(['Feb 1-15', 'Feb 16-28'])
  })

  it('writes the year when the range crosses one, so no label repeats', () => {
    const months = periods('2025-11-01', '2026-12-31', 'month')
    expect(months).toHaveLength(14)
    expect(new Set(months.map(item => item.label)).size).toBe(14)
    expect(months[0].label).toBe('Nov 2025')
    expect(periods('2026-01-01', '2026-03-31', 'month').map(item => item.label)).toEqual(['Ene', 'Feb', 'Mar'])
  })

  it('starts the weeks on Monday and clips the first and the last one', () => {
    const weeks = periods('2026-05-01', '2026-05-31', 'week')
    expect(weeks).toHaveLength(5)
    expect(weeks[0]).toMatchObject({ start: '2026-05-01', end: '2026-05-03' })
    expect(weeks[1]).toMatchObject({ start: '2026-05-04', end: '2026-05-10', label: '4 may' })
    expect(weeks[4].end).toBe('2026-05-31')
  })

  it('leaves no day of the range without its period', () => {
    const days = periods('2027-12-20', '2028-03-05', 'day').map(item => item.start)
    for (const granularity of ['week', 'biweek', 'month'] as const) {
      const buckets = periods('2027-12-20', '2028-03-05', granularity)
      expect(days.every(day => findBucketKey(buckets, day) !== null)).toBe(true)
    }
    expect(days).toContain('2028-02-29')
  })

  it('uses the language of the app', () => {
    expect(periods('2026-01-01', '2026-01-31', 'month', 'en')[0].label).toBe('Jan')
    expect(periods('2026-01-05', '2026-01-05', 'day', 'en')[0].label).toBe('Jan 5')
  })
})

describe('buckets of the marketing charts', () => {
  it('labels days, weeks and months in the language of the app', () => {
    const start = parseLocalDate('2026-04-13')
    expect(buildBuckets(start, start, 'day')[0].label).toBe('13 abr')
    expect(buildBuckets(start, start, 'day', 'en')[0].label).toBe('Apr 13')
    expect(buildBuckets(start, start, 'week')[0].label).toBe('Sem 16 · 13 abr')
    expect(buildBuckets(start, start, 'week', 'en')[0].label).toBe('Wk 16 · Apr 13')
    expect(buildBuckets(start, start, 'month')[0].label).toBe('Abr 2026')
    expect(buildBuckets(start, start, 'month', 'en')[0].label).toBe('Apr 2026')
  })
})
