import { buildBuckets, type Granularity } from '@/lib/calc/buckets'
import { parseLocalDate } from '@/lib/date-utils'
import type { ChartGranularity } from '../RevenueChart'
import type { PeriodRange } from './panel-period'

/** Where the period would start if it only had its latest points. */
function startOfLatest(to: Date, granularity: Granularity, count: number): Date {
  const [year, month, day] = [to.getFullYear(), to.getMonth(), to.getDate()]
  if (granularity === 'month') return new Date(year, month - count + 1, 1)
  if (granularity === 'day') return new Date(year, month, day - count + 1)
  const daysSinceMonday = (to.getDay() + 6) % 7
  return new Date(year, month, day - daysSinceMonday - 7 * (count - 1))
}

/**
 * First and last day that each point adds up, in the order the routes send them.
 * A route may leave out what came before the first record, so they count from the end.
 */
export function pointDays(range: PeriodRange, granularity: Granularity, count: number): [Date, Date][] {
  const from = parseLocalDate(range.from)
  const to = parseLocalDate(range.to)
  const start = startOfLatest(to, granularity, count)
  return buildBuckets(start > from ? start : from, to, granularity)
    .map(({ start: first, end: last }) => [parseLocalDate(first), parseLocalDate(last)])
}

/** The two halves of each month that the period touches. */
function halfMonths(from: Date, to: Date): [Date, Date][] {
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

/**
 * The route may send both halves of a month when the period only touches one. The
 * other comes at zero, and that is not what those days brought in.
 */
function touchedHalves<T>(points: T[], range: PeriodRange): { points: T[]; days: [Date, Date][] } {
  const from = parseLocalDate(range.from)
  const to = parseLocalDate(range.to)
  const halves = halfMonths(from, to)
  const isTouched = ([first, last]: [Date, Date]) => first <= to && last >= from

  const shown = points.length === halves.length ? points.filter((_, index) => isTouched(halves[index])) : points
  const days = halves.filter(isTouched)
    .map(([first, last]): [Date, Date] => [first < from ? from : first, last > to ? to : last])

  // It may also leave out what came before the first record
  return { points: shown, days: days.slice(-shown.length) }
}

function pointLabels(days: [Date, Date][], granularity: ChartGranularity, locale: string): string[] {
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
  const { points: shown, days } = granularity === 'biweek'
    ? touchedHalves(points, range)
    : { points, days: pointDays(range, granularity, points.length) }
  if (days.length !== shown.length) return points
  const labels = pointLabels(days, granularity, locale)
  return shown.map((point, index) => ({ ...point, month: labels[index] }))
}

/** "All time" starts years before the clinic did, and those points squeeze the real ones. */
export function skipEmptyStart<T>(points: T[], hasData: (point: T) => boolean): T[] {
  const first = points.findIndex(hasData)
  return first > 0 ? points.slice(first) : points
}
