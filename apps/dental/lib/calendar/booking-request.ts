import { idFromRequest } from '@/lib/patients/request-id'
import { getClinicNow, minutesUntil, timeToMinutes, type ClinicMoment } from './clinic-time'

interface RequestedTime {
  service_id: string
  requested_date: string
  requested_time: string
}

/** Another time is another request: the clinic never confirms an hour after reading a different one */
export function bookingIdFor(clinicId: string, requestId: string | undefined, asked: RequestedTime): string {
  return idFromRequest(clinicId, requestId, asked.service_id, asked.requested_date, asked.requested_time)
}

/** Whether that request was sent by this same form of the public page, for whatever time */
export function cameFromForm(booking: Record<string, any>, requestId: string | undefined): boolean {
  return booking.id === bookingIdFor(booking.clinic_id, requestId, booking as RequestedTime)
}

/** Its appointment takes the id from the request, so confirming it twice never makes two */
export const appointmentIdOf = (booking: Record<string, any>): string => idFromRequest(booking.clinic_id, booking.id, 'treatment')

/** Its hour already started. It can not become an appointment any more, so it holds no hour either */
export function isRequestOver(booking: Record<string, any>, now: ClinicMoment = getClinicNow()): boolean {
  return minutesUntil(now, { date: booking.requested_date, minutes: timeToMinutes(booking.requested_time) ?? 0 }) < 0
}
