import { clinicToday, parseLocalDate } from '@/lib/date-utils'
import type { PeriodRange } from './panel-period'

const DAY_MS = 86_400_000

/** "1–31 may 2026", in the language of the screen. */
export function formatPeriod(range: PeriodRange, locale: string, withYear = true): string {
  const from = parseLocalDate(range.from)
  const to = parseLocalDate(range.to)
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return ''
  const format: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: withYear ? 'numeric' : undefined }
  return new Intl.DateTimeFormat(locale, format).formatRange(from, to)
}

/** The other period of a comparison. Its year is only written when it is not the one on screen. */
export function formatComparedPeriod(other: PeriodRange, current: PeriodRange, locale: string): string {
  const isSameYear = [other.from, other.to].every((day) => day.slice(0, 4) === current.to.slice(0, 4))
  return formatPeriod(other, locale, !isSameYear)
}

/** Minutes as "2h 15m". With `short`, whole hours lose the "0m". */
export function formatDuration(minutes: number, short = false): string {
  const total = Math.max(0, Math.round(minutes))
  const hours = Math.floor(total / 60)
  const rest = total % 60
  if (hours === 0) return `${rest}m`
  return short && rest === 0 ? `${hours}h` : `${hours}h ${rest}m`
}

/** Fewer days leave out part of the week of the clinic, and one good day times 365 is no forecast. */
const MIN_DAYS_FOR_A_YEAR = 7

/**
 * Doing a service twice as often earns once more what it earned in the period.
 * The year takes that rhythm, counting only the days that already went by.
 */
export function gainFromDoubling(profitCents: number, range: PeriodRange, now: Date = clinicToday()) {
  const from = parseLocalDate(range.from)
  const end = parseLocalDate(range.to)
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const until = end > today && from <= today ? today : end
  const days = Math.max(1, Math.round((until.getTime() - from.getTime()) / DAY_MS) + 1)

  return {
    periodCents: profitCents,
    yearCents: days < MIN_DAYS_FOR_A_YEAR ? null : Math.round((profitCents * 365) / days),
  }
}
