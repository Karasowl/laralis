import { buildBuckets } from '@/lib/calc/buckets'
import { parseLocalDate } from '@/lib/date-utils'
import type { ChartGranularity } from '../RevenueChart'
import type { PeriodRange } from './panel-period'

/** First and last day that each point adds up, in the order the routes send them. */
export function pointDays(range: PeriodRange, granularity: ChartGranularity): [Date, Date][] {
  const from = parseLocalDate(range.from)
  const to = parseLocalDate(range.to)
  if (granularity !== 'biweek') {
    return buildBuckets(from, to, granularity).map(({ start, end }) => [parseLocalDate(start), parseLocalDate(end)])
  }

  const halves: [Date, Date][] = []
  const year = from.getFullYear()
  for (let month = from.getMonth(); new Date(year, month, 1) <= to; month += 1) {
    halves.push(
      [new Date(year, month, 1), new Date(year, month, 15)],
      [new Date(year, month, 16), new Date(year, month + 1, 0)]
    )
  }
  return halves
}

function pointLabels(range: PeriodRange, granularity: ChartGranularity, locale: string): string[] {
  const days = pointDays(range, granularity)
  const day = granularity === 'month' ? undefined : 'numeric'
  const write = (year?: 'numeric') => {
    const format = new Intl.DateTimeFormat(locale, { day, month: 'short', year })
    return days.map(([first, last]) => (
      granularity === 'month' || granularity === 'day' ? format.format(first) : format.formatRange(first, last)
    ))
  }

  const labels = write()
  return new Set(labels).size < labels.length ? write('numeric') : labels
}

/**
 * Dates of a chart in the language of the screen, with the year when two points
 * would read the same. The routes only send them in Spanish and without it.
 */
export function labelPoints<T extends { month: string }>(
  points: T[],
  range: PeriodRange,
  granularity: ChartGranularity,
  locale: string
): T[] {
  const labels = pointLabels(range, granularity, locale)
  if (labels.length !== points.length) return points
  return points.map((point, index) => ({ ...point, month: labels[index] }))
}

/** "All time" starts years before the clinic did, and those points squeeze the real ones. */
export function skipEmptyStart<T>(points: T[], hasData: (point: T) => boolean): T[] {
  const first = points.findIndex(hasData)
  return first > 0 ? points.slice(first) : points
}
