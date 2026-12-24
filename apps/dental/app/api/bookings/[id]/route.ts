import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { z } from 'zod'
import { resolveClinicContext } from '@/lib/clinic'
import { forbiddenIfMissingPermission } from '@/lib/permissions'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { readJson } from '@/lib/validation'
import { buildCostSnapshot, loadTreatmentCosts } from '@/app/api/treatments/costs'
import { checkScheduleConflicts, wasSlotTakenFirst } from '@/lib/calendar/server-conflicts'
import { getClinicNow, getClinicToday, minutesUntil, timeToMinutes } from '@/lib/calendar/clinic-time'
import { onlineRequestId, type ConflictDetail } from '@/lib/calendar/conflict-detection'
import { deriveTreatmentPaymentState } from '@/lib/calc/treatment-payment'
import {
  answersTo,
  findPatientByContact,
  findPatientByName,
  getNewContact,
  normalizeEmail,
  sharesContact,
  type PatientContact,
} from '@/lib/patients/contact-match'
import { idFromRequest } from '@/lib/patients/request-id'
import { sendAllTreatmentCreatedNotifications } from '@/lib/sms/service'
import {
  deleteConvexDocumentByLegacyId,
  getConvexDocumentByLegacyId,
  listConvexDocumentsByClinic,
  patchConvexDocumentByLegacyId,
  upsertConvexDocumentByLegacyId,
} from '@/lib/convex/server'
import { shouldUseConvexOnlyWritePath } from '@/lib/data-backend'

export const dynamic = 'force-dynamic'

type ImportedRecord = Record<string, any>

function normalizeConvexRecord(row: ImportedRecord | null | undefined) {
  if (!row) return null
  const { _id, _creationTime, legacyId, legacyTable, convex_created_at, convex_updated_at, convex_snapshot_source, ...rest } = row
  return rest
}

const bookingActionSchema = z.object({
  clinic_id: z.string().uuid().optional(),
  action: z.enum(['confirm', 'reject']),
  rejection_reason: z.string().trim().max(500).optional().nullable(),
})

type MissingColumnError = {
  message?: string
}

function missingColumnFromError(error: MissingColumnError | null | undefined) {
  return error?.message?.match(/Could not find the '([^']+)' column/)?.[1] || null
}

async function insertOneTolerant(table: string, payload: Record<string, unknown>) {
  let row = { ...payload }
  let result = await (supabaseAdmin as any)
    .from(table)
    .insert(row)
    .select()
    .single()

  for (let attempt = 0; result.error && attempt < 8; attempt += 1) {
    const missingColumn = missingColumnFromError(result.error)
    if (!missingColumn || !(missingColumn in row)) break

    const { [missingColumn]: _removed, ...nextRow } = row
    row = nextRow
    result = await (supabaseAdmin as any)
      .from(table)
      .insert(row)
      .select()
      .single()
  }

  if (result.error || !result.data) {
    throw new Error(`Could not insert ${table}: ${result.error?.message || 'missing row'}`)
  }

  return result.data as any
}

function splitPatientName(patientName: string) {
  const parts = patientName.trim().split(/\s+/).filter(Boolean)
  return {
    firstName: parts[0] || '',
    lastName: parts.slice(1).join(' '),
  }
}

function normalizeTime(value: unknown) {
  return typeof value === 'string' ? value.slice(0, 5) : null
}

async function resolveBookingPatient(booking: any, clinicId: string) {
  if (booking.patient_id) return booking.patient_id as string

  if (booking.patient_email || booking.patient_phone) {
    let query = supabaseAdmin
      .from('patients')
      .select('id')
      .eq('clinic_id', clinicId)

    if (booking.patient_email) {
      query = query.eq('email', booking.patient_email)
    } else {
      query = query.eq('phone', booking.patient_phone)
    }

    const { data: existing, error } = await query.maybeSingle()
    if (error) throw error
    if (existing?.id) return existing.id as string
  }

  const { firstName, lastName } = splitPatientName(booking.patient_name)
  const patient = await insertOneTolerant('patients', {
    clinic_id: clinicId,
    first_name: firstName,
    last_name: lastName,
    email: booking.patient_email || null,
    phone: booking.patient_phone || null,
    notes: booking.patient_notes || null,
    first_visit_date: booking.requested_date,
    acquisition_date: booking.requested_date,
  })

  return patient.id as string
}

async function confirmBooking(params: {
  booking: any
  clinicId: string
  userId: string
}) {
  const { booking, clinicId, userId } = params
  if (booking.status !== 'pending') {
    return NextResponse.json({ error: 'Only pending booking requests can be confirmed' }, { status: 409 })
  }

  const { data: service, error: serviceError } = await supabaseAdmin
    .from('services')
    .select('id, name, est_minutes, price_cents, variable_cost_cents, margin_pct')
    .eq('clinic_id', clinicId)
    .eq('id', booking.service_id)
    .single()

  if (serviceError || !service?.id) {
    return NextResponse.json({ error: 'Booking service was not found' }, { status: 404 })
  }

  const durationMinutes = Number(service.est_minutes || 30)
  const priceCents = Number(service.price_cents || 0)
  const conflictResult = await checkScheduleConflicts({
    clinicId,
    date: booking.requested_date,
    time: normalizeTime(booking.requested_time) || '12:00',
    durationMinutes,
    excludeId: onlineRequestId(booking.id),
  })

  if (conflictResult.hasConflict) {
    return NextResponse.json(
      {
        error: 'appointment_conflict',
        message: 'This booking request conflicts with an existing appointment or booking request.',
        conflicts: conflictResult.conflicts,
      },
      { status: 409 }
    )
  }

  const patientId = await resolveBookingPatient(booking, clinicId)

  const treatment = await insertOneTolerant('treatments', {
    clinic_id: clinicId,
    patient_id: patientId,
    service_id: service.id,
    treatment_date: booking.requested_date,
    treatment_time: normalizeTime(booking.requested_time),
    duration_minutes: durationMinutes,
    minutes: durationMinutes,
    fixed_cost_per_minute_cents: 0,
    fixed_per_minute_cents: 0,
    variable_cost_cents: Number(service.variable_cost_cents || 0),
    margin_pct: Number(service.margin_pct || 60),
    price_cents: priceCents,
    amount_paid_cents: 0,
    pending_balance_cents: priceCents,
    status: 'scheduled',
    notes: booking.patient_notes || null,
    snapshot_costs: {
      source: 'public_booking',
      public_booking_id: booking.id,
      service_name: service.name,
    },
  })

  const { data: updatedBooking, error: updateError } = await supabaseAdmin
    .from('public_bookings')
    .update({
      status: 'confirmed',
      patient_id: patientId,
      treatment_id: treatment.id,
      confirmed_at: new Date().toISOString(),
      confirmed_by: userId,
      updated_at: new Date().toISOString(),
    })
    .eq('id', booking.id)
    .eq('clinic_id', clinicId)
    .select()
    .single()

  if (updateError || !updatedBooking) throw updateError

  // Notify the patient now, not when the request came in. The public booking
  // endpoint deliberately does not message the contact details it was handed
  // (they are unauthenticated input, see shouldDispatchToRequester in
  // app/api/public/book/route.ts), so confirmation is the first point where a
  // human has vetted the request. This also brings the flow in line with
  // POST /api/treatments, which already notifies on appointment creation while
  // confirming a public booking silently created one.
  let notificationSent = false
  try {
    const { data: clinic } = await supabaseAdmin
      .from('clinics')
      .select('name')
      .eq('id', clinicId)
      .single()

    const { data: patient } = await supabaseAdmin
      .from('patients')
      .select('first_name, last_name, phone')
      .eq('id', patientId)
      .single()

    if (clinic && patient?.phone) {
      const results = await sendAllTreatmentCreatedNotifications({
        clinicId,
        clinicName: clinic.name,
        patientName: `${patient.first_name} ${patient.last_name}`.trim(),
        patientPhone: patient.phone,
        patientId,
        treatmentId: treatment.id,
        serviceName: service.name,
        appointmentDate: booking.requested_date,
        appointmentTime: normalizeTime(booking.requested_time) || '12:00',
      })
      notificationSent = results.patient.success || results.staff.primary.success
    }
  } catch (notificationError) {
    // Best-effort: a failed notification must not roll back a confirmed appointment.
    console.warn('[bookings confirm] Failed to send notifications:', notificationError)
  }

  return NextResponse.json({
    data: updatedBooking,
    treatment,
    patient_id: patientId,
    notification_sent: notificationSent,
  })
}

async function rejectBooking(params: {
  booking: any
  clinicId: string
  rejectionReason?: string | null
}) {
  const { booking, clinicId, rejectionReason } = params
  if (booking.status !== 'pending') {
    return NextResponse.json({ error: 'Only pending booking requests can be rejected' }, { status: 409 })
  }

  const { data, error } = await supabaseAdmin
    .from('public_bookings')
    .update({
      status: 'rejected',
      rejection_reason: rejectionReason || null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', booking.id)
    .eq('clinic_id', clinicId)
    .select()
    .single()

  if (error || !data) throw error

  return NextResponse.json({ data })
}

const idOf = (row: ImportedRecord) => String(row.id ?? row.legacyId)

const contactOf = (booking: any): PatientContact => ({
  name: booking.patient_name,
  email: booking.patient_email,
  phone: booking.patient_phone,
})

/**
 * A daughter who asks with the email of her mother has a record without it, because the email of
 * two patients can not be the same. The request that made that record still has it.
 */
async function findPatientOfEarlierRequest(patients: ImportedRecord[], contact: PatientContact, clinicId: string) {
  const requests = (await listConvexDocumentsByClinic('public_bookings', clinicId)) as ImportedRecord[]
  const theirs = requests
    .filter((request) => request.status === 'confirmed' && sharesContact(contactOf(request), contact))
    .map((request) => request.patient_id)
  return findPatientByName(patients.filter((patient) => theirs.includes(idOf(patient))), contact.name)
}

/**
 * The patient of the request: the one it is linked to, else the one with that contact and
 * name, else a new one. The id of a new one comes from the request, so confirming it twice
 * does not make two.
 */
async function resolveBookingPatientInConvex(booking: any, clinicId: string, now: string) {
  const patients = (await listConvexDocumentsByClinic('patients', clinicId)) as ImportedRecord[]
  const contact = contactOf(booking)
  const newPatientId = idFromRequest(clinicId, booking.id, 'patient')

  const known =
    // Left halfway: the record is there, and somebody may have corrected it since
    patients.find((patient) => idOf(patient) === newPatientId) ??
    // The first version of the public page linked a request to anyone with that phone
    patients.find((patient) =>
      booking.patient_id && idOf(patient) === booking.patient_id && answersTo(patient, booking.patient_name)
    ) ??
    findPatientByContact(patients, contact) ??
    (await findPatientOfEarlierRequest(patients, contact, clinicId))

  // Two patients of a clinic can not have the same email
  const email = normalizeEmail(booking.patient_email)
  const isEmailTaken = patients.some((patient) => patient !== known && normalizeEmail(patient.email) === email)
  const { missing, notes: contactNotes } = getNewContact(known ?? {}, contact, isEmailTaken)
  if (known) {
    const patientId = idOf(known)
    if (Object.keys(missing).length > 0) {
      await patchConvexDocumentByLegacyId('patients', patientId, { ...missing, updated_at: now })
    }
    return { patientId, contactNotes }
  }

  const { firstName, lastName } = splitPatientName(booking.patient_name)
  await upsertConvexDocumentByLegacyId('patients', newPatientId, {
    id: newPatientId,
    clinic_id: clinicId,
    first_name: firstName,
    last_name: lastName,
    email: missing.email ?? null,
    phone: missing.phone ?? null,
    notes: booking.patient_notes || null,
    // They have not come yet. It is recorded when the appointment is completed
    first_visit_date: null,
    acquisition_date: getClinicToday(new Date(booking.created_at || now)),
    created_at: now,
    updated_at: now,
  })

  return { patientId: newPatientId, contactNotes }
}

/**
 * The appointment takes its id from the request: two people confirming it at once, or one
 * trying again after it was left halfway, write the same one.
 */
const appointmentIdOf = (booking: any, clinicId: string) => idFromRequest(clinicId, booking.id, 'treatment')

const getAppointmentOf = (booking: any, clinicId: string) =>
  getConvexDocumentByLegacyId('treatments', appointmentIdOf(booking, clinicId)) as Promise<ImportedRecord | null>

const timeTaken = (conflicts: ConflictDetail[]) => NextResponse.json(
  {
    error: 'appointment_conflict',
    message: 'This booking request conflicts with an existing appointment or booking request.',
    conflicts,
  },
  { status: 409 }
)

/** The last step, once the appointment is saved */
async function markAsConfirmed(booking: any, treatment: ImportedRecord, userId: string) {
  const now = new Date().toISOString()
  const patch = {
    status: 'confirmed',
    patient_id: treatment.patient_id,
    treatment_id: treatment.id,
    confirmed_at: now,
    confirmed_by: userId,
    updated_at: now,
  }
  await patchConvexDocumentByLegacyId('public_bookings', String(booking.id), patch)

  return NextResponse.json({
    data: { ...normalizeConvexRecord(booking), ...patch },
    treatment,
    patient_id: treatment.patient_id,
  })
}

/**
 * Convex-only port of confirmBooking: (1) read service, (2) conflict check,
 * (3) resolve/insert patient, (4) insert treatment, (5) update public_bookings.
 * Money stays in integer cents. is_paid is stamped here because Convex has no
 * calculate_treatment_is_paid trigger. The treatment keeps the costs of the day,
 * like one created from the treatments screen.
 */
async function confirmBookingInConvex(params: {
  booking: any
  clinicId: string
  userId: string
}) {
  const { booking, clinicId, userId } = params
  if (booking.status !== 'pending') {
    return NextResponse.json({ error: 'Only pending booking requests can be confirmed' }, { status: 409 })
  }

  // It was left halfway. Since then that appointment may have been moved, or something paid
  const saved = normalizeConvexRecord(await getAppointmentOf(booking, clinicId))
  if (saved) return markAsConfirmed(booking, saved, userId)

  const requestedMoment = {
    date: booking.requested_date,
    minutes: timeToMinutes(booking.requested_time) ?? 0,
  }
  if (minutesUntil(getClinicNow(), requestedMoment) < 0) {
    return NextResponse.json(
      { error: 'booking_time_passed', message: 'The time of this booking request is already over.' },
      { status: 409 }
    )
  }

  const [service, publishedServices] = await Promise.all([
    getConvexDocumentByLegacyId('services', String(booking.service_id)) as Promise<ImportedRecord | null>,
    listConvexDocumentsByClinic('public_booking_services', clinicId) as Promise<ImportedRecord[]>,
  ])
  if (!service || service.clinic_id !== clinicId) {
    return NextResponse.json({ error: 'Booking service was not found' }, { status: 404 })
  }
  const serviceId = String(service.id ?? service.legacyId)

  // The appointment lasts what the public page told the patient
  const published = publishedServices.find((row) => String(row.service_id) === serviceId)
  const durationMinutes = Number(published?.custom_duration_minutes || service.est_minutes || 30)
  const priceCents = Number(service.price_cents || 0)
  const marginPct = Number(service.margin_pct ?? 0)
  const treatmentId = appointmentIdOf(booking, clinicId)
  const findConflicts = async () => {
    const { conflicts } = await checkScheduleConflicts({
      clinicId,
      date: booking.requested_date,
      time: normalizeTime(booking.requested_time) || '12:00',
      durationMinutes,
      excludeId: onlineRequestId(booking.id),
    })
    return conflicts.filter(({ appointmentId }) => appointmentId !== treatmentId)
  }
  const conflicts = await findConflicts()
  if (conflicts.length > 0) return timeTaken(conflicts)

  const now = new Date().toISOString()
  const [{ patientId, contactNotes }, costs] = await Promise.all([
    resolveBookingPatientInConvex(booking, clinicId, now),
    loadTreatmentCosts(clinicId, serviceId),
  ])

  // is_paid follows the calculate_treatment_is_paid trigger: pending == priceCents
  // (>0 when priced) and status 'scheduled' => not paid.
  const { pendingBalanceCents, isPaid } = deriveTreatmentPaymentState({
    pendingBalanceCents: priceCents,
    status: 'scheduled',
  })
  const treatment = {
    id: treatmentId,
    clinic_id: clinicId,
    patient_id: patientId,
    service_id: serviceId,
    treatment_date: booking.requested_date,
    treatment_time: normalizeTime(booking.requested_time),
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
    notes: [booking.patient_notes, ...contactNotes].filter(Boolean).join('\n') || null,
    snapshot_costs: {
      ...buildCostSnapshot({ costs, minutes: durationMinutes, marginPct, priceCents }),
      source: 'public_booking',
      public_booking_id: booking.id,
      service_name: service.name,
    },
    created_at: now,
    updated_at: now,
  }
  await upsertConvexDocumentByLegacyId('treatments', treatmentId, treatment)

  // Somebody else may have saved the same time between the check above and this one
  if (await wasSlotTakenFirst({ clinicId, date: booking.requested_date, ownId: treatmentId })) {
    await deleteConvexDocumentByLegacyId('treatments', treatmentId)
    return timeTaken(await findConflicts())
  }

  return markAsConfirmed(booking, treatment, userId)
}

/**
 * Convex-only port of rejectBooking: single-table patch on public_bookings.
 */
async function rejectBookingInConvex(params: {
  booking: any
  clinicId: string
  rejectionReason?: string | null
}) {
  const { booking, clinicId, rejectionReason } = params
  if (booking.status !== 'pending') {
    return NextResponse.json({ error: 'Only pending booking requests can be rejected' }, { status: 409 })
  }
  if (await getAppointmentOf(booking, clinicId)) {
    return NextResponse.json({ error: 'This booking request already has its appointment' }, { status: 409 })
  }

  const patch = {
    status: 'rejected',
    rejection_reason: rejectionReason || null,
    updated_at: new Date().toISOString(),
  }
  await patchConvexDocumentByLegacyId('public_bookings', String(booking.id), patch)

  return NextResponse.json({ data: { ...normalizeConvexRecord(booking), ...patch } })
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const bodyResult = await readJson(request)
    if ('error' in bodyResult) {
      return bodyResult.error
    }

    const parsed = bookingActionSchema.safeParse(bodyResult.data)
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: 'Validation failed',
          message: parsed.error.errors.map((error) => `${error.path.join('.')}: ${error.message}`).join(', '),
        },
        { status: 400 }
      )
    }

    const cookieStore = cookies()
    const ctx = await resolveClinicContext({ requestedClinicId: parsed.data.clinic_id, cookieStore })
    if ('error' in ctx) {
      return NextResponse.json({ error: ctx.error.message }, { status: ctx.error.status })
    }

    const { clinicId, userId } = ctx
    const requiredPermission = parsed.data.action === 'confirm' ? 'treatments.create' : 'treatments.edit'
    const forbidden = await forbiddenIfMissingPermission(userId, clinicId, requiredPermission)
    if (forbidden) return forbidden

    if (shouldUseConvexOnlyWritePath('public_bookings')) {
      const convexBooking = (await getConvexDocumentByLegacyId('public_bookings', params.id)) as ImportedRecord | null
      if (!convexBooking || convexBooking.clinic_id !== clinicId) {
        return NextResponse.json({ error: 'Booking request not found' }, { status: 404 })
      }

      if (parsed.data.action === 'confirm') {
        return await confirmBookingInConvex({ booking: convexBooking, clinicId, userId })
      }

      return await rejectBookingInConvex({
        booking: convexBooking,
        clinicId,
        rejectionReason: parsed.data.rejection_reason,
      })
    }

    const { data: booking, error: bookingError } = await supabaseAdmin
      .from('public_bookings')
      .select('*')
      .eq('id', params.id)
      .single()

    if (bookingError || !booking) {
      return NextResponse.json({ error: 'Booking request not found' }, { status: 404 })
    }

    if (booking.clinic_id !== clinicId) {
      return NextResponse.json({ error: 'Booking request not found' }, { status: 404 })
    }

    if (parsed.data.action === 'confirm') {
      return await confirmBooking({ booking, clinicId, userId })
    }

    return await rejectBooking({
      booking,
      clinicId,
      rejectionReason: parsed.data.rejection_reason,
    })
  } catch (error) {
    console.error('bookings.patch error', error)
    return NextResponse.json({ error: 'Failed to update booking request' }, { status: 500 })
  }
}
