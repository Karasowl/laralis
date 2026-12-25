import type { Treatment } from '@/hooks/use-treatments'
import { getOwedCents } from '@/lib/calc/treatment-payment'
import { minutesToTime, timeToMinutes } from '@/lib/calendar/clinic-time'
import { findAllConflictsForDate, holdsSlot } from '@/lib/calendar/conflict-detection'
import type { PendingRequest } from '@/lib/calendar/pending-request'
import { getShownStatus } from '../treatment-status'

export const APPOINTMENT_STATUSES = ['pending', 'completed', 'cancelled', 'refunded'] as const

export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number]

/** A request from the public page has its place among the appointments, and is not one until the clinic says yes */
export type CalendarStatus = AppointmentStatus | 'request'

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
  /** What is left to pay: `doneCents` once it is done, `bookedCents` while it is still an appointment */
  owed: ReturnType<typeof getOwedCents>
  status: CalendarStatus
  /** Still to be attended, from today on */
  isUpcoming: boolean
  /** Its day already passed and nobody said whether it was done */
  isUnclosed: boolean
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

export const isRequest = ({ status }: CalendarAppointment) => status === 'request'

function getStatus({ status, is_refunded }: Treatment): AppointmentStatus {
  return is_refunded ? 'refunded' : getShownStatus(status)
}

const toNames = (firstName: string, lastName: string) => ({
  patientName: `${firstName} ${lastName}`.trim(),
  shortName: lastName ? `${firstName} ${lastName.charAt(0)}.` : firstName,
})

function toAppointment(treatment: Treatment, today: string, hasOverlap: boolean): CalendarAppointment {
  const { patient, service } = treatment
  const status = getStatus(treatment)

  return {
    id: treatment.id,
    time: treatment.treatment_time?.slice(0, 5) ?? '',
    minutes: treatment.minutes,
    // Who books online with a single word has no last name
    ...toNames(patient?.first_name ?? '', patient?.last_name?.trim() ?? ''),
    serviceName: service?.name ?? '',
    priceCents: treatment.price_cents,
    owed: getOwedCents(treatment),
    status,
    isUpcoming: status === 'pending' && treatment.treatment_date >= today,
    isUnclosed: status === 'pending' && treatment.treatment_date < today,
    takesTime: holdsSlot(treatment, today),
    hasOverlap,
  }
}

export function fromRequest(request: PendingRequest, hasOverlap = false): CalendarAppointment {
  const [firstName, ...otherNames] = request.patient_name.trim().split(/\s+/)

  return {
    id: request.id,
    time: request.requested_time,
    minutes: request.minutes,
    ...toNames(firstName, otherNames.join(' ')),
    serviceName: request.service_name ?? '',
    priceCents: request.price_cents,
    owed: { doneCents: 0, bookedCents: 0 },
    status: 'request',
    isUpcoming: false,
    isUnclosed: false,
    takesTime: !request.is_over,
    hasOverlap,
  }
}

/** The appointments of one day and the requests that wait for an answer, the ones without an hour first */
export function toCalendarDay(
  date: string,
  treatments: Treatment[] | null,
  today: string,
  requests: PendingRequest[] = []
): CalendarDay {
  const day = { date, isToday: date === today }
  if (!treatments) return { ...day, appointments: null }

  const ofDay = treatments.filter((treatment) => treatment.treatment_date === date)
  const asked = requests.filter((request) => request.requested_date === date)
  const overlaps = findAllConflictsForDate(
    [
      ...ofDay
        .filter((treatment) => holdsSlot(treatment, today))
        .map(({ id, treatment_time, minutes }) => ({ id, treatment_time: treatment_time ?? null, duration_minutes: minutes })),
      ...asked
        .filter((request) => !request.is_over)
        .map(({ id, requested_time, minutes }) => ({ id, treatment_time: requested_time, duration_minutes: minutes })),
    ].map((appointment) => ({ ...appointment, treatment_date: date })),
    date
  )

  return {
    ...day,
    appointments: [
      ...ofDay.map((treatment) => toAppointment(treatment, today, overlaps.has(treatment.id))),
      ...asked.map((request) => fromRequest(request, overlaps.has(request.id))),
    ].sort((a, b) => a.time.localeCompare(b.time)),
  }
}

export function hasOverlaps(day: CalendarDay): boolean {
  return day.appointments?.some((appointment) => appointment.hasOverlap) ?? false
}

/**
 * The ones that fit in a cell, in the order of the clock. When not all of them do, a request goes
 * before an appointment: somebody is waiting for an answer.
 */
export function pickShown(appointments: CalendarAppointment[], room: number): CalendarAppointment[] {
  const byNeed = [...appointments.filter(isRequest), ...appointments.filter((appointment) => !isRequest(appointment))]
  const picked = new Set(byNeed.slice(0, room))
  return appointments.filter((appointment) => picked.has(appointment))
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
