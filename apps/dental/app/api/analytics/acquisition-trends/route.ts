import { NextRequest, NextResponse } from 'next/server'
import { getLocale } from 'next-intl/server'
import { resolveClinicContext } from '@/lib/clinic'
import { forbiddenIfMissingPermission } from '@/lib/permissions'
import { cookies } from 'next/headers'
import { buildAcquisitionTrend, newPatientGrowth } from '@/lib/calc/acquisition-trend'
import { buildBuckets, chooseGranularity } from '@/lib/calc/buckets'
import { getFirstTreatmentDateByPatient } from '@/lib/calc/patient-acquisition'
import { firstTreatmentDateByPatient } from '@/lib/calc/patient-metrics'
import { ALL_TIME_START, firstRecordDate, resolveAllTimeStart } from '@/lib/calc/period'
import { listConvexDocumentsByClinic } from '@/lib/convex/server'
import { shouldReturnConvexData } from '@/lib/data-backend'
import { clinicToday, formatDateToISO, parseLocalDate } from '@/lib/date-utils'

export const dynamic = 'force-dynamic'

type ImportedRecord = Record<string, any>

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams
    const cookieStore = await cookies()

    const clinicContext = await resolveClinicContext({
      requestedClinicId: searchParams.get('clinicId'),
      cookieStore,
    })

    if ('error' in clinicContext) {
      return NextResponse.json(
        { error: clinicContext.error },
        { status: 403 }
      )
    }

    const forbidden = await forbiddenIfMissingPermission(clinicContext.userId, clinicContext.clinicId, 'patients.view')
    if (forbidden) return forbidden

    const months = parseInt(searchParams.get('months') || '12', 10)
    const projectionMonths = parseInt(searchParams.get('projectionMonths') || '3', 10)
    const startDate = searchParams.get('startDate')
    const endDate = searchParams.get('endDate')

    const today = clinicToday()
    // "New patient" is defined by the date of the patient's FIRST treatment
    // (the moment they actually came in), NOT patients.created_at. This
    // matches the dashboard convention used across all marketing analytics.
    const firstTreatmentDate = shouldReturnConvexData('treatments')
      ? firstTreatmentDateByPatient(
          await listConvexDocumentsByClinic('treatments', clinicContext.clinicId, 10000) as ImportedRecord[]
        )
      : await getFirstTreatmentDateByPatient(clinicContext.clinicId)

    const todayISO = formatDateToISO(today)
    const firstRecord = firstRecordDate(firstTreatmentDate.values(), todayISO)
    const start = startDate
      ? resolveAllTimeStart(startDate, { today: todayISO, firstRecord })
      : formatDateToISO(new Date(today.getFullYear(), today.getMonth() - months + 1, 1))
    // The days that have not come yet are not days without new patients
    const end = endDate && endDate < todayISO ? endDate : todayISO
    const rangeStart = parseLocalDate(start)
    const rangeEnd = parseLocalDate(end)

    // Adaptive granularity: short ranges -> daily buckets, etc.
    const granularity = chooseGranularity(rangeStart, rangeEnd)
    const locale = (await getLocale()) === 'en' ? 'en' : 'es'
    const buckets = buildBuckets(rangeStart, rangeEnd, granularity, locale)

    return NextResponse.json({
      granularity,
      // There is nothing before all time
      growth: startDate && startDate <= ALL_TIME_START
        ? null
        : newPatientGrowth(firstTreatmentDate.values(), { from: start, to: endDate ?? todayISO }, todayISO),
      data: buildAcquisitionTrend({
        buckets,
        firstVisitDates: firstTreatmentDate.values(),
        today,
        // Projecting "the next 3 days" does not add a useful signal
        projectionMonths: granularity === 'month' ? projectionMonths : 0,
        locale,
      }),
    })

  } catch (error: any) {
    // Log all server-side detail for diagnosis without leaking schema
    // info to the client. Same pattern as channel-roi/cac-trend.
    console.error('[AcquisitionTrends] Unexpected error:', {
      message: error?.message,
      code: error?.code,
      details: error?.details,
      hint: error?.hint,
      stack: error?.stack,
    })
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}
