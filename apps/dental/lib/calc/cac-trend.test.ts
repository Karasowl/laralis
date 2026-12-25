import { describe, expect, it } from 'vitest'
import { buildCacTrend } from './cac-trend'
import { buildBuckets } from './buckets'
import { parseLocalDate } from '@/lib/date-utils'

const days = (from: string, to: string) => buildBuckets(parseLocalDate(from), parseLocalDate(to), 'day')

describe('evolution of the cost per new patient', () => {
  it('divides what was spent so far by the patients who arrived so far', () => {
    const { trend } = buildCacTrend({
      buckets: days('2026-11-01', '2026-11-05'),
      expenses: [{ expense_date: '2026-11-01', amount_cents: 600000 }],
      firstVisitDates: ['2026-11-02', '2026-11-04', '2026-11-04'],
    })

    // Day 1 has no patients yet, so there is no cost per patient to show
    expect(trend.map(point => [point.period, point.cacCents])).toEqual([
      ['2026-11-02', 600000],
      ['2026-11-03', 600000],
      ['2026-11-04', 200000],
      ['2026-11-05', 200000],
    ])
  })

  it('ends in the same number as the card of the period', () => {
    const { trend, summary } = buildCacTrend({
      buckets: days('2026-11-01', '2026-11-30'),
      expenses: [
        { expense_date: '2026-11-05', amount_cents: 660000 },
        { expense_date: '2026-11-28', amount_cents: 60000 },
      ],
      firstVisitDates: ['2026-11-03', '2026-11-12', '2026-11-12', '2026-11-20'],
    })

    expect(summary.currentCACCents).toBe(180000)
    expect(trend[trend.length - 1].cacCents).toBe(180000)
  })

  it('compares the period with what a patient has cost since the first record', () => {
    const { summary } = buildCacTrend({
      buckets: days('2026-11-01', '2026-11-30'),
      expenses: [
        { expense_date: '2026-09-05', amount_cents: 300000 },
        // Year typed wrong
        { expense_date: '0026-09-05', amount_cents: 777777 },
        { expense_date: '2026-11-05', amount_cents: 600000 },
        // After the period
        { expense_date: '2026-12-02', amount_cents: 999999 },
      ],
      // Nothing was advertised in October
      firstVisitDates: ['2026-09-10', '2026-09-12', '2026-10-20', '2026-10-28', '2026-11-12', '2026-11-20', '2026-12-04'],
    })

    expect(summary.currentCACCents).toBe(300000)
    // 900,000 between the four patients of September and November
    expect(summary.averageCACCents).toBe(225000)
  })

  it('leaves out of the average who came before the clinic began to advertise', () => {
    const { summary } = buildCacTrend({
      buckets: days('2026-11-01', '2026-11-30'),
      expenses: [{ expense_date: '2026-10-30', amount_cents: 100000 }, { expense_date: '2026-11-05', amount_cents: 200000 }],
      // October counts whole, because its ads were paid when it ended
      firstVisitDates: ['2024-03-01', '2025-05-10', '2026-09-30', '2026-10-01', '2026-10-15', '2026-11-20'],
    })

    expect(summary.averageCACCents).toBe(100000)
  })

  it('keeps the money and the patients of each bucket', () => {
    const { trend } = buildCacTrend({
      buckets: days('2026-11-01', '2026-11-03'),
      expenses: [{ expense_date: '2026-11-02', amount_cents: 5000 }, { expense_date: '2026-12-02', amount_cents: 9 }],
      firstVisitDates: ['2026-11-01', '2026-11-03', '2025-01-01'],
    })
    expect(trend.map(({ expensesCents, newPatients }) => [expensesCents, newPatients])).toEqual([[0, 1], [5000, 0], [0, 1]])
  })

  it('has nothing to show when nobody arrived', () => {
    expect(buildCacTrend({
      buckets: days('2026-11-01', '2026-11-30'),
      expenses: [{ expense_date: '2026-11-05', amount_cents: 660000 }],
      firstVisitDates: [],
    })).toEqual({
      trend: [],
      summary: { currentCACCents: 0, averageCACCents: 0, lowestCACCents: null, highestCACCents: 0 },
    })
  })
})
