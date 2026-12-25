import { describe, expect, it } from 'vitest'
import { buildAcquisitionTrend, newPatientGrowth } from './acquisition-trend'
import { buildBuckets } from './buckets'

const day = (iso: string) => {
  const [year, month, date] = iso.split('-').map(Number)
  return new Date(year, month - 1, date)
}
const repeat = (iso: string, times: number) => Array.from({ length: times }, () => iso)

describe('buildAcquisitionTrend', () => {
  const today = day('2026-06-10')
  const monthly = (from: string, to: string) => buildBuckets(day(from), day(to), 'month')

  it('counts the first visits of each part of the period', () => {
    const points = buildAcquisitionTrend({
      buckets: buildBuckets(day('2026-06-01'), day('2026-06-03'), 'day'),
      firstVisitDates: ['2026-05-31', '2026-06-01', '2026-06-03', '2026-06-03'],
      today,
      projectionMonths: 0,
    })

    expect(points.map(point => point.patients)).toEqual([1, 0, 2])
  })

  it('projects from complete months and starts after the month in progress', () => {
    const points = buildAcquisitionTrend({
      buckets: monthly('2025-06-01', '2026-06-10'),
      firstVisitDates: [
        ...repeat('2026-02-10', 2),
        ...repeat('2026-03-10', 4),
        ...repeat('2026-04-10', 6),
        ...repeat('2026-05-10', 8),
        // Ten days of June
        ...repeat('2026-06-05', 1),
      ],
      today,
      projectionMonths: 3,
    })

    const projected = points.filter(point => point.projection !== undefined)
    // 2, 4, 6, 8 in complete months: June would be 10, so July is 12
    expect(projected.map(point => point.projection)).toEqual([12, 14, 16])
    expect(projected[0].month).toBe('Jul 2026')
    expect(projected.every(point => point.patients === undefined)).toBe(true)
  })

  it('does not take as a whole month the end of the one in which the clinic opened', () => {
    const points = buildAcquisitionTrend({
      buckets: monthly('2025-06-01', '2026-06-10'),
      firstVisitDates: [
        // Opened on February 26
        ...repeat('2026-02-26', 1),
        ...repeat('2026-03-10', 6),
        ...repeat('2026-04-10', 6),
        ...repeat('2026-05-10', 6),
      ],
      today,
      projectionMonths: 1,
    })
    expect(points.filter(point => point.projection !== undefined).map(point => point.projection)).toEqual([6])
  })

  it('does not project a period that already ended', () => {
    const points = buildAcquisitionTrend({
      buckets: monthly('2024-01-01', '2025-12-31'),
      firstVisitDates: ['2024-01-10', '2024-06-10', '2025-03-10'],
      today,
      projectionMonths: 3,
    })

    expect(points).toHaveLength(24)
    expect(points.some(point => point.projection !== undefined)).toBe(false)
  })

  it('does not project with fewer than three complete months of history', () => {
    const points = buildAcquisitionTrend({
      buckets: monthly('2025-06-01', '2026-06-10'),
      firstVisitDates: [...repeat('2026-04-10', 3), ...repeat('2026-05-10', 9)],
      today,
      projectionMonths: 3,
    })

    expect(points.some(point => point.projection !== undefined)).toBe(false)
  })

  it('stops the projection before it reaches zero patients', () => {
    const points = buildAcquisitionTrend({
      buckets: monthly('2025-06-01', '2026-06-10'),
      firstVisitDates: [
        ...repeat('2026-02-10', 11),
        ...repeat('2026-03-10', 9),
        ...repeat('2026-04-10', 7),
        ...repeat('2026-05-10', 5),
      ],
      today,
      projectionMonths: 3,
    })

    // June would be 3, July 1 and August less than zero
    expect(points.filter(point => point.projection !== undefined).map(point => point.projection)).toEqual([1])
  })
})

describe('newPatientGrowth', () => {
  const december = { from: '2026-12-01', to: '2026-12-31' }
  const november = [...repeat('2026-11-10', 3), '2026-11-24', ...repeat('2026-11-25', 4)]

  it('compares a month that goes halfway with the same days of the month before', () => {
    // 4 people until November 24 and 6 until December 24. The 4 of the last week of November do not count
    expect(newPatientGrowth([...november, ...repeat('2026-12-03', 6)], december, '2026-12-24')).toEqual({
      current: { from: '2026-12-01', to: '2026-12-24' },
      previous: { from: '2026-11-01', to: '2026-11-24' },
      change: 50,
    })
  })

  it('compares a month that is over with the whole month before', () => {
    expect(newPatientGrowth([...november, ...repeat('2026-12-03', 6)], december, '2027-01-05')).toEqual({
      current: december,
      previous: { from: '2026-11-01', to: '2026-11-30' },
      change: -25,
    })
  })

  it('gives no growth when one person more or less changes it all, or without a base', () => {
    const between = (before: number, now: number) =>
      newPatientGrowth([...repeat('2026-11-10', before), ...repeat('2026-12-03', now)], december, '2026-12-24')

    expect(between(1, 3)).toMatchObject({ change: null, previous: { to: '2026-11-24' } })
    expect(between(3, 2)?.change).toBe(-33.3)
    expect(between(0, 8)?.change).toBeNull()
  })

  it('has nothing to compare in a period that has not started', () => {
    expect(newPatientGrowth(november, december, '2026-11-30')).toBeNull()
  })
})
