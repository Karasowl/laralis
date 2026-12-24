import { supabaseAdmin } from '@/lib/supabaseAdmin'
import type { BusyRange } from './booking-rules'
import { cameFromForm } from './booking-request'
import { addCalendarDays, isCalendarDate, minutesUntil, timeToMinutes } from './clinic-time'
import {
  checkConflicts,
  isOnlineRequest,
  lostSlotRace,
  onlineRequestId,
  type Appointment,
  type ConflictDetail,
} from './conflict-detection'
import { listConvexDocumentsByClinic } from '@/lib/convex/server'
import { shouldReturnConvexData } from '@/lib/data-backend'

type ScheduleConflictParams = {
  clinicId: string
  date: string
  time: string
  durationMinutes: number
  excludeId?: string
}

type ExistingAppointmentParams = {
  clinicId: string
  date: string
  /** Skip the patients when nobody is going to read who the appointment is for */
  withPatients?: boolean
  /** Skip what this same form of the public page sent before */
  requestId?: string
}

type ConvexRow = Record<string, any>

const treatmentSelectWithDuration = `
  id,
  treatment_date,
  treatment_time,
  duration_minutes,
  patient:patients (first_name, last_name),
  service:services (name)
`

const treatmentSelectWithLegacyMinutes = `
  id,
  treatment_date,
  treatment_time,
  minutes,
  patient:patients (first_name, last_name),
  service:services (name)
`

function normalizeTime(value: unknown) {
  return typeof value === 'string' ? value.slice(0, 5) : null
}

function relatedService(row: any) {
  if (Array.isArray(row?.service)) return row.service[0]
  return row?.service
}

async function fetchTreatmentsForConflicts({ clinicId, date }: ExistingAppointmentParams) {
  const query = (select: string) => supabaseAdmin
    .from('treatments')
    .select(select)
    .eq('clinic_id', clinicId)
    .eq('treatment_date', date)
    .in('status', ['pending', 'scheduled', 'in_progress'])
    .not('treatment_time', 'is', null)

  const primary = await query(treatmentSelectWithDuration)

  if (!primary.error) return primary.data || []

  if (primary.error.code !== '42703') throw primary.error

  const legacy = await query(treatmentSelectWithLegacyMinutes)

  if (legacy.error) throw legacy.error

  return legacy.data || []
}

/**
 * Convex port of fetchExistingScheduleAppointments. Supabase is unreachable in
 * convex-only mode (DATA_READ_BACKEND=convex), so we read the same two sources —
 * treatments + public_bookings for the requested date — from Convex and rebuild the
 * Appointment[] the pure checkConflicts() consumes. The Supabase path resolves
 * patient/service via PostgREST joins; Convex returns flat rows, so we fetch
 * patients + services for the clinic and join in memory (keyed by id and legacyId).
 * Filters mirror the Supabase query:
 *  - treatments: status in (pending,scheduled,in_progress), treatment_time not null,
 *    and nobody asked for the money back
 *  - public_bookings: status in (pending,confirmed), treatment_id is null
 *    (id prefixed `public_booking:` so excludeId can drop it)
 * The days before and after come too: an appointment that starts late ends on the next day.
 * A booking lasts what the public page announced: the published duration of the
 * service when it has one, the usual one otherwise.
 */
async function fetchExistingScheduleAppointmentsFromConvex({
  clinicId,
  date,
  withPatients = true,
  requestId,
}: ExistingAppointmentParams): Promise<Appointment[]> {
  const [treatments, bookings, patients, services, publishedServices] = await Promise.all([
    listConvexDocumentsByClinic('treatments', clinicId) as Promise<ConvexRow[]>,
    listConvexDocumentsByClinic('public_bookings', clinicId) as Promise<ConvexRow[]>,
    (withPatients ? listConvexDocumentsByClinic('patients', clinicId) : []) as Promise<ConvexRow[]>,
    listConvexDocumentsByClinic('services', clinicId) as Promise<ConvexRow[]>,
    listConvexDocumentsByClinic('public_booking_services', clinicId) as Promise<ConvexRow[]>,
  ])

  const nearDays = isCalendarDate(date) ? [addCalendarDays(date, -1), date, addCalendarDays(date, 1)] : [date]
  const indexByIds = (rows: ConvexRow[]) =>
    new Map(
      rows.flatMap((row) =>
        [row.id, row.legacyId]
          .filter((id) => id != null)
          .map((id) => [String(id), row] as const)
      )
    )

  const patientsById = indexByIds(patients)
  const servicesById = indexByIds(services)
  const publishedMinutes = new Map(
    publishedServices.map((row) => [String(row.service_id), row.custom_duration_minutes] as const)
  )

  const treatmentAppointments: Appointment[] = treatments
    .filter(
      (t) =>
        nearDays.includes(t.treatment_date) &&
        normalizeTime(t.treatment_time) != null &&
        !t.is_refunded &&
        ['pending', 'scheduled', 'in_progress'].includes(String(t.status))
    )
    .map((t) => {
      const patient = t.patient_id ? patientsById.get(String(t.patient_id)) : null
      const service = t.service_id ? servicesById.get(String(t.service_id)) : null
      return {
        id: String(t.id ?? t.legacyId),
        treatment_date: t.treatment_date,
        treatment_time: normalizeTime(t.treatment_time),
        duration_minutes: Number(t.duration_minutes || t.minutes || 30),
        patient_name: patient
          ? `${patient.first_name || ''} ${patient.last_name || ''}`.trim() || undefined
          : undefined,
        service_name: service?.name,
        created_order: Number(t._creationTime) || undefined,
      }
    })

  const bookingAppointments: Appointment[] = bookings
    .filter(
      (b) =>
        nearDays.includes(b.requested_date) &&
        ['pending', 'confirmed'].includes(String(b.status)) &&
        (b.treatment_id === null || b.treatment_id === undefined) &&
        !cameFromForm(b, requestId)
    )
    .map((b) => {
      const service = b.service_id ? servicesById.get(String(b.service_id)) : null
      return {
        id: onlineRequestId(b.id ?? b.legacyId),
        treatment_date: b.requested_date,
        treatment_time: normalizeTime(b.requested_time),
        duration_minutes: Number(
          publishedMinutes.get(String(b.service_id)) || service?.est_minutes || 30
        ),
        patient_name: b.patient_name,
        service_name: service?.name,
        created_order: Number(b._creationTime) || undefined,
      }
    })

  return [...treatmentAppointments, ...bookingAppointments]
}

export async function fetchExistingScheduleAppointments({
  clinicId,
  date,
  withPatients,
  requestId,
}: ExistingAppointmentParams): Promise<Appointment[]> {
  if (shouldReturnConvexData('treatments')) {
    return fetchExistingScheduleAppointmentsFromConvex({ clinicId, date, withPatients, requestId })
  }

  const treatments = await fetchTreatmentsForConflicts({ clinicId, date })

  const { data: bookings, error: bookingError } = await supabaseAdmin
    .from('public_bookings')
    .select(`
      id,
      patient_name,
      requested_date,
      requested_time,
      service:services (name, est_minutes)
    `)
    .eq('clinic_id', clinicId)
    .eq('requested_date', date)
    .in('status', ['pending', 'confirmed'])
    .is('treatment_id', null)

  if (bookingError) throw bookingError

  const treatmentAppointments: Appointment[] = (treatments || []).map((t: any) => ({
    id: t.id,
    treatment_date: t.treatment_date,
    treatment_time: normalizeTime(t.treatment_time),
    duration_minutes: Number(t.duration_minutes || t.minutes || 30),
    patient_name: t.patient
      ? `${t.patient.first_name || ''} ${t.patient.last_name || ''}`.trim()
      : undefined,
    service_name: t.service?.name,
  }))

  const bookingAppointments: Appointment[] = (bookings || []).map((booking: any) => {
    const service = relatedService(booking)

    return {
      id: onlineRequestId(booking.id),
      treatment_date: booking.requested_date,
      treatment_time: normalizeTime(booking.requested_time),
      duration_minutes: Number(service?.est_minutes || 30),
      patient_name: booking.patient_name,
      service_name: service?.name,
    }
  })

  return [...treatmentAppointments, ...bookingAppointments]
}

export async function checkScheduleConflicts({
  clinicId,
  date,
  time,
  durationMinutes,
  excludeId,
}: ScheduleConflictParams) {
  const appointments = await fetchExistingScheduleAppointments({ clinicId, date })

  return checkConflicts(
    {
      date,
      time,
      duration_minutes: durationMinutes,
    },
    appointments,
    excludeId
  )
}

/**
 * Appointments that stop the staff from saving another one at that time. A request from
 * the public page is not one of them: it warns in the form, and the staff decides.
 */
export async function findBlockingAppointments(params: ScheduleConflictParams): Promise<ConflictDetail[]> {
  const { conflicts } = await checkScheduleConflicts(params)
  return conflicts.filter((conflict) => !isOnlineRequest(conflict.appointmentId))
}

/**
 * Two people can pass the check at the same moment and both save. Called right after
 * saving, tells whether an overlapping appointment got there first, so the caller can
 * take its own back.
 */
export async function wasSlotTakenFirst({
  clinicId,
  date,
  ownId,
}: ExistingAppointmentParams & { ownId: string }): Promise<boolean> {
  return lostSlotRace(
    await fetchExistingScheduleAppointments({ clinicId, date, withPatients: false }),
    ownId
  )
}

type BlockedSlot = { start_time?: string | null; end_time?: string | null }

async function fetchBlockedSlots({ clinicId, date }: ExistingAppointmentParams): Promise<BlockedSlot[]> {
  if (shouldReturnConvexData('treatments')) {
    const rows = (await listConvexDocumentsByClinic('booking_blocked_slots', clinicId)) as ConvexRow[]
    return rows.filter((row) => row.blocked_date === date)
  }

  const { data, error } = await supabaseAdmin
    .from('booking_blocked_slots')
    .select('start_time, end_time')
    .eq('clinic_id', clinicId)
    .eq('blocked_date', date)

  if (error) throw error
  return data || []
}

/** Everything that keeps the public page from offering a time: appointments, requests and blocked hours */
export async function fetchBusyRanges(params: ExistingAppointmentParams): Promise<BusyRange[]> {
  const [appointments, blockedSlots] = await Promise.all([
    fetchExistingScheduleAppointments({ ...params, withPatients: false }),
    fetchBlockedSlots(params),
  ])

  const taken = appointments.flatMap((appointment) => {
    const minutes = timeToMinutes(appointment.treatment_time)
    if (minutes === null) return []
    const start = minutesUntil({ date: params.date, minutes: 0 }, { date: appointment.treatment_date, minutes })
    return [{ start, end: start + appointment.duration_minutes }]
  })
  const blocked = blockedSlots.map((slot) => ({
    // No hours means the whole day
    start: timeToMinutes(slot.start_time) ?? 0,
    end: timeToMinutes(slot.end_time) ?? 24 * 60,
  }))

  return [...taken, ...blocked]
}
