import { listConvexDocumentsByClinic } from '@/lib/convex/server'
import { cameFromForm, isRequestOver } from './booking-request'
import { addCalendarDays, getClinicNow, isCalendarDate, type ClinicMoment } from './clinic-time'
import { onlineRequestId, type Appointment } from './conflict-detection'

export type ScheduleRow = Record<string, any>

/** Everything that says who comes and when. One read serves for as many days as somebody asks about */
export interface ScheduleRows {
  treatments: ScheduleRow[]
  bookings: ScheduleRow[]
  /** Empty when nobody is going to read who the appointment is for */
  patients: ScheduleRow[]
  services: ScheduleRow[]
  publishedServices: ScheduleRow[]
}

const HOLDS_ITS_HOUR = ['pending', 'scheduled', 'in_progress']

export function normalizeTime(value: unknown) {
  return typeof value === 'string' ? value.slice(0, 5) : null
}

export const findById = (rows: ScheduleRow[], id: unknown): ScheduleRow | undefined =>
  id == null ? undefined : rows.find((row) => [row.id, row.legacyId].some((own) => own != null && String(own) === String(id)))

/** What the public page told the patient that it lasts */
export function getRequestMinutes(
  booking: ScheduleRow,
  { services, publishedServices }: Pick<ScheduleRows, 'services' | 'publishedServices'>
): number {
  const published = publishedServices.find((row) => String(row.service_id) === String(booking.service_id))
  return Number(published?.custom_duration_minutes || findById(services, booking.service_id)?.est_minutes || 30)
}

/** What it told them that it costs. A request from before that was saved goes with the price of today */
export const getRequestPriceCents = (booking: ScheduleRow, service: ScheduleRow | null | undefined): number =>
  Number(booking.quoted_price_cents ?? service?.price_cents ?? 0)

/**
 * The price that a request saves: the one on the page. When it is sent again the page may have another
 * one by then, and the patient gets the lowest of the two.
 */
export function getQuotedPriceCents(service: ScheduleRow, sentBefore?: ScheduleRow): number | null {
  const shown = [sentBefore?.quoted_price_cents, service.price_cents].filter((price) => price != null)
  return shown.length > 0 ? Math.min(...shown) : null
}

export async function readScheduleRows(clinicId: string, { withPatients = true } = {}): Promise<ScheduleRows> {
  const [treatments, bookings, patients, services, publishedServices] = (await Promise.all([
    listConvexDocumentsByClinic('treatments', clinicId),
    listConvexDocumentsByClinic('public_bookings', clinicId),
    withPatients ? listConvexDocumentsByClinic('patients', clinicId) : [],
    listConvexDocumentsByClinic('services', clinicId),
    listConvexDocumentsByClinic('public_booking_services', clinicId),
  ])) as ScheduleRow[][]
  return { treatments, bookings, patients, services, publishedServices }
}

function toAppointment(treatment: ScheduleRow, { patients, services }: ScheduleRows): Appointment {
  const patient = findById(patients, treatment.patient_id)
  return {
    id: String(treatment.id ?? treatment.legacyId),
    treatment_date: treatment.treatment_date,
    treatment_time: normalizeTime(treatment.treatment_time),
    duration_minutes: Number(treatment.duration_minutes || treatment.minutes || 30),
    patient_name: patient ? `${patient.first_name || ''} ${patient.last_name || ''}`.trim() || undefined : undefined,
    service_name: findById(services, treatment.service_id)?.name,
    created_order: Number(treatment._creationTime) || undefined,
  }
}

/**
 * Who has the hours of a day: the appointments that nobody attended, cancelled or refunded, and the
 * requests from the public page that nobody answered while their hour has not come. A request goes
 * with a prefix in its id, see onlineRequestId.
 *
 * The days before and after come too: an appointment that starts late ends on the next day.
 */
export function listAppointments(
  rows: ScheduleRows,
  date: string,
  /** `requestId` leaves out what that same form of the public page sent before */
  { requestId, now = getClinicNow() }: { requestId?: string; now?: ClinicMoment } = {}
): Appointment[] {
  const nearDays = isCalendarDate(date) ? [addCalendarDays(date, -1), date, addCalendarDays(date, 1)] : [date]

  const appointments = rows.treatments
    .filter(
      (treatment) =>
        nearDays.includes(treatment.treatment_date) &&
        normalizeTime(treatment.treatment_time) !== null &&
        !treatment.is_refunded &&
        HOLDS_ITS_HOUR.includes(String(treatment.status))
    )
    .map((treatment) => toAppointment(treatment, rows))

  const requests = rows.bookings
    .filter(
      (booking) =>
        nearDays.includes(booking.requested_date) &&
        ['pending', 'confirmed'].includes(String(booking.status)) &&
        booking.treatment_id == null &&
        !isRequestOver(booking, now) &&
        !cameFromForm(booking, requestId)
    )
    .map((booking) => ({
      id: onlineRequestId(booking.id ?? booking.legacyId),
      treatment_date: booking.requested_date,
      treatment_time: normalizeTime(booking.requested_time),
      duration_minutes: getRequestMinutes(booking, rows),
      patient_name: booking.patient_name,
      service_name: findById(rows.services, booking.service_id)?.name,
      created_order: Number(booking._creationTime) || undefined,
    }))

  return [...appointments, ...requests]
}
