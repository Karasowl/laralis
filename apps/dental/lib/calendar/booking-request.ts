import { idFromRequest } from '@/lib/patients/request-id'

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
