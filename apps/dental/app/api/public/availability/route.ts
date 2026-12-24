import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { getConvexDocumentByLegacyId, listConvexDocumentsByClinic } from '@/lib/convex/server'
import { shouldReturnConvexData } from '@/lib/data-backend'
import {
  DEFAULT_SLOT_MINUTES,
  buildBookingSlots,
  getBookingDateProblem,
  getMaxAdvanceDays,
  type BookingRules,
  type BookingSlot,
} from '@/lib/calendar/booking-rules'
import { getClinicNow, isCalendarDate } from '@/lib/calendar/clinic-time'
import { fetchBusyRanges } from '@/lib/calendar/server-conflicts'

// QA route contract: @qa-public-route public booking availability lookup.
export const dynamic = 'force-dynamic'

type BookingConfig = BookingRules & { enabled?: boolean }

interface AvailabilityContext {
  config: BookingConfig | null
  /** Minutes the chosen service takes. Null when it has none of its own */
  serviceMinutes: number | null
}

interface AvailabilityResponse {
  date: string
  slots: BookingSlot[]
}

type ImportedRecord = Record<string, any>

async function loadContextFromConvex(
  clinicId: string,
  serviceId: string | null
): Promise<AvailabilityContext | null> {
  const clinic = (await getConvexDocumentByLegacyId('clinics', clinicId)) as ImportedRecord | null
  if (!clinic || clinic.is_active === false) return null

  let serviceMinutes: number | null = null
  if (serviceId) {
    const [published, service] = await Promise.all([
      listConvexDocumentsByClinic('public_booking_services', clinicId) as Promise<ImportedRecord[]>,
      getConvexDocumentByLegacyId('services', serviceId) as Promise<ImportedRecord | null>,
    ])
    const custom = published.find((row) => row.service_id === serviceId && row.is_active === true)
    serviceMinutes = custom?.custom_duration_minutes || service?.est_minutes || null
  }

  return { config: clinic.booking_config ?? null, serviceMinutes }
}

async function loadContextFromSupabase(
  clinicId: string,
  serviceId: string | null
): Promise<AvailabilityContext | null> {
  const { data: clinic, error } = await supabaseAdmin
    .from('clinics')
    .select('booking_config')
    .eq('id', clinicId)
    .single()
  if (error || !clinic) return null

  let serviceMinutes: number | null = null
  if (serviceId) {
    const { data: custom } = await supabaseAdmin
      .from('public_booking_services')
      .select('custom_duration_minutes')
      .eq('clinic_id', clinicId)
      .eq('service_id', serviceId)
      .eq('is_active', true)
      .single()
    const { data: service } = await supabaseAdmin
      .from('services')
      .select('est_minutes')
      .eq('id', serviceId)
      .single()
    serviceMinutes = custom?.custom_duration_minutes || service?.est_minutes || null
  }

  return { config: (clinic.booking_config as BookingConfig) ?? null, serviceMinutes }
}

/**
 * GET /api/public/availability
 * Public endpoint - No authentication required
 * Returns available time slots for a given clinic and date. It exposes times only,
 * never who holds them.
 *
 * Query params:
 * - clinic_id: UUID of the clinic
 * - date: Date in YYYY-MM-DD format
 * - service_id: (optional) UUID of the service to book
 * - request_id: (optional) the form that asks. What it sent before does not take the time from it
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const { searchParams } = new URL(request.url)
    const clinicId = searchParams.get('clinic_id')
    const date = searchParams.get('date')
    const serviceId = searchParams.get('service_id')
    const requestId = searchParams.get('request_id') ?? undefined

    if (!clinicId || !date) {
      return NextResponse.json(
        { error: 'clinic_id and date are required' },
        { status: 400 }
      )
    }

    if (!isCalendarDate(date)) {
      return NextResponse.json(
        { error: 'Invalid date format. Use YYYY-MM-DD' },
        { status: 400 }
      )
    }

    const loadContext = shouldReturnConvexData('clinics') ? loadContextFromConvex : loadContextFromSupabase
    const [context, busy] = await Promise.all([
      loadContext(clinicId, serviceId),
      fetchBusyRanges({ clinicId, date, requestId }),
    ])

    if (!context) {
      return NextResponse.json(
        { error: 'Clinic not found' },
        { status: 404 }
      )
    }

    const { config } = context
    if (!config?.enabled) {
      return NextResponse.json(
        { error: 'Online booking is not enabled for this clinic' },
        { status: 403 }
      )
    }

    const now = getClinicNow()
    const dateProblem = getBookingDateProblem(config, date, now)
    if (dateProblem) {
      return NextResponse.json(
        {
          error: dateProblem === 'past'
            ? 'Cannot book appointments in the past'
            : `Cannot book more than ${getMaxAdvanceDays(config)} days in advance`,
          code: dateProblem,
        },
        { status: 400 }
      )
    }

    const response: AvailabilityResponse = {
      date,
      slots: buildBookingSlots(
        config,
        {
          date,
          durationMinutes: context.serviceMinutes || config.slot_duration_minutes || DEFAULT_SLOT_MINUTES,
          busy,
        },
        now
      ),
    }

    return NextResponse.json({ data: response })
  } catch (error) {
    console.error('Error checking availability:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}
