import { NextResponse } from 'next/server'
import { getTranslations } from 'next-intl/server'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { withPermission } from '@/lib/middleware/with-permission'
import { listConvexDocumentsByClinic } from '@/lib/convex/server'
import { shouldReturnConvexData } from '@/lib/data-backend'
import { clinicToday, formatDateToISO } from '@/lib/date-utils'
import { firstRecordDate, resolveAllTimeStart } from '@/lib/calc/period'
import {
  buildRoiAnalysis,
  type ROIAnalysis,
  type RoiTreatmentRow,
  type ServiceROI,
} from '@/lib/calc/service-roi'

export const dynamic = 'force-dynamic'

type ImportedRecord = Record<string, any>

export type { ROIAnalysis, ServiceROI }

// Convex read path: fetch each table by clinic, keep the completed treatments of
// the date window (lexicographic on YYYY-MM-DD) and attach their service. A
// treatment whose service was deleted stays, with `services: null`.
async function getServiceRoiTreatmentsFromConvex(
  clinicId: string,
  startDateStr: string,
  endDateStr: string
): Promise<RoiTreatmentRow[]> {
  const [treatments, services] = await Promise.all([
    listConvexDocumentsByClinic('treatments', clinicId, 10000) as Promise<ImportedRecord[]>,
    listConvexDocumentsByClinic('services', clinicId, 10000) as Promise<ImportedRecord[]>,
  ])

  // Map keyed by both id and legacyId so service_id FKs resolve regardless of
  // which identifier the treatment row stored.
  const servicesById = new Map<string, ImportedRecord>()
  for (const service of services) {
    for (const key of [service.id, service.legacyId].filter(Boolean)) {
      servicesById.set(String(key), service)
    }
  }

  const rows: RoiTreatmentRow[] = []
  for (const treatment of treatments) {
    // status === 'completed' (matches .eq('status', 'completed'))
    if (treatment.status !== 'completed') continue

    // Date window: .gte('treatment_date', start) / .lte('treatment_date', end)
    const treatmentDate = String(treatment.treatment_date || '')
    if (startDateStr && treatmentDate < startDateStr) continue
    if (endDateStr && treatmentDate > endDateStr) continue

    const serviceId = treatment.service_id
    const matchedService = serviceId ? servicesById.get(String(serviceId)) : undefined

    rows.push({
      id: treatment.id,
      service_id: serviceId ?? null,
      price_cents: treatment.price_cents ?? null,
      fixed_cost_per_minute_cents: treatment.fixed_cost_per_minute_cents ?? treatment.fixed_per_minute_cents ?? null,
      variable_cost_cents: treatment.variable_cost_cents ?? null,
      minutes: treatment.minutes ?? null,
      duration_minutes: treatment.duration_minutes ?? null,
      is_refunded: treatment.is_refunded === true,
      treatment_date: treatment.treatment_date ?? null,
      status: treatment.status ?? null,
      services: matchedService
        ? {
            id: matchedService.id ?? matchedService.legacyId ?? serviceId,
            name: matchedService.name ?? null,
            family_name: matchedService.family_name ?? null,
            is_active: matchedService.is_active !== false,
          }
        : null,
    })
  }

  return rows
}

export const GET = withPermission('financial_reports.view', async (request, context) => {
  try {
    const searchParams = request.nextUrl.searchParams
    const { clinicId } = context

    // Parse date range - supports explicit dates or days lookback
    const startDateParam = searchParams.get('startDate')
    const endDateParam = searchParams.get('endDate')
    const daysParam = searchParams.get('days')
    const days = daysParam ? parseInt(daysParam, 10) : 30

    let startDateStr: string
    let endDateStr: string

    if (startDateParam && endDateParam) {
      // Use explicit date range
      startDateStr = startDateParam
      endDateStr = endDateParam
    } else {
      // Fall back to days lookback
      const endDate = clinicToday()
      const startDate = clinicToday()
      startDate.setDate(startDate.getDate() - days)

      startDateStr = formatDateToISO(startDate)
      endDateStr = formatDateToISO(endDate)
    }

    const t = await getTranslations('dashboardComponents.serviceROI')
    const labels = {
      unknownService: t('unknownService'),
      categories: {
        star: t('categories.star'),
        gem: t('categories.gem'),
        volume: t('categories.volume'),
        review: t('categories.review'),
        few_sales: t('categories.few_sales'),
      },
    }

    if (shouldReturnConvexData('treatments')) {
      const convexTreatments = await getServiceRoiTreatmentsFromConvex(
        clinicId,
        startDateStr,
        endDateStr
      )
      const today = formatDateToISO(clinicToday())
      const periodStart = resolveAllTimeStart(startDateStr, {
        today,
        firstRecord: firstRecordDate(convexTreatments.map(row => row.treatment_date), today),
      })
      const analysis = buildRoiAnalysis(convexTreatments, periodStart, endDateStr, labels)
      return NextResponse.json<ROIAnalysis>(analysis)
    }

    // Fetch completed treatments with service information
    const { data: treatments, error: treatmentsError } = await supabaseAdmin
      .from('treatments')
      .select(`
        id,
        service_id,
        price_cents,
        fixed_cost_per_minute_cents,
        variable_cost_cents,
        minutes,
        is_refunded,
        treatment_date,
        status,
        services (
          id,
          name
        )
      `)
      .eq('clinic_id', clinicId)
      .eq('status', 'completed')
      .gte('treatment_date', startDateStr)
      .lte('treatment_date', endDateStr)

    if (treatmentsError) {
      console.error('[service-roi] Error fetching treatments:', treatmentsError)
      return NextResponse.json(
        { error: 'Failed to fetch treatments', message: treatmentsError.message },
        { status: 500 }
      )
    }

    const analysis = buildRoiAnalysis(
      (treatments || []) as unknown as RoiTreatmentRow[],
      startDateStr,
      endDateStr,
      labels
    )

    return NextResponse.json<ROIAnalysis>(analysis)

  } catch (error) {
    console.error('Unexpected error in GET /api/analytics/service-roi:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
})
