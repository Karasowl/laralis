/**
 * Which days a comparison looks at. While a period goes by it is compared with the same days of
 * the other one: on a Thursday, Monday to Thursday against Monday to Thursday, and on the 24th, the
 * first 24 days of each month. Once it is over, whole against whole.
 * Dates are YYYY-MM-DD at the clinic and both ends are included.
 */
import { formatDateToISO, parseLocalDate } from '@/lib/date-utils'
import { getPreviousPeriodRange, getSamePeriodLastYear } from './metrics'
import type { Period } from './period'

const DAY_MS = 86_400_000

export interface ComparedPeriods {
  /** The chosen period, without the days that have not come yet. */
  current: Period
  /** The same days of the other period. */
  previous: Period
}

/** The day of `other` that today is in `period`. */
function matchingDay(period: Period, other: Period, today: string): string {
  const [start, now, otherStart] = [period.from, today, other.from].map(parseLocalDate)
  const [year, month] = [otherStart.getFullYear(), otherStart.getMonth()]
  if (start.getDate() !== 1 || otherStart.getDate() !== 1) {
    const daysGoneBy = Math.round((now.getTime() - start.getTime()) / DAY_MS)
    return formatDateToISO(new Date(year, month, otherStart.getDate() + daysGoneBy))
  }
  // Months have different lengths, so a month, a quarter or a year looks for the same date
  const monthsGoneBy = (now.getFullYear() - start.getFullYear()) * 12 + now.getMonth() - start.getMonth()
  const lastDay = new Date(year, month + monthsGoneBy + 1, 0).getDate()
  return formatDateToISO(new Date(year, month + monthsGoneBy, Math.min(now.getDate(), lastDay)))
}

/** Cuts two periods at the same day when the first one is not over. */
export function sameDays(period: Period, other: Period, today: string): ComparedPeriods {
  if (today < period.from || today > period.to) return { current: period, previous: other }
  const until = matchingDay(period, other, today)
  return {
    current: { from: period.from, to: today },
    previous: { from: other.from, to: until < other.to ? until : other.to },
  }
}

/** The chosen period and the one before it, or the same dates a year ago. */
export function comparablePeriods(period: Period, type: 'previous' | 'last-year', today: string): ComparedPeriods {
  const findOther = type === 'previous' ? getPreviousPeriodRange : getSamePeriodLastYear
  return sameDays(period, findOther(period.from, period.to), today)
}
