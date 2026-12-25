/**
 * Rules of the public booking page. The list of times and the booking request share
 * them, so a time that was offered is never refused later. Pure functions.
 */

import {
  addCalendarDays,
  getWeekday,
  isCalendarDate,
  minutesToTime,
  minutesUntil,
  timeToMinutes,
  type ClinicMoment,
} from './clinic-time'

export interface BookingRules {
  max_advance_days?: number | null
  min_advance_hours?: number | null
  slot_duration_minutes?: number | null
  buffer_minutes?: number | null
  working_hours?: Record<string, { start: string; end: string } | null> | null
}

/** Taken stretch of the day, in minutes since midnight. The end is not included */
export interface BusyRange {
  start: number
  end: number
}

export interface BusyTimes {
  /** Appointments and requests, that need the minutes between one and the next */
  appointments: BusyRange[]
  /** What the clinic closed, that does not */
  blocked: BusyRange[]
}

export interface BookingSlot {
  time: string
  available: boolean
}

export type BookingTimeProblem = 'invalid' | 'past' | 'too_soon' | 'too_far' | 'closed'

export const DEFAULT_MIN_ADVANCE_HOURS = 2
export const DEFAULT_MAX_ADVANCE_DAYS = 30
export const DEFAULT_SLOT_MINUTES = 30
/** The public page offers a time this often, for whatever service */
const SLOT_STEP_MINUTES = 15

export function getMinAdvanceHours(rules: BookingRules): number {
  return rules.min_advance_hours ?? DEFAULT_MIN_ADVANCE_HOURS
}

export function getMaxAdvanceDays(rules: BookingRules): number {
  return rules.max_advance_days ?? DEFAULT_MAX_ADVANCE_DAYS
}

function getOpenHours(rules: BookingRules, date: string): BusyRange | null {
  const hours = rules.working_hours?.[getWeekday(date)]
  const start = timeToMinutes(hours?.start)
  const end = timeToMinutes(hours?.end)
  return start === null || end === null || end <= start ? null : { start, end }
}

function isTooSoon(rules: BookingRules, date: string, minutes: number, now: ClinicMoment): boolean {
  return minutesUntil(now, { date, minutes }) < getMinAdvanceHours(rules) * 60
}

const overlaps = (a: BusyRange, b: BusyRange) => a.start < b.end && b.start < a.end

export const getBufferMinutes = (rules: BookingRules) => Math.max(0, rules.buffer_minutes ?? 0)

/** Whether nobody has that time, with the minutes that the clinic wants between appointments */
export function isTimeFree(rules: BookingRules, wanted: BusyRange, { appointments, blocked }: BusyTimes): boolean {
  const buffer = getBufferMinutes(rules)
  const withBuffer = { start: wanted.start - buffer, end: wanted.end + buffer }
  return !appointments.some((range) => overlaps(withBuffer, range)) && !blocked.some((range) => overlaps(wanted, range))
}

/** Why a whole day can not be booked, or null when it can */
export function getBookingDateProblem(
  rules: BookingRules,
  date: string,
  now: ClinicMoment
): BookingTimeProblem | null {
  if (!isCalendarDate(date)) return 'invalid'
  if (date < now.date) return 'past'
  if (date > addCalendarDays(now.date, getMaxAdvanceDays(rules))) return 'too_far'
  return null
}

/** Why a time can not be booked, or null when it can. Other appointments are not its business */
export function getBookingTimeProblem(
  rules: BookingRules,
  { date, time, durationMinutes }: { date: string; time: string; durationMinutes: number },
  now: ClinicMoment
): BookingTimeProblem | null {
  const start = timeToMinutes(time)
  if (start === null) return 'invalid'

  const dateProblem = getBookingDateProblem(rules, date, now)
  if (dateProblem) return dateProblem
  if (minutesUntil(now, { date, minutes: start }) < 0) return 'past'
  if (isTooSoon(rules, date, start, now)) return 'too_soon'

  const open = getOpenHours(rules, date)
  if (!open || start < open.start || start + durationMinutes > open.end) return 'closed'
  return null
}

/** Every time of the day with whether it can still be booked. Empty when the clinic is closed */
export function buildBookingSlots(
  rules: BookingRules,
  { date, durationMinutes, busy }: { date: string; durationMinutes: number; busy?: BusyTimes },
  now: ClinicMoment
): BookingSlot[] {
  const open = getOpenHours(rules, date)
  if (!open || durationMinutes <= 0) return []

  const slots: BookingSlot[] = []
  for (let start = open.start; start + durationMinutes <= open.end; start += SLOT_STEP_MINUTES) {
    const isFree = !busy || isTimeFree(rules, { start, end: start + durationMinutes }, busy)
    slots.push({ time: minutesToTime(start), available: isFree && !isTooSoon(rules, date, start, now) })
  }
  return slots
}
