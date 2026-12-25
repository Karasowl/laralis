/**
 * Services that lost pace inside a period. Both halves have the same number of days,
 * and each one counts by the days the clinic was open, so a weekend or the holidays do
 * not look like a fall.
 */
import { formatDateToISO, parseLocalDate } from '@/lib/date-utils'
import type { Period } from './period'

/** With fewer treatments in the first half, one patient more or less changes everything. */
const MIN_PREVIOUS_TREATMENTS = 3
/** A service done on Tuesdays and Fridays has one day less in one of the halves. */
const MIN_LOST_TREATMENTS = 2
const MIN_DECLINE = 0.25
/**
 * With few treatments the two halves differ by pure chance. The fall must be twice as
 * big as chance explains, or most months a steady clinic would get an alert.
 */
const MIN_TIMES_CHANCE = 2
/** A whole week without anyone is a vacation. Fewer days are days without patients. */
const VACATION_DAYS = 7

export interface ServicePace {
  service_id: string
  /** Treatments in the second half of the period. */
  frequency: number
  /** Change of the daily pace between the halves. -0.25 is 25% less. */
  decline_rate: number
}

/** The days (in order) that the clinic was open: its usual weekdays, without vacations. */
function findOpenDays(days: string[], workedDates: Set<string>): Set<string> {
  const weekdayOf = (date: string) => parseLocalDate(date).getDay()
  const usualWeekdays = new Set(Array.from(workedDates, weekdayOf))
  const open = new Set<string>()
  let withoutPatients: string[] = []
  for (const date of days) {
    if (!workedDates.has(date)) {
      withoutPatients.push(date)
      continue
    }
    if (withoutPatients.length < VACATION_DAYS) {
      withoutPatients.filter(day => usualWeekdays.has(weekdayOf(day))).forEach(day => open.add(day))
    }
    open.add(date)
    withoutPatients = []
  }
  return open
}

export function findDecliningServices(
  treatments: Array<{ service_id?: string | null; treatment_date?: string | null }>,
  period: Period
): ServicePace[] {
  const done = treatments
    .map(treatment => ({
      serviceId: treatment.service_id ? String(treatment.service_id) : '',
      date: String(treatment.treatment_date || '').slice(0, 10),
    }))
    .filter(treatment => treatment.date >= period.from && treatment.date <= period.to)
  const workedDates = new Set(done.map(treatment => treatment.date))
  // After the last patient every service stops the same: that is not one of them falling
  const lastWorked = Array.from(workedDates).sort().pop() ?? ''

  const days: string[] = []
  for (const day = parseLocalDate(period.from); formatDateToISO(day) <= lastWorked; day.setDate(day.getDate() + 1)) {
    days.push(formatDateToISO(day))
  }
  // With an odd number of days the one in the middle belongs to neither half
  const half = Math.floor(days.length / 2)
  if (half === 0) return []
  const firstEnd = days[half - 1]
  const secondStart = days[days.length - half]

  const openDays = findOpenDays(days, workedDates)
  const countOpen = (dates: string[]) => dates.filter(date => openDays.has(date)).length
  const firstDays = countOpen(days.slice(0, half))
  const secondDays = countOpen(days.slice(-half))
  if (firstDays === 0 || secondDays === 0) return []

  const byService = new Map<string, { previous: number; recent: number }>()
  for (const { serviceId, date } of done) {
    if (!serviceId) continue
    const counts = byService.get(serviceId) ?? { previous: 0, recent: 0 }
    if (date <= firstEnd) counts.previous += 1
    if (date >= secondStart) counts.recent += 1
    byService.set(serviceId, counts)
  }

  return Array.from(byService.entries())
    .map(([service_id, { previous, recent }]) => {
      const expected = previous * (secondDays / firstDays)
      return {
        service_id,
        frequency: recent,
        decline_rate: expected > 0 ? recent / expected - 1 : 0,
        previous,
        lost: expected - recent,
        chance: Math.sqrt(expected + recent),
      }
    })
    .filter(service => service.previous >= MIN_PREVIOUS_TREATMENTS
      && service.lost >= MIN_LOST_TREATMENTS
      && service.lost >= MIN_TIMES_CHANCE * service.chance
      && service.decline_rate <= -MIN_DECLINE)
    .sort((a, b) => a.decline_rate - b.decline_rate)
    .map(({ service_id, frequency, decline_rate }) => ({ service_id, frequency, decline_rate }))
}
