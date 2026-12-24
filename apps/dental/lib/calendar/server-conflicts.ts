import { supabaseAdmin } from '@/lib/supabaseAdmin'
import type { BusyTimes } from './booking-rules'
import { minutesUntil, timeToMinutes } from './clinic-time'
import {
  checkConflicts,
  isOnlineRequest,
  lostSlotRace,
  onlineRequestId,
  type Appointment,
  type ConflictDetail,
} from './conflict-detection'
import { listAppointments, normalizeTime, readScheduleRows } from './schedule'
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

export async function fetchExistingScheduleAppointments({
  clinicId,
  date,
  withPatients,
  requestId,
}: ExistingAppointmentParams): Promise<Appointment[]> {
  if (shouldReturnConvexData('treatments')) {
    return listAppointments(await readScheduleRows(clinicId, { withPatients }), date, { requestId })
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
 * take its own back. With `bufferMinutes` one that is too close counts too.
 */
export async function wasSlotTakenFirst({
  clinicId,
  date,
  ownId,
  bufferMinutes = 0,
}: ExistingAppointmentParams & { ownId: string; bufferMinutes?: number }): Promise<boolean> {
  const appointments = await fetchExistingScheduleAppointments({ clinicId, date, withPatients: false })
  // With those minutes at the end of each one, two that are closer than that overlap
  const withBuffer = appointments.map((appointment) => ({
    ...appointment,
    duration_minutes: appointment.duration_minutes + bufferMinutes,
  }))
  return lostSlotRace(withBuffer, ownId)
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

/** Everything that keeps the public page from offering a time */
export async function fetchBusyTimes(params: ExistingAppointmentParams): Promise<BusyTimes> {
  const [taken, blockedSlots] = await Promise.all([
    fetchExistingScheduleAppointments({ ...params, withPatients: false }),
    fetchBlockedSlots(params),
  ])

  const appointments = taken.flatMap((appointment) => {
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

  return { appointments, blocked }
}
