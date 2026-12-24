import type { Treatment } from '@/hooks/use-treatments'
import { minutesToTime, timeToMinutes } from '@/lib/calendar/clinic-time'
import { findAllConflictsForDate, holdsSlot } from '@/lib/calendar/conflict-detection'

export const APPOINTMENT_STATUSES = ['pending', 'completed', 'cancelled', 'refunded'] as const

export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number]

export interface CalendarAppointment {
  id: string
  /** HH:MM, or empty when it has no hour */
  time: string
  minutes: number
  /** Empty when the patient or the service no longer exists */
  patientName: string
  shortName: string
  serviceName: string
  priceCents: number
  status: AppointmentStatus
  /** Still to be attended, from today on */
  isUpcoming: boolean
  /** Nobody else fits in its time */
  takesTime: boolean
  hasOverlap: boolean
}

export interface CalendarDay {
  /** YYYY-MM-DD */
  date: string
  isToday: boolean
  /** Null while they are on their way: a day that is loading is not a free day */
  appointments: CalendarAppointment[] | null
}

function getStatus({ status, is_refunded }: Treatment): AppointmentStatus {
  if (is_refunded) return 'refunded'
  // Whatever is neither open nor done did not take place, like a patient who did not show up
  return status === 'pending' || status === 'completed' ? status : 'cancelled'
}

function toAppointment(treatment: Treatment, today: string, hasOverlap: boolean): CalendarAppointment {
  const { patient, service } = treatment
  const firstName = patient?.first_name ?? ''
  // Who books online with a single word has no last name
  const lastName = patient?.last_name?.trim() ?? ''
  const status = getStatus(treatment)

  return {
    id: treatment.id,
    time: treatment.treatment_time?.slice(0, 5) ?? '',
    minutes: treatment.minutes,
    patientName: `${firstName} ${lastName}`.trim(),
    shortName: lastName ? `${firstName} ${lastName.charAt(0)}.` : firstName,
    serviceName: service?.name ?? '',
    priceCents: treatment.price_cents,
    status,
    isUpcoming: status === 'pending' && treatment.treatment_date >= today,
    takesTime: holdsSlot(treatment, today),
    hasOverlap,
  }
}

/** The appointments of one day, the ones without an hour first */
export function toCalendarDay(date: string, treatments: Treatment[] | null, today: string): CalendarDay {
  const day = { date, isToday: date === today }
  if (!treatments) return { ...day, appointments: null }

  const ofDay = treatments.filter((treatment) => treatment.treatment_date === date)
  const overlaps = findAllConflictsForDate(
    ofDay
      .filter((treatment) => holdsSlot(treatment, today))
      .map(({ id, treatment_date, treatment_time, minutes }) => ({
        id,
        treatment_date,
        treatment_time: treatment_time ?? null,
        duration_minutes: minutes,
      })),
    date
  )

  return {
    ...day,
    appointments: ofDay
      .map((treatment) => toAppointment(treatment, today, overlaps.has(treatment.id)))
      .sort((a, b) => a.time.localeCompare(b.time)),
  }
}

export function hasOverlaps(day: CalendarDay): boolean {
  return day.appointments?.some((appointment) => appointment.hasOverlap) ?? false
}

const SLOT_MINUTES = 30
const USUAL_FIRST_SLOT = 8 * 60
const USUAL_LAST_SLOT = 19 * 60 + 30

export interface DaySlot {
  /** HH:MM */
  time: string
  /** The ones that start in this half hour */
  appointments: CalendarAppointment[]
  /** HH:MM when the ones that started before end, or empty when nobody is there */
  busyUntil: string
}

/** Half hours from 8:00 to 19:30, and as far as needed for nobody to be left out */
export function toDaySchedule(appointments: CalendarAppointment[]) {
  const untimed: CalendarAppointment[] = []
  const bySlot = new Map<number, CalendarAppointment[]>()
  const taken: { start: number; end: number }[] = []

  for (const appointment of appointments) {
    const start = timeToMinutes(appointment.time)
    if (start === null) {
      untimed.push(appointment)
      continue
    }
    const slot = start - (start % SLOT_MINUTES)
    bySlot.set(slot, [...(bySlot.get(slot) ?? []), appointment])
    if (appointment.takesTime) taken.push({ start, end: start + appointment.minutes })
  }

  const busySlots = Array.from(bySlot.keys())
  const first = Math.min(USUAL_FIRST_SLOT, ...busySlots)
  const last = Math.max(USUAL_LAST_SLOT, ...busySlots)
  const slots: DaySlot[] = []
  for (let slot = first; slot <= last; slot += SLOT_MINUTES) {
    const ends = taken.filter(({ start, end }) => start < slot && end > slot).map(({ end }) => end)
    slots.push({
      time: minutesToTime(slot),
      appointments: bySlot.get(slot) ?? [],
      busyUntil: ends.length > 0 ? minutesToTime(Math.max(...ends)) : '',
    })
  }

  return { untimed, slots }
}
