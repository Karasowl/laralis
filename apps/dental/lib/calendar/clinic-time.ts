/**
 * Clinic clock. The server runs in UTC and the clinics are in Mexico, so from 18:00 on
 * the server already lives in the next day. Every "what day is it" question about a
 * clinic goes through here. Pure functions, times are minutes since midnight.
 */

export const CLINIC_TIME_ZONE = 'America/Mexico_City'

export interface ClinicMoment {
  /** YYYY-MM-DD */
  date: string
  /** Minutes since midnight */
  minutes: number
}

const momentFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: CLINIC_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const

const DAY_MS = 24 * 60 * 60 * 1000

export function getClinicNow(now: Date = new Date()): ClinicMoment {
  const parts = Object.fromEntries(
    momentFormatter.formatToParts(now).map((part) => [part.type, part.value])
  )
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
  }
}

export function getClinicToday(now: Date = new Date()): string {
  return getClinicNow(now).date
}

/** 'HH:MM' or 'HH:MM:SS' to minutes since midnight, or null when it is not a real time */
export function timeToMinutes(value: unknown): number | null {
  const match = typeof value === 'string' ? value.match(/^(\d{2}):(\d{2})(?::\d{2})?$/) : null
  if (!match) return null
  const hours = Number(match[1])
  const minutes = Number(match[2])
  if (hours > 23 || minutes > 59) return null
  return hours * 60 + minutes
}

/** Minutes since midnight to 'HH:MM'. What goes past midnight is an hour of the next day */
export function minutesToTime(minutes: number): string {
  const hours = Math.floor(minutes / 60) % 24
  return `${String(hours).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}

function toUtcDay(date: string): number {
  const [year, month, day] = date.split('-').map(Number)
  return Date.UTC(year, month - 1, day)
}

// A slip on the keyboard turns 2026 into 0026 or 0202
const EARLIEST_DATE = '1900-01-01'
const LATEST_DATE = '2100-12-31'

/** True only for days that exist, in a year somebody can mean: rejects 2026-13-45, 2026-02-30 and 0026-12-23 */
export function isCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  if (value < EARLIEST_DATE || value > LATEST_DATE) return false
  const time = toUtcDay(value)
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value
}

export function addCalendarDays(date: string, days: number): string {
  return new Date(toUtcDay(date) + days * DAY_MS).toISOString().slice(0, 10)
}

export function getWeekday(date: string): (typeof WEEKDAYS)[number] {
  return WEEKDAYS[new Date(toUtcDay(date)).getUTCDay()]
}

/** Minutes from one clinic moment to another. Negative when the second one is earlier */
export function minutesUntil(from: ClinicMoment, to: ClinicMoment): number {
  return Math.round((toUtcDay(to.date) - toUtcDay(from.date)) / 60000) + to.minutes - from.minutes
}

/** The instant when the clock of the clinic shows that moment, wherever the server is */
export function clinicMomentToDate(moment: ClinicMoment): Date {
  const asUtc = toUtcDay(moment.date) + moment.minutes * 60000
  return new Date(asUtc + minutesUntil(getClinicNow(new Date(asUtc)), moment) * 60000)
}
