/**
 * Calendar of the booking page. Days are 'YYYY-MM-DD' and months 'YYYY-MM', so the clock
 * of the phone can not move them to the day before. Pure functions.
 */

import { buildBookingSlots, getBookingDateProblem, type BookingRules } from '@/lib/calendar/booking-rules'
import type { ClinicMoment } from '@/lib/calendar/clinic-time'

// Any Sunday, to name the week from it
const SUNDAY = Date.UTC(2026, 11, 20)
const DAY_MS = 24 * 60 * 60 * 1000

export const toIntlLocale = (locale: string) => (locale === 'es' ? 'es-MX' : 'en-US')

export const getMonth = (date: string) => date.slice(0, 7)

export function addMonths(month: string, count: number): string {
  const [year, number] = month.split('-').map(Number)
  return new Date(Date.UTC(year, number - 1 + count, 1)).toISOString().slice(0, 7)
}

/** The days of a month, after one blank for each weekday before the 1st. Weeks start on Sunday */
export function getMonthCells(month: string): Array<string | null> {
  const [year, number] = month.split('-').map(Number)
  const blanks = new Date(Date.UTC(year, number - 1, 1)).getUTCDay()
  const length = new Date(Date.UTC(year, number, 0)).getUTCDate()
  return [
    ...Array<null>(blanks).fill(null),
    ...Array.from({ length }, (_, index) => `${month}-${String(index + 1).padStart(2, '0')}`),
  ]
}

/** Whether the clinic takes requests that day. Its other appointments are only known by the server */
export function isBookableDay(
  rules: BookingRules,
  date: string,
  durationMinutes: number,
  now: ClinicMoment
): boolean {
  return (
    getBookingDateProblem(rules, date, now) === null &&
    buildBookingSlots(rules, { date, durationMinutes, busy: [] }, now).some((slot) => slot.available)
  )
}

export function formatCalendarDate(date: string, locale: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(toIntlLocale(locale), { ...options, timeZone: 'UTC' }).format(
    new Date(`${date}T00:00:00Z`)
  )
}

export function getWeekdayNames(locale: string): string[] {
  const format = new Intl.DateTimeFormat(toIntlLocale(locale), { weekday: 'short', timeZone: 'UTC' })
  return Array.from({ length: 7 }, (_, index) => format.format(new Date(SUNDAY + index * DAY_MS)))
}
