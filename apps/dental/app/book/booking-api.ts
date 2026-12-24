/** The three calls of the booking page. None of them throws, nor lets the words of the server through */

import { DEFAULT_SLOT_MINUTES, type BookingSlot } from '@/lib/calendar/booking-rules'
import type { PublicClinic } from './types'

interface Answer<T> {
  /** 0 when there was no answer at all */
  status: number
  data?: T
  error?: unknown
  code?: string
}

/** A connection that hangs never answers. After this it is dropped, and counts as one that is lost */
const LONGEST_WAIT_MS = 30_000

async function ask<T>(url: string, init?: RequestInit): Promise<Answer<T>> {
  const controller = new AbortController()
  const drop = () => controller.abort()
  const timer = setTimeout(drop, LONGEST_WAIT_MS)
  init?.signal?.addEventListener('abort', drop)
  try {
    const response = await fetch(url, { ...init, signal: controller.signal })
    const body = await response.json().catch(() => null)
    return controller.signal.aborted ? { status: 0 } : { ...body, status: response.status }
  } catch {
    return { status: 0 }
  } finally {
    clearTimeout(timer)
  }
}

export type ClinicProblem = 'not_found' | 'disabled' | 'failed'

export async function fetchClinic(
  slug: string,
  signal?: AbortSignal
): Promise<{ clinic: PublicClinic } | { problem: ClinicProblem }> {
  const { status, data } = await ask<PublicClinic>(`/api/public/clinic/${slug}`, { signal })
  if (data) {
    const services = data.services.map((service) => ({
      ...service,
      duration_minutes: service.duration_minutes || DEFAULT_SLOT_MINUTES,
    }))
    return { clinic: { ...data, services } }
  }
  if (status === 404) return { problem: 'not_found' }
  return { problem: status === 403 ? 'disabled' : 'failed' }
}

/** Free times of a day, or null when they could not be loaded */
export async function fetchTimes(
  { clinicId, serviceId, date, requestId }: { clinicId: string; serviceId: string; date: string; requestId?: string },
  signal?: AbortSignal
): Promise<string[] | null> {
  const query = new URLSearchParams({ clinic_id: clinicId, date, service_id: serviceId })
  if (requestId) query.set('request_id', requestId)
  const { data, code } = await ask<{ slots: BookingSlot[] }>(`/api/public/availability?${query}`, {
    signal,
    cache: 'no-store',
  })
  if (data) return data.slots.filter((slot) => slot.available).map((slot) => slot.time)
  // With a code the server did answer: the clinic does not take that day
  return code ? [] : null
}

export interface BookingRequest {
  /** The same every time one form is sent, so a second try finds what the first one saved */
  request_id?: string
  /** The last one counts, in whatever order they arrive */
  attempt: number
  clinic_id: string
  service_id: string
  patient_name: string
  patient_email: string | null
  patient_phone: string | null
  patient_notes: string | null
  requested_date: string
  requested_time: string
}

export interface BookingError {
  /** Translation key */
  message: string
  /** The rest of the request is fine, only the time has to change */
  needsAnotherTime?: boolean
}

const TIME_PROBLEMS: Record<string, string> = {
  slot_taken: 'booking.errors.slotTaken',
  past: 'booking.errors.timePast',
  too_soon: 'booking.errors.timeTooSoon',
  too_far: 'booking.errors.dateTooFar',
  closed: 'booking.errors.clinicClosed',
  invalid: 'booking.errors.timeInvalid',
}

export function describeBookingError({ status, code, error }: Omit<Answer<unknown>, 'data'>): BookingError {
  const timeProblem = code && TIME_PROBLEMS[code]
  if (timeProblem) return { message: timeProblem, needsAnotherTime: true }
  if (status === 0) return { message: 'booking.errors.offline' }
  if (status === 400) return { message: 'booking.errors.checkDetails' }
  if (status === 404) return { message: 'booking.errors.serviceUnavailable' }
  // The firewall answers 403 too, to a phone that sent too many. Only the route explains itself with a text
  if (status === 403 && typeof error === 'string') return { message: 'booking.errors.bookingDisabledDesc' }
  return { message: 'booking.errors.sendFailed' }
}

export async function sendBooking(request: BookingRequest): Promise<{ id: string } | { error: BookingError }> {
  const answer = await ask<{ id: string }>('/api/public/book', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  })
  return answer.data ? { id: answer.data.id } : { error: describeBookingError(answer) }
}
