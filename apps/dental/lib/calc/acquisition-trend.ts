/**
 * New patients of each part of a period and, when the period reaches today, what the
 * complete months say about the next ones. A new patient counts on the day of the first
 * visit, never on the day the record was created.
 */
import { buildBuckets, findBucketKey, type BucketLocale, type TimeBucket } from './buckets'
import { comparablePeriods, type ComparedPeriods } from './comparison'
import { calculatePercentageChange } from './metrics'
import type { Period } from './period'
import { calculateLinearTrend, openedLate } from './predictions'
import { formatDateToISO } from '@/lib/date-utils'

const MIN_MONTHS_TO_PROJECT = 3

export interface AcquisitionPoint {
  /** Label of the period, the name that the chart expects. */
  month: string
  /** Real patients. A projected month does not have them. */
  patients?: number
  projection?: number
}

export function buildAcquisitionTrend(params: {
  /** Monthly, weekly or daily buckets that end today at the latest. */
  buckets: TimeBucket[]
  /** Day (YYYY-MM-DD) of the first visit of every patient of the clinic. */
  firstVisitDates: Iterable<string>
  today: Date
  /** Months to project after the current one. Zero for daily and weekly buckets. */
  projectionMonths: number
  locale?: BucketLocale
}): AcquisitionPoint[] {
  const { buckets, today, projectionMonths, locale = 'es' } = params
  const visits = Array.from(params.firstVisitDates)
  const counts = new Map(buckets.map(bucket => [bucket.key, 0]))
  for (const date of visits) {
    const key = findBucketKey(buckets, date)
    if (key) counts.set(key, counts.get(key)! + 1)
  }

  const history: AcquisitionPoint[] = buckets.map(bucket => ({
    month: bucket.label,
    patients: counts.get(bucket.key) || 0,
  }))

  const todayIso = formatDateToISO(today)
  const reachesToday = buckets.length > 0 && buckets[buckets.length - 1].end >= todayIso
  const firstVisit = [...visits].sort()[0]
  if (projectionMonths <= 0 || !reachesToday || !firstVisit) return history

  // Half a month says nothing about a whole one, and the clinic had no patients to
  // win before it opened.
  const completeMonths = buckets.filter(bucket =>
    bucket.start.endsWith('-01') &&
    bucket.start.slice(0, 7) < todayIso.slice(0, 7) &&
    bucket.start.slice(0, 7) >= firstVisit.slice(0, 7) &&
    !(openedLate(firstVisit) && bucket.start.slice(0, 7) === firstVisit.slice(0, 7))
  )
  if (completeMonths.length < MIN_MONTHS_TO_PROJECT) return history

  const { slope, intercept } = calculateLinearTrend(
    completeMonths.map(bucket => ({ month: bucket.start.slice(0, 7), revenue: counts.get(bucket.key) || 0 }))
  )

  const projection: AcquisitionPoint[] = []
  for (let ahead = 1; ahead <= projectionMonths; ahead++) {
    // completeMonths.length is the position of the month in progress
    const patients = Math.round(intercept + slope * (completeMonths.length + ahead))
    if (patients <= 0) break
    const month = new Date(today.getFullYear(), today.getMonth() + ahead, 1)
    projection.push({ month: buildBuckets(month, month, 'month', locale)[0].label, projection: patients })
  }

  return [...history, ...projection]
}

export interface NewPatientGrowth extends ComparedPeriods {
  /** Percentage over the new patients of the previous period. Null when there are too few to tell. */
  change: number | null
}

/** With fewer between the two periods, one person more or less turns the growth around. */
const MIN_PATIENTS_FOR_GROWTH = 5

/** New patients of a period against the one before it, with the same days while it goes by. */
export function newPatientGrowth(
  firstVisitDates: Iterable<string>,
  period: Period,
  today: string
): NewPatientGrowth | null {
  if (period.from > today) return null
  const compared = comparablePeriods(period, 'previous', today)
  const dates = Array.from(firstVisitDates)
  const newIn = ({ from, to }: Period) => dates.filter(date => date >= from && date <= to).length
  const current = newIn(compared.current)
  const previous = newIn(compared.previous)

  return {
    ...compared,
    change: current + previous < MIN_PATIENTS_FOR_GROWTH ? null : calculatePercentageChange(current, previous),
  }
}
