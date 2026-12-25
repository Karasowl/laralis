import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { z } from 'zod'
import { isConfirmationEnabled, sendBookingConfirmation } from '@/lib/email/service'
import { sendBookingReceivedSMS } from '@/lib/sms'
import { sendBookingReceivedWhatsApp } from '@/lib/whatsapp'
import { readJson } from '@/lib/validation'
import { getPushNotificationServiceForRequest } from '@/lib/notifications/qa'
import { shouldUseConvexOnlyWritePath } from '@/lib/data-backend'
import {
  deleteConvexDocumentByLegacyId,
  getConvexDocumentByLegacyId,
  listConvexDocumentsByClinic,
  upsertConvexDocumentByLegacyId,
  patchConvexDocumentByLegacyId,
} from '@/lib/convex/server'
import {
  getBookingTimeProblem,
  getBufferMinutes,
  getMaxAdvanceDays,
  getMinAdvanceHours,
  isTimeFree,
  type BookingTimeProblem,
} from '@/lib/calendar/booking-rules'
import { bookingIdFor } from '@/lib/calendar/booking-request'
import { getClinicNow, timeToMinutes } from '@/lib/calendar/clinic-time'
import { onlineRequestId } from '@/lib/calendar/conflict-detection'
import { getQuotedPriceCents } from '@/lib/calendar/schedule'
import { fetchBusyTimes, wasSlotTakenFirst } from '@/lib/calendar/server-conflicts'
import { findPatientByContact } from '@/lib/patients/contact-match'
import { isFullPhone } from '@/lib/patients/phone-numbers'
import {
  buildEmailRetryMetadata,
  isRetryableNotificationError,
  queueNotificationRetry,
} from '@/lib/notifications/retry-queue'
import { deletePending, findLaterTry, findSentByForm, keepLastTry, withRetry } from './form-tries'

// QA route contract: @qa-public-route public booking request intake.
export const dynamic = 'force-dynamic'

const bookingSchema = z.object({
  request_id: z.string().uuid().optional(), // One for each form the person opens
  attempt: z.number().int().positive().default(1), // How many times that form was sent
  clinic_id: z.string().uuid(),
  service_id: z.string().uuid(),
  patient_name: z.string().trim().min(2).max(255),
  patient_email: z.string().trim().email().optional().nullable(),
  patient_phone: z
    .string()
    .trim()
    .max(50)
    .refine(isFullPhone, 'Phone number is not valid')
    .optional()
    .nullable(),
  patient_notes: z.string().trim().max(1000).optional().nullable(),
  requested_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  requested_time: z.string().regex(/^\d{2}:\d{2}$/),
  utm_source: z.string().max(100).optional().nullable(),
  utm_medium: z.string().max(100).optional().nullable(),
  utm_campaign: z.string().max(100).optional().nullable()
})

const STAGE_SUPABASE_REF = 'kafbqdliromcveojtdar'

interface BookingConfig {
  enabled: boolean
  allow_new_patients: boolean
  require_phone: boolean
  require_notes: boolean
  max_advance_days: number
  min_advance_hours: number
  slot_duration_minutes: number
  working_hours: Record<string, { start: string; end: string } | null>
}

/** The booking page shows its own words for each code. These are for API readers */
function bookingTimeProblemMessage(problem: BookingTimeProblem, config: BookingConfig): string {
  switch (problem) {
    case 'past':
      return 'Cannot book appointments in the past'
    case 'too_soon':
      return `Please select a time at least ${getMinAdvanceHours(config)} hours in advance`
    case 'too_far':
      return `Cannot book more than ${getMaxAdvanceDays(config)} days in advance`
    case 'closed':
      return 'The clinic is closed at that time'
    default:
      return 'Invalid date or time'
  }
}

function slotTakenResponse(): NextResponse {
  return NextResponse.json(
    { error: 'This time slot is no longer available', code: 'slot_taken' },
    { status: 409 }
  )
}

async function findPatientInConvex(data: z.infer<typeof bookingSchema>): Promise<string | null> {
  const patients = (await listConvexDocumentsByClinic('patients', data.clinic_id)) as Array<Record<string, any>>
  return findPatientByContact(patients, {
    name: data.patient_name,
    email: data.patient_email,
    phone: data.patient_phone,
  })?.id ?? null
}

type NotificationChannel = 'email' | 'sms' | 'whatsapp' | 'push'
type QaNotificationMode = 'mock' | 'fail' | null

interface NotificationResult {
  channel: NotificationChannel
  attempted: boolean
  mocked: boolean
  success: boolean
  error?: string
}

function bookingSavedResponse(
  booking: Record<string, any>,
  serviceName: string,
  clinicName: string,
  notificationResults: NotificationResult[]
): NextResponse {
  return NextResponse.json({
    data: {
      id: booking.id,
      status: booking.status,
      requested_date: booking.requested_date,
      requested_time: booking.requested_time,
      service_name: serviceName,
      clinic_name: clinicName,
      notification_results: notificationResults
    },
    message: 'Booking request submitted successfully'
  }, { status: 201 })
}

function qaNotificationMode(request: NextRequest): QaNotificationMode {
  const mode = request.headers.get('x-laralis-qa-notifications')
  const isStage = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').includes(STAGE_SUPABASE_REF)
  if (!isStage) return null
  return mode === 'mock' || mode === 'fail' ? mode : null
}

/**
 * Whether the public booking endpoint may send messages to the contact details
 * supplied in the request body. Defaults to false: those details are attacker
 * controlled on an unauthenticated endpoint. Set
 * PUBLIC_BOOKING_DISPATCH_TO_REQUESTER=1 only if the abuse vector is mitigated
 * some other way (captcha, verified contact) and the immediate acknowledgement
 * is worth it.
 */
function shouldDispatchToRequester(): boolean {
  return process.env.PUBLIC_BOOKING_DISPATCH_TO_REQUESTER === '1'
}

/** Result row for a notification recorded but intentionally not dispatched. */
function deferredNotificationResult(channel: NotificationResult['channel']): NotificationResult {
  return {
    channel,
    attempted: false,
    mocked: false,
    success: false,
    error: 'deferred_until_confirmation',
  }
}

function isSmsBookingEnabled(notificationSettings: Record<string, any> | null): boolean {
  return notificationSettings?.sms?.enabled === true
}

function isWhatsAppBookingEnabled(notificationSettings: Record<string, any> | null): boolean {
  return notificationSettings?.whatsapp?.enabled === true
}

function bookingNotificationMessage(params: {
  clinicName: string
  patientName: string
  serviceName: string
  requestedDate: string
  requestedTime: string
}): string {
  return `Hola ${params.patientName}, recibimos tu solicitud de cita en ${params.clinicName}. Servicio: ${params.serviceName}. Fecha: ${params.requestedDate} ${params.requestedTime}.`
}

async function logBookingEmailNotification(params: {
  clinicId: string
  bookingId: string
  clinicName: string
  patientName: string
  patientEmail: string
  serviceName: string
  requestedDate: string
  requestedTime: string
  success: boolean
  mocked: boolean
  convexOnly: boolean
  messageId?: string
  error?: string
}): Promise<string | null> {
  const retryMetadata = buildEmailRetryMetadata({
    kind: 'booking_confirmation',
    data: {
      clinicId: params.clinicId,
      clinicName: params.clinicName,
      patientName: params.patientName,
      patientEmail: params.patientEmail,
      serviceName: params.serviceName,
      appointmentDate: params.requestedDate,
      appointmentTime: params.requestedTime,
      bookingId: params.bookingId,
    },
  }, {
    source: 'public_booking',
    public_booking_id: params.bookingId,
    mocked: params.mocked,
  })

  // Convex-only write path mirrors the Supabase email_notifications insert. id and
  // created_at/updated_at have Postgres defaults (gen_random_uuid()/now()) that Convex
  // does not provide, so stamp them explicitly. metadata is JSONB and is encoded by
  // prepareConvexRow inside upsertConvexDocumentByLegacyId.
  if (params.convexOnly) {
    const now = new Date().toISOString()
    const id = crypto.randomUUID()
    try {
      await upsertConvexDocumentByLegacyId('email_notifications', id, {
        id,
        clinic_id: params.clinicId,
        treatment_id: null,
        patient_id: null,
        notification_type: 'confirmation',
        recipient_email: params.patientEmail,
        recipient_name: params.patientName,
        subject: `Solicitud de Cita Recibida - ${params.serviceName}`,
        status: params.success ? 'sent' : 'failed',
        sent_at: params.success ? now : null,
        provider: 'resend',
        provider_message_id: params.messageId || null,
        error_message: params.error || null,
        metadata: retryMetadata,
        created_at: now,
        updated_at: now,
      })
    } catch (convexError) {
      console.error('Failed to log public booking email notification (convex):', convexError)
      return null
    }
    if (!params.success && isRetryableNotificationError(params.error)) {
      await queueNotificationRetry({
        clinicId: params.clinicId,
        channel: 'email',
        notificationId: id,
        provider: 'resend',
        reason: 'email_provider_failure',
        errorMessage: params.error || null,
        metadata: retryMetadata,
      })
    }
    return id
  }

  const { data, error } = await supabaseAdmin
    .from('email_notifications')
    .insert({
      clinic_id: params.clinicId,
      treatment_id: null,
      patient_id: null,
      notification_type: 'confirmation',
      recipient_email: params.patientEmail,
      recipient_name: params.patientName,
      subject: `Solicitud de Cita Recibida - ${params.serviceName}`,
      status: params.success ? 'sent' : 'failed',
      sent_at: params.success ? new Date().toISOString() : null,
      provider: 'resend',
      provider_message_id: params.messageId || null,
      error_message: params.error || null,
      metadata: retryMetadata,
    })
    .select('id')
    .single()

  if (error) {
    console.error('Failed to log public booking email notification:', error)
    return null
  }

  if (!params.success && data?.id && isRetryableNotificationError(params.error)) {
    await queueNotificationRetry({
      clinicId: params.clinicId,
      channel: 'email',
      notificationId: data.id,
      provider: 'resend',
      providerMessageId: params.messageId || null,
      reason: 'email_provider_failure',
      errorMessage: params.error || null,
      metadata: retryMetadata,
    })
  }

  return data?.id || null
}

async function recordMockSmsNotification(params: {
  clinicId: string
  bookingId: string
  patientName: string
  patientPhone: string
  message: string
  convexOnly: boolean
  success?: boolean
  error?: string
}): Promise<NotificationResult> {
  const success = params.success ?? true

  // Convex-only write path mirrors the Supabase sms_notifications insert. id and
  // created_at/updated_at have Postgres defaults that Convex lacks, so stamp them.
  if (params.convexOnly) {
    const now = new Date().toISOString()
    const id = crypto.randomUUID()
    let insertErrorMessage: string | undefined
    try {
      await upsertConvexDocumentByLegacyId('sms_notifications', id, {
        id,
        clinic_id: params.clinicId,
        treatment_id: null,
        patient_id: null,
        public_booking_id: params.bookingId,
        notification_type: 'booking_received',
        recipient_phone: params.patientPhone,
        recipient_name: params.patientName,
        message_content: params.message,
        status: success ? 'sent' : 'failed',
        sent_at: success ? now : null,
        error_message: params.error || null,
        provider: 'twilio',
        provider_message_id: success ? `qa-sms-${params.bookingId}` : null,
        cost_cents: 0,
        created_at: now,
        updated_at: now,
      })
    } catch (convexError) {
      insertErrorMessage = convexError instanceof Error ? convexError.message : 'Unknown convex error'
    }
    return {
      channel: 'sms',
      attempted: true,
      mocked: true,
      success: success && !insertErrorMessage,
      error: insertErrorMessage || params.error
    }
  }

  const { error: insertError } = await supabaseAdmin.from('sms_notifications').insert({
    clinic_id: params.clinicId,
    treatment_id: null,
    patient_id: null,
    public_booking_id: params.bookingId,
    notification_type: 'booking_received',
    recipient_phone: params.patientPhone,
    recipient_name: params.patientName,
    message_content: params.message,
    status: success ? 'sent' : 'failed',
    sent_at: success ? new Date().toISOString() : null,
    error_message: params.error || null,
    provider: 'twilio',
    provider_message_id: success ? `qa-sms-${params.bookingId}` : null,
    cost_cents: 0
  })

  return {
    channel: 'sms',
    attempted: true,
    mocked: true,
    success: success && !insertError,
    error: insertError?.message || params.error
  }
}

async function recordMockWhatsAppNotification(params: {
  clinicId: string
  bookingId: string
  patientName: string
  patientPhone: string
  message: string
  convexOnly: boolean
  success?: boolean
  error?: string
}): Promise<NotificationResult> {
  const success = params.success ?? true

  // Convex-only write path mirrors the Supabase whatsapp_notifications insert. id and
  // created_at/updated_at have Postgres defaults that Convex lacks, so stamp them.
  if (params.convexOnly) {
    const now = new Date().toISOString()
    const id = crypto.randomUUID()
    let insertErrorMessage: string | undefined
    try {
      await upsertConvexDocumentByLegacyId('whatsapp_notifications', id, {
        id,
        clinic_id: params.clinicId,
        treatment_id: null,
        patient_id: null,
        public_booking_id: params.bookingId,
        notification_type: 'booking_received',
        recipient_phone: params.patientPhone,
        recipient_name: params.patientName,
        message_content: params.message,
        template_id: null,
        status: success ? 'sent' : 'failed',
        sent_at: success ? now : null,
        error_message: params.error || null,
        provider: 'twilio',
        provider_message_id: success ? `qa-whatsapp-${params.bookingId}` : null,
        cost_cents: 0,
        created_at: now,
        updated_at: now,
      })
    } catch (convexError) {
      insertErrorMessage = convexError instanceof Error ? convexError.message : 'Unknown convex error'
    }
    return {
      channel: 'whatsapp',
      attempted: true,
      mocked: true,
      success: success && !insertErrorMessage,
      error: insertErrorMessage || params.error
    }
  }

  const { error: insertError } = await supabaseAdmin.from('whatsapp_notifications').insert({
    clinic_id: params.clinicId,
    treatment_id: null,
    patient_id: null,
    public_booking_id: params.bookingId,
    notification_type: 'booking_received',
    recipient_phone: params.patientPhone,
    recipient_name: params.patientName,
    message_content: params.message,
    template_id: null,
    status: success ? 'sent' : 'failed',
    sent_at: success ? new Date().toISOString() : null,
    error_message: params.error || null,
    provider: 'twilio',
    provider_message_id: success ? `qa-whatsapp-${params.bookingId}` : null,
    cost_cents: 0
  })

  return {
    channel: 'whatsapp',
    attempted: true,
    mocked: true,
    success: success && !insertError,
    error: insertError?.message || params.error
  }
}

/**
 * POST /api/public/book
 * Public endpoint - No authentication required
 * Creates a new booking request
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const bodyResult = await readJson(request)
    if ('error' in bodyResult) {
      return bodyResult.error
    }
    const body = bodyResult.data

    // Validate input
    const validation = bookingSchema.safeParse(body)
    if (!validation.success) {
      return NextResponse.json(
        {
          error: 'Validation failed',
          message: validation.error.errors.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')
        },
        { status: 400 }
      )
    }

    const data = validation.data
    const qaNotifications = qaNotificationMode(request)
    const mockNotifications = qaNotifications === 'mock'
    const forceFailedNotifications = qaNotifications === 'fail'

    // Convex-only write path (DATA_WRITE_MODE_PUBLIC_BOOKINGS=convex). When true,
    // supabaseAdmin.from()/.rpc() throw (Supabase unreachable), so every read and write
    // below routes through the Convex helpers instead. Flag-gated, default Supabase.
    const useConvexOnly = shouldUseConvexOnlyWritePath('public_bookings')

    // Get clinic config
    let clinic: { id: string; name: string; booking_config: any; notification_settings: any } | null
    if (useConvexOnly) {
      const clinicRow = (await getConvexDocumentByLegacyId('clinics', data.clinic_id)) as
        | Record<string, any>
        | null
      clinic = clinicRow && clinicRow.is_active !== false
        ? {
            id: clinicRow.id,
            name: clinicRow.name,
            booking_config: clinicRow.booking_config,
            notification_settings: clinicRow.notification_settings,
          }
        : null
    } else {
      const { data: clinicData, error: clinicError } = await supabaseAdmin
        .from('clinics')
        .select('id, name, booking_config, notification_settings')
        .eq('id', data.clinic_id)
        .single()
      clinic = clinicError ? null : clinicData
    }

    if (!clinic) {
      return NextResponse.json(
        { error: 'Clinic not found' },
        { status: 404 }
      )
    }

    const config = clinic.booking_config as BookingConfig
    if (!config?.enabled) {
      return NextResponse.json(
        { error: 'Online booking is not enabled for this clinic' },
        { status: 403 }
      )
    }

    // Check required fields based on config
    if (config.require_phone && !data.patient_phone) {
      return NextResponse.json(
        { error: 'Phone number is required' },
        { status: 400 }
      )
    }
    // Without any of them the clinic would have no way to answer
    if (!data.patient_phone && !data.patient_email) {
      return NextResponse.json(
        { error: 'A phone number or an email is required' },
        { status: 400 }
      )
    }

    if (config.require_notes && !data.patient_notes) {
      return NextResponse.json(
        { error: 'Notes are required' },
        { status: 400 }
      )
    }

    // Verify service exists and is bookable
    let publishedService: { service_id: string; custom_duration_minutes: number | null } | null
    if (useConvexOnly) {
      try {
        const rows = (await listConvexDocumentsByClinic(
          'public_booking_services',
          data.clinic_id
        )) as Array<Record<string, any>>
        const match = rows.find(
          (row) => String(row.service_id) === data.service_id && row.is_active === true
        )
        publishedService = match
          ? {
              service_id: match.service_id,
              custom_duration_minutes: match.custom_duration_minutes ?? null,
            }
          : null
      } catch (convexError) {
        console.error('Error checking public booking service (convex):', convexError)
        return NextResponse.json(
          { error: 'Failed to check service availability' },
          { status: 500 }
        )
      }
    } else {
      const { data: publishedServiceData, error: publishedServiceError } = await supabaseAdmin
        .from('public_booking_services')
        .select('service_id, custom_duration_minutes')
        .eq('clinic_id', data.clinic_id)
        .eq('service_id', data.service_id)
        .eq('is_active', true)
        .maybeSingle()

      if (publishedServiceError) {
        console.error('Error checking public booking service:', publishedServiceError)
        return NextResponse.json(
          { error: 'Failed to check service availability' },
          { status: 500 }
        )
      }
      publishedService = publishedServiceData
    }

    if (!publishedService) {
      return NextResponse.json(
        { error: 'This service is not available for public booking' },
        { status: 404 }
      )
    }

    let service: { id: string; name: string; est_minutes: number | null; is_active: boolean; price_cents?: number | null } | null
    if (useConvexOnly) {
      const serviceRow = (await getConvexDocumentByLegacyId('services', data.service_id)) as
        | Record<string, any>
        | null
      service =
        serviceRow && String(serviceRow.clinic_id) === data.clinic_id
          ? {
              id: serviceRow.id,
              name: serviceRow.name,
              est_minutes: serviceRow.est_minutes ?? null,
              is_active: serviceRow.is_active,
              price_cents: serviceRow.price_cents,
            }
          : null
    } else {
      const { data: serviceData, error: serviceError } = await supabaseAdmin
        .from('services')
        .select('id, name, est_minutes, is_active')
        .eq('id', data.service_id)
        .eq('clinic_id', data.clinic_id)
        .single()
      service = serviceError ? null : serviceData
    }

    if (!service) {
      return NextResponse.json(
        { error: 'Service not found' },
        { status: 404 }
      )
    }

    // One added in the app does not say it, and the page offers it
    if (service.is_active === false) {
      return NextResponse.json(
        { error: 'This service is not available for booking' },
        { status: 400 }
      )
    }

    const bookingId = bookingIdFor(data.clinic_id, data.request_id, data)
    let wasRejected = false
    if (useConvexOnly && data.request_id) {
      const sentBefore = await findSentByForm(data.clinic_id, data.request_id)
      const later = findLaterTry(sentBefore, data.attempt)
      if (later) return bookingSavedResponse(later, service.name, clinic.name, [])

      const saved = sentBefore.find((booking) => booking.id === bookingId)
      wasRejected = saved?.status === 'rejected'
      // The answer got lost on the way. Without this, their own request would have taken the time
      if (saved && !wasRejected) {
        if (saved.status === 'pending') {
          await patchConvexDocumentByLegacyId('public_bookings', bookingId, withRetry({
            patient_name: data.patient_name,
            patient_email: data.patient_email || null,
            patient_phone: data.patient_phone || null,
            patient_notes: data.patient_notes || null,
            patient_id: await findPatientInConvex(data),
            quoted_price_cents: getQuotedPriceCents(service, saved),
            request_attempt: data.attempt,
          }))
        }
        return bookingSavedResponse(saved, service.name, clinic.name, [])
      }
      // Now they ask for another time
      await deletePending(sentBefore)
    }

    const serviceDurationMinutes =
      publishedService.custom_duration_minutes || service.est_minutes || config.slot_duration_minutes || 30

    // Same rules the availability list uses, on the clinic clock and not the server one
    const timeProblem = getBookingTimeProblem(
      config,
      {
        date: data.requested_date,
        time: data.requested_time,
        durationMinutes: serviceDurationMinutes,
      },
      getClinicNow()
    )
    if (timeProblem) {
      return NextResponse.json(
        { error: bookingTimeProblemMessage(timeProblem, config), code: timeProblem },
        { status: 400 }
      )
    }

    const startMinutes = timeToMinutes(data.requested_time) ?? 0
    const requestedRange = { start: startMinutes, end: startMinutes + serviceDurationMinutes }
    let isAvailable: boolean
    try {
      const busy = await fetchBusyTimes({ clinicId: data.clinic_id, date: data.requested_date })
      isAvailable = isTimeFree(config, requestedRange, busy)
    } catch (availabilityError) {
      console.error('Error checking availability:', availabilityError)
      return NextResponse.json(
        { error: 'Failed to check availability' },
        { status: 500 }
      )
    }

    if (!isAvailable) return slotTakenResponse()

    // Check for existing patient by name and email or phone
    let patientId: string | null = null
    if (data.patient_email || data.patient_phone) {
      if (useConvexOnly) {
        patientId = await findPatientInConvex(data)
      } else {
        let patientQuery = supabaseAdmin
          .from('patients')
          .select('id')
          .eq('clinic_id', data.clinic_id)

        if (data.patient_email) {
          patientQuery = patientQuery.eq('email', data.patient_email)
        } else if (data.patient_phone) {
          patientQuery = patientQuery.eq('phone', data.patient_phone)
        }

        const { data: existingPatient } = await patientQuery.single()
        if (existingPatient) {
          patientId = existingPatient.id
        }
      }
    }

    // Get request metadata
    const ip = request.headers.get('x-forwarded-for')?.split(',')[0] ||
               request.headers.get('x-real-ip') ||
               'unknown'
    const userAgent = request.headers.get('user-agent') || null
    const referrer = request.headers.get('referer') || null

    // Create the booking
    let booking: Record<string, any>
    if (useConvexOnly) {
      // Mirror the Supabase public_bookings insert. id, status, confirmation_email_sent,
      // reminder_email_sent, created_at and updated_at have Postgres defaults that Convex
      // does not provide, so set them explicitly (status is also set explicitly by the
      // Supabase insert). requested_time mirrors the HH:MM string the schema stores.
      const now = new Date().toISOString()
      const id = bookingId
      const bookingRow = {
        id,
        clinic_id: data.clinic_id,
        service_id: data.service_id,
        patient_name: data.patient_name,
        patient_email: data.patient_email || null,
        patient_phone: data.patient_phone || null,
        patient_notes: data.patient_notes || null,
        patient_id: patientId,
        requested_date: data.requested_date,
        requested_time: data.requested_time,
        // The page shows it, and the clinic may change it before it confirms
        quoted_price_cents: getQuotedPriceCents(service),
        status: 'pending',
        treatment_id: null,
        confirmed_at: null,
        confirmed_by: null,
        rejection_reason: null,
        confirmation_email_sent: false,
        reminder_email_sent: false,
        ip_address: ip,
        user_agent: userAgent,
        referrer: referrer,
        utm_source: data.utm_source || null,
        utm_medium: data.utm_medium || null,
        utm_campaign: data.utm_campaign || null,
        request_attempt: data.attempt,
        created_at: now,
        updated_at: now,
      }
      try {
        // On top of the rejected one it would keep its place in the queue, ahead of whoever asked since
        if (wasRejected) await deleteConvexDocumentByLegacyId('public_bookings', id)
        await upsertConvexDocumentByLegacyId('public_bookings', id, withRetry(bookingRow))

        const later = data.request_id && await keepLastTry(bookingRow, data.request_id)
        if (later) return bookingSavedResponse(later, service.name, clinic.name, [])

        // Someone else may have taken the time between the check above and this save
        const takenFirst = await wasSlotTakenFirst({
          clinicId: data.clinic_id,
          date: data.requested_date,
          ownId: onlineRequestId(id),
          bufferMinutes: getBufferMinutes(config),
        })
        if (takenFirst) {
          await deleteConvexDocumentByLegacyId('public_bookings', id)
          return slotTakenResponse()
        }
      } catch (convexError) {
        console.error('Error creating booking (convex):', convexError)
        return NextResponse.json(
          { error: 'Failed to create booking' },
          { status: 500 }
        )
      }
      booking = bookingRow
    } else {
      const { data: bookingData, error: bookingError } = await supabaseAdmin
        .from('public_bookings')
        .insert({
          clinic_id: data.clinic_id,
          service_id: data.service_id,
          patient_name: data.patient_name,
          patient_email: data.patient_email || null,
          patient_phone: data.patient_phone || null,
          patient_notes: data.patient_notes || null,
          patient_id: patientId,
          requested_date: data.requested_date,
          requested_time: data.requested_time,
          status: 'pending',
          ip_address: ip,
          user_agent: userAgent,
          referrer: referrer,
          utm_source: data.utm_source || null,
          utm_medium: data.utm_medium || null,
          utm_campaign: data.utm_campaign || null
        })
        .select()
        .single()

      if (bookingError) {
        console.error('Error creating booking:', bookingError)
        return NextResponse.json(
          { error: 'Failed to create booking' },
          { status: 500 }
        )
      }
      booking = bookingData
    }

    const notificationSettings = (clinic.notification_settings || null) as Record<string, any> | null
    const notificationResults: NotificationResult[] = []
    // The requester's email/phone arrive straight from an unauthenticated public
    // form, so dispatching to them here turns this endpoint into an open relay:
    // anyone can make the clinic's Twilio/Resend account message arbitrary
    // destinations, burning credit and risking the WhatsApp number and the sending
    // domain's reputation. The notification row is still written for traceability,
    // and the real message goes out when staff confirms the request
    // (confirmBooking in app/api/bookings/[id]/route.ts).
    const dispatchToRequester = shouldDispatchToRequester()
    const message = bookingNotificationMessage({
      clinicName: clinic.name,
      patientName: data.patient_name,
      serviceName: service.name,
      requestedDate: data.requested_date,
      requestedTime: data.requested_time
    })

    // Send confirmation email if email provided and enabled
    if (data.patient_email && isConfirmationEnabled(notificationSettings)) {
      try {
        let emailOutcome: NotificationResult & { messageId?: string }

        if (forceFailedNotifications) {
          emailOutcome = {
            channel: 'email',
            attempted: true,
            mocked: true,
            success: false,
            error: 'QA forced email failure'
          }
        } else if (!mockNotifications && !dispatchToRequester) {
          emailOutcome = deferredNotificationResult('email')
        } else if (!mockNotifications) {
          const result = await sendBookingConfirmation({
            clinicId: data.clinic_id,
            clinicName: clinic.name,
            patientName: data.patient_name,
            patientEmail: data.patient_email,
            serviceName: service.name,
            appointmentDate: data.requested_date,
            appointmentTime: data.requested_time,
            bookingId: booking.id
          })

          emailOutcome = {
            channel: 'email',
            attempted: true,
            mocked: false,
            success: result.success,
            messageId: result.messageId,
            error: result.error
          }
        } else {
          emailOutcome = {
            channel: 'email',
            attempted: true,
            mocked: true,
            success: true,
            messageId: `qa-email-${booking.id}`
          }
        }

        notificationResults.push(emailOutcome)

        await logBookingEmailNotification({
          clinicId: data.clinic_id,
          bookingId: booking.id,
          clinicName: clinic.name,
          patientName: data.patient_name,
          patientEmail: data.patient_email,
          serviceName: service.name,
          requestedDate: data.requested_date,
          requestedTime: data.requested_time,
          success: emailOutcome.success,
          mocked: emailOutcome.mocked,
          convexOnly: useConvexOnly,
          messageId: emailOutcome.messageId,
          error: emailOutcome.error,
        })

        if (emailOutcome.success) {
          if (useConvexOnly) {
            // Mirror the Supabase public_bookings.update({ confirmation_email_sent: true }).
            await patchConvexDocumentByLegacyId('public_bookings', booking.id, {
              confirmation_email_sent: true,
              updated_at: new Date().toISOString(),
            })
          } else {
            await supabaseAdmin
              .from('public_bookings')
              .update({ confirmation_email_sent: true })
              .eq('id', booking.id)
          }
        }
      } catch (emailError) {
        console.error('Failed to send confirmation email:', emailError)
        notificationResults.push({
          channel: 'email',
          attempted: true,
          mocked: mockNotifications,
          success: false,
          error: emailError instanceof Error ? emailError.message : 'Unknown email error'
        })
        // Don't fail the booking if email fails
      }
    }

    // Send SMS notification if phone provided and enabled
    if (data.patient_phone && isSmsBookingEnabled(notificationSettings)) {
      try {
        if (mockNotifications || forceFailedNotifications) {
          notificationResults.push(await recordMockSmsNotification({
            clinicId: data.clinic_id,
            bookingId: booking.id,
            patientName: data.patient_name,
            patientPhone: data.patient_phone,
            message,
            convexOnly: useConvexOnly,
            success: !forceFailedNotifications,
            error: forceFailedNotifications ? 'QA forced SMS failure' : undefined
          }))
        } else if (!dispatchToRequester) {
          notificationResults.push(deferredNotificationResult('sms'))
        } else {
          const result = await sendBookingReceivedSMS({
            clinicId: data.clinic_id,
            clinicName: clinic.name,
            patientName: data.patient_name,
            patientPhone: data.patient_phone,
            publicBookingId: booking.id,
            serviceName: service.name,
            requestedDate: data.requested_date,
            requestedTime: data.requested_time
          })

          notificationResults.push({
            channel: 'sms',
            attempted: true,
            mocked: false,
            success: result.success,
            error: result.error
          })
        }
      } catch (smsError) {
        console.error('Failed to send SMS notification:', smsError)
        notificationResults.push({
          channel: 'sms',
          attempted: true,
          mocked: mockNotifications,
          success: false,
          error: smsError instanceof Error ? smsError.message : 'Unknown SMS error'
        })
        // Don't fail the booking if SMS fails
      }
    }

    // Send WhatsApp notification if phone provided and enabled
    if (data.patient_phone && isWhatsAppBookingEnabled(notificationSettings)) {
      try {
        if (mockNotifications || forceFailedNotifications) {
          notificationResults.push(await recordMockWhatsAppNotification({
            clinicId: data.clinic_id,
            bookingId: booking.id,
            patientName: data.patient_name,
            patientPhone: data.patient_phone,
            message,
            convexOnly: useConvexOnly,
            success: !forceFailedNotifications,
            error: forceFailedNotifications ? 'QA forced WhatsApp failure' : undefined
          }))
        } else if (!dispatchToRequester) {
          notificationResults.push(deferredNotificationResult('whatsapp'))
        } else {
          const result = await sendBookingReceivedWhatsApp({
            clinicId: data.clinic_id,
            clinicName: clinic.name,
            patientName: data.patient_name,
            patientPhone: data.patient_phone,
            publicBookingId: booking.id,
            serviceName: service.name,
            requestedDate: data.requested_date,
            requestedTime: data.requested_time
          })

          notificationResults.push({
            channel: 'whatsapp',
            attempted: true,
            mocked: false,
            success: result.success,
            error: result.error
          })
        }
      } catch (whatsappError) {
        console.error('Failed to send WhatsApp notification:', whatsappError)
        notificationResults.push({
          channel: 'whatsapp',
          attempted: true,
          mocked: mockNotifications,
          success: false,
          error: whatsappError instanceof Error ? whatsappError.message : 'Unknown WhatsApp error'
        })
        // Don't fail the booking if WhatsApp fails
      }
    }

    try {
      const pushSummary = await getPushNotificationServiceForRequest(request).sendNotificationToClinic({
        clinicId: data.clinic_id,
        notificationType: 'public_booking_received',
        payload: {
          title: 'Nueva solicitud de cita',
          body: `${data.patient_name} solicito ${service.name} para ${data.requested_date} ${data.requested_time}`,
          icon: '/icons/icon-192x192.png',
          url: `/treatments/calendar?booking=${booking.id}`,
          tag: `public-booking-${booking.id}`,
          requireInteraction: true,
        },
      })

      notificationResults.push({
        channel: 'push',
        attempted: pushSummary.attempted > 0,
        mocked: Boolean(qaNotifications),
        success: pushSummary.failed === 0,
        error: pushSummary.failed > 0
          ? pushSummary.results.find((result) => result.error)?.error || 'Push notification failed'
          : undefined,
      })
    } catch (pushError) {
      console.error('Failed to send push notification:', pushError)
      notificationResults.push({
        channel: 'push',
        attempted: true,
        mocked: Boolean(qaNotifications),
        success: false,
        error: pushError instanceof Error ? pushError.message : 'Unknown push error',
      })
    }

    return bookingSavedResponse(booking, service.name, clinic.name, notificationResults)
  } catch (error) {
    console.error('Error processing booking:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}
