import { NextResponse } from 'next/server'
import { buildCostSnapshot, loadTreatmentCosts } from '@/app/api/treatments/costs'
import { deriveTreatmentPaymentState } from '@/lib/calc/treatment-payment'
import { answerRequest } from '@/lib/calendar/answer-request'
import { appointmentIdOf, isRequestOver } from '@/lib/calendar/booking-request'
import type { ConflictDetail } from '@/lib/calendar/conflict-detection'
import { getRequestMinutes, getRequestPriceCents, normalizeTime } from '@/lib/calendar/schedule'
import { findBlockingAppointments, wasSlotTakenFirst } from '@/lib/calendar/server-conflicts'
import { getConvexDocumentByLegacyId, listConvexDocumentsByClinic } from '@/lib/convex/server'
import { scheduleReminders } from '@/lib/notifications/schedule-reminders'
import { applyRowOperations } from '@/lib/snapshots/row-batch'
import { findRequestPatient } from './request-patient'

type Row = Record<string, any>

export function withoutConvexFields(row: Row): Row {
  const { _id, _creationTime, legacyId, legacyTable, convex_created_at, convex_updated_at, convex_snapshot_source, ...rest } = row
  return rest
}

export const requestNotFound = () => NextResponse.json({ error: 'Booking request not found' }, { status: 404 })

/** `booking_status` is the answer that it already has, so the screen can tell which */
const alreadyAnswered = (status: string | null) => status === null
  ? requestNotFound()
  : NextResponse.json(
      { error: 'already_answered', message: 'This booking request was already answered.', booking_status: status },
      { status: 409 }
    )

const timeTaken = (conflicts: ConflictDetail[]) => NextResponse.json(
  { error: 'appointment_conflict', message: 'This booking request conflicts with an existing appointment.', conflicts },
  { status: 409 }
)

/** Which record the appointment goes to is for a person to say. GET /api/bookings/[id] has the possible ones */
const patientChoiceNeeded = () => NextResponse.json(
  { error: 'patient_choice_needed', message: 'Choose one of the records that may be this patient, or a new one.' },
  { status: 409 }
)

const confirmedWith = (appointment: Row, userId: string, now: string) => ({
  status: 'confirmed' as const,
  patient_id: appointment.patient_id,
  treatment_id: appointment.id,
  confirmed_at: now,
  confirmed_by: userId,
  updated_at: now,
})

/**
 * The answer that it already has, or 'pending'. A late try of the form can bring back a request that was
 * confirmed. Its appointment is still there, and since then somebody may have moved it or charged it, so
 * only the request changes.
 */
async function readAnswer(booking: Row, clinicId: string, userId: string): Promise<string | null> {
  if (booking.status !== 'pending') return booking.status
  const appointment = (await getConvexDocumentByLegacyId('treatments', appointmentIdOf(booking))) as Row | null
  if (!appointment) return 'pending'

  const saved = await answerRequest(clinicId, booking.id, confirmedWith(appointment, userId, new Date().toISOString()))
  return saved.status
}

/**
 * Turns the request into an appointment, not charged yet, with the price that the patient saw and the
 * costs of today. Another request for the same hour does not stop it: the staff chooses.
 * is_paid is written here because Convex has no trigger for it.
 */
export async function confirmRequest({ booking, clinicId, userId, patientId }: {
  booking: Row
  clinicId: string
  userId: string
  /** The record that somebody chose, null for a new one, and undefined when nobody chose */
  patientId?: string | null
}) {
  const answer = await readAnswer(booking, clinicId, userId)
  if (answer !== 'pending') return alreadyAnswered(answer)
  if (isRequestOver(booking)) {
    return NextResponse.json(
      { error: 'booking_time_passed', message: 'The time of this booking request is already over.' },
      { status: 409 }
    )
  }

  const [service, publishedServices] = (await Promise.all([
    getConvexDocumentByLegacyId('services', String(booking.service_id)),
    listConvexDocumentsByClinic('public_booking_services', clinicId),
  ])) as [Row | null, Row[]]
  if (!service || service.clinic_id !== clinicId) {
    return NextResponse.json({ error: 'service_not_found', message: 'Booking service was not found' }, { status: 404 })
  }

  const serviceId = String(service.id ?? service.legacyId)
  const durationMinutes = getRequestMinutes(booking, { services: [service], publishedServices })
  const date = booking.requested_date
  const time = normalizeTime(booking.requested_time) || '12:00'
  const findConflicts = () => findBlockingAppointments({ clinicId, date, time, durationMinutes })
  const conflicts = await findConflicts()
  if (conflicts.length > 0) return timeTaken(conflicts)

  const now = new Date().toISOString()
  const [patient, costs] = await Promise.all([
    findRequestPatient({ booking, clinicId, choice: patientId, now }),
    loadTreatmentCosts(clinicId, serviceId),
  ])
  if (!patient) return patientChoiceNeeded()

  const priceCents = getRequestPriceCents(booking, service)
  const marginPct = Number(service.margin_pct ?? 0)
  const { pendingBalanceCents, isPaid } = deriveTreatmentPaymentState({ pendingBalanceCents: priceCents, status: 'scheduled' })
  const treatment = {
    id: appointmentIdOf(booking),
    clinic_id: clinicId,
    patient_id: patient.id,
    service_id: serviceId,
    treatment_date: date,
    treatment_time: time,
    duration_minutes: durationMinutes,
    minutes: durationMinutes,
    fixed_cost_per_minute_cents: costs.fixedPerMinuteCents,
    fixed_per_minute_cents: costs.fixedPerMinuteCents,
    variable_cost_cents: costs.variableCostCents,
    margin_pct: marginPct,
    price_cents: priceCents,
    amount_paid_cents: 0,
    pending_balance_cents: pendingBalanceCents,
    is_paid: isPaid,
    status: 'scheduled',
    notes: [booking.patient_notes, ...patient.contactNotes].filter(Boolean).join('\n') || null,
    snapshot_costs: {
      ...buildCostSnapshot({ costs, minutes: durationMinutes, marginPct, priceCents }),
      source: 'public_booking',
      public_booking_id: booking.id,
      service_name: service.name,
    },
    created_at: now,
    updated_at: now,
  }
  const changes = confirmedWith(treatment, userId, now)

  const saved = await answerRequest(clinicId, booking.id, changes, [
    ...(patient.record ? [patient.record] : []),
    { table: 'treatments', id: treatment.id, row: treatment },
  ])
  if (!saved.answered) {
    // Nobody answered it, but somebody deleted the record that it was going to
    return saved.status === 'pending' ? patientChoiceNeeded() : alreadyAnswered(saved.status)
  }

  // Somebody else may have saved the same time between the check above and this one. A new record stays,
  // because another request of the same person may be using it by now
  if (await wasSlotTakenFirst({ clinicId, date, ownId: treatment.id })) {
    await applyRowOperations([
      { op: 'delete', table: 'treatments', id: treatment.id },
      {
        op: 'patch',
        table: 'public_bookings',
        id: booking.id,
        changes: {
          status: 'pending', patient_id: booking.patient_id ?? null, treatment_id: null,
          confirmed_at: null, confirmed_by: null, updated_at: now,
        },
      },
    ])
    return timeTaken(await findConflicts())
  }

  await scheduleReminders(clinicId, [treatment])

  return NextResponse.json({
    data: { ...withoutConvexFields(booking), ...changes },
    treatment,
    patient_id: patient.id,
  })
}

/** Lets go of the hour. The patient gets no message: the clinic answers them on its own */
export async function rejectRequest({ booking, clinicId, userId, rejectionReason }: {
  booking: Row
  clinicId: string
  userId: string
  rejectionReason?: string | null
}) {
  const answer = await readAnswer(booking, clinicId, userId)
  if (answer !== 'pending') return alreadyAnswered(answer)

  const changes = {
    status: 'rejected' as const,
    rejection_reason: rejectionReason || null,
    updated_at: new Date().toISOString(),
  }
  const saved = await answerRequest(clinicId, booking.id, changes)
  if (!saved.answered) return alreadyAnswered(saved.status)

  return NextResponse.json({ data: { ...withoutConvexFields(booking), ...changes } })
}
