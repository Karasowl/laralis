import { describe, expect, it } from 'vitest'
import { buildAcquisitionTrend } from './acquisition-trend'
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
