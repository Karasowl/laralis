import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { z } from 'zod'
import { resolveClinicContext } from '@/lib/clinic'
import { forbiddenIfMissingPermission, userHasPermission } from '@/lib/permissions'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { readJson } from '@/lib/validation'
import { checkScheduleConflicts } from '@/lib/calendar/server-conflicts'
import { onlineRequestId } from '@/lib/calendar/conflict-detection'
import { normalizeTime } from '@/lib/calendar/schedule'
import { sendAllTreatmentCreatedNotifications } from '@/lib/sms/service'
import { getConvexDocumentByLegacyId } from '@/lib/convex/server'
import { shouldReturnConvexData, shouldUseConvexOnlyWritePath } from '@/lib/data-backend'
import { confirmRequest, rejectRequest, requestNotFound } from '../answer'
import { checkRequest } from '../pending'
import { splitPatientName } from '../request-patient'

export const dynamic = 'force-dynamic'

const bookingActionSchema = z.object({
  clinic_id: z.string().uuid().optional(),
  action: z.enum(['confirm', 'reject']),
  rejection_reason: z.string().trim().max(500).optional().nullable(),
  /** The record that somebody chose for the appointment. Null is a new one */
  patient_id: z.string().min(1).nullable().optional(),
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

/** The request, when it belongs to that clinic */
async function findBooking(id: string, clinicId: string): Promise<Record<string, any> | null> {
  const booking = (await getConvexDocumentByLegacyId('public_bookings', id)) as Record<string, any> | null
  return booking?.clinic_id === clinicId ? booking : null
}

/** What has to be known before confirming it. Asked when somebody opens it, because it reads the whole schedule */
export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const ctx = await resolveClinicContext({
      requestedClinicId: request.nextUrl.searchParams.get('clinicId'),
      cookieStore: cookies(),
    })
    if ('error' in ctx) {
      return NextResponse.json({ error: ctx.error.message }, { status: ctx.error.status })
    }

    const { clinicId, userId } = ctx
    const forbidden = await forbiddenIfMissingPermission(userId, clinicId, 'treatments.create')
    if (forbidden) return forbidden

    const booking = shouldReturnConvexData('public_bookings') ? await findBooking(params.id, clinicId) : null
    if (!booking) return requestNotFound()
    const withContact = await userHasPermission(userId, clinicId, 'patients.view')
    return NextResponse.json({ data: await checkRequest(booking, clinicId, withContact) })
  } catch (error) {
    console.error('bookings.check error', error)
    return NextResponse.json({ error: 'Failed to check booking request' }, { status: 500 })
  }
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
    // Both answers ask for the same: whoever can say yes to a patient can also say no
    const forbidden = await forbiddenIfMissingPermission(userId, clinicId, 'treatments.create')
    if (forbidden) return forbidden

    if (shouldUseConvexOnlyWritePath('public_bookings')) {
      const booking = await findBooking(params.id, clinicId)
      if (!booking) return requestNotFound()

      return parsed.data.action === 'confirm'
        ? await confirmRequest({ booking, clinicId, userId, patientId: parsed.data.patient_id })
        : await rejectRequest({ booking, clinicId, userId, rejectionReason: parsed.data.rejection_reason })
    }

    const { data: booking, error: bookingError } = await supabaseAdmin
      .from('public_bookings')
      .select('*')
      .eq('id', params.id)
      .single()

    if (bookingError || !booking || booking.clinic_id !== clinicId) return requestNotFound()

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
