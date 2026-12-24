import { addCalendarDays } from '@/lib/calendar/clinic-time'
import { formatDateToISO, parseLocalDate } from '@/lib/date-utils'
import type { ViewMode } from './calendar-query'

/** Days are YYYY-MM-DD from end to end: adding hours or passing through UTC moves them */

const PERIOD_FORMATS: Record<'day' | 'month', Record<'long' | 'short', Intl.DateTimeFormatOptions>> = {
  day: {
    long: { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' },
    short: { day: 'numeric', month: 'short' },
  },
  month: {
    long: { month: 'long', year: 'numeric' },
    short: { month: 'short', year: 'numeric' },
  },
}

/** Counted from the 1st, because not every month has a 31st */
function getFirstOfMonth(date: string, monthsAway = 0): string {
  const [year, month] = date.split('-').map(Number)
  return formatDateToISO(new Date(year, month - 1 + monthsAway, 1))
}

function listDays(from: string, count: number): string[] {
  return Array.from({ length: count }, (_, index) => addCalendarDays(from, index))
}

export function getMonthRange(date: string): { from: string; to: string } {
  return { from: getFirstOfMonth(date), to: addCalendarDays(getFirstOfMonth(date, 1), -1) }
}

export function stepDate(date: string, view: ViewMode, step: 1 | -1): string {
  if (view === 'month') return getFirstOfMonth(date, step)
  return addCalendarDays(date, view === 'week' ? step * 7 : step)
}

/** The days on screen, in order. Weeks go from Sunday to Saturday */
export function getVisibleDays(date: string, view: ViewMode): string[] {
  if (view === 'day') return [date]
  if (view === 'week') return listDays(addCalendarDays(date, -parseLocalDate(date).getDay()), 7)

  const { from, to } = getMonthRange(date)
  return listDays(from, Number(to.slice(8)))
}

export function formatDay(date: string, locale: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(locale === 'es' ? 'es-MX' : 'en-US', options).format(parseLocalDate(date))
}

/** A day in words. The year is only worth saying when it is not this one */
export function formatLongDay(date: string, locale: string, today: string): string {
  const isThisYear = date.slice(0, 4) === today.slice(0, 4)
  return formatDay(date, locale, { weekday: 'long', day: 'numeric', month: 'long', ...(!isThisYear && { year: 'numeric' }) })
}

/** The title of what is on screen. A week can belong to two months, and then it names both */
export function formatPeriod(days: string[], view: ViewMode, locale: string, length: 'long' | 'short' = 'long'): string {
  const options = PERIOD_FORMATS[view === 'day' ? 'day' : 'month'][length]
  const first = formatDay(days[0], locale, options)
  const last = formatDay(days[days.length - 1], locale, options)
  return first === last ? first : `${first} - ${last}`
}
