import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { resolveClinicContext } from '@/lib/clinic'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { forbiddenIfMissingPermission } from '@/lib/permissions'
import { buildChannelRoi, type ChannelRoiInput } from '@/lib/calc/channel-roi'
import { getFirstTreatmentDateByPatient } from '@/lib/calc/patient-acquisition'
import { firstTreatmentDateByPatient } from '@/lib/calc/patient-metrics'
import { elapsedDaysPeriod } from '@/lib/calc/period'
import { listConvexDocumentsByClinic, listConvexTable } from '@/lib/convex/server'
import { shouldReturnConvexData } from '@/lib/data-backend'
import { clinicToday, formatDateToISO, toClinicDateISO } from '@/lib/date-utils'

export const dynamic = 'force-dynamic'

type ImportedRecord = Record<string, any>

interface ChannelRows {
  /** Campaigns that are not archived. */
  campaigns: ChannelRoiInput['campaigns']
  patients: ChannelRoiInput['patients']
  treatments: ChannelRoiInput['treatments']
  expenses: ChannelRoiInput['expenses']
  categories: ChannelRoiInput['categories']
  firstVisitDates: Map<string, string>
}

async function getChannelRowsFromConvex(clinicId: string): Promise<ChannelRows> {
  const [campaigns, patients, treatments, expenses, categories] = await Promise.all([
    listConvexDocumentsByClinic('marketing_campaigns', clinicId, 10000) as Promise<ImportedRecord[]>,
    listConvexDocumentsByClinic('patients', clinicId, 10000) as Promise<ImportedRecord[]>,
    listConvexDocumentsByClinic('treatments', clinicId, 10000) as Promise<ImportedRecord[]>,
    listConvexDocumentsByClinic('expenses', clinicId, 10000) as Promise<ImportedRecord[]>,
    listConvexTable('categories', 10000) as Promise<ImportedRecord[]>,
  ])
  return {
    campaigns: campaigns.filter(campaign => !campaign.is_archived) as ChannelRows['campaigns'],
    patients: patients as ChannelRows['patients'],
    treatments,
    expenses,
    categories: categories.filter(row => !row.clinic_id || row.clinic_id === clinicId),
    firstVisitDates: firstTreatmentDateByPatient(treatments),
  }
}

async function getChannelRowsFromSupabase(clinicId: string, from: string, to: string): Promise<ChannelRows> {
  const [campaigns, patients, treatments, expenses, categories, firstVisitDates] = await Promise.all([
    // is_archived can be null in old rows. The production table does not have the
    // description, start_date and end_date columns: selecting them fails with 42703.
    supabaseAdmin
      .from('marketing_campaigns')
      .select('id, name, code, platform_id, is_active')
      .eq('clinic_id', clinicId)
      .or('is_archived.is.null,is_archived.eq.false'),
    supabaseAdmin.from('patients').select('id, campaign_id').eq('clinic_id', clinicId).not('campaign_id', 'is', null),
    supabaseAdmin
      .from('treatments')
      .select('patient_id, price_cents, amount_paid_cents, is_paid, is_refunded, status, treatment_date')
      .eq('clinic_id', clinicId)
      .eq('status', 'completed')
      .gte('treatment_date', from)
      .lte('treatment_date', to),
    supabaseAdmin
      .from('expenses')
      .select('amount_cents, expense_date, campaign_id, category_id, category')
      .eq('clinic_id', clinicId)
      .gte('expense_date', from)
      .lte('expense_date', to),
    supabaseAdmin
      .from('categories')
      .select('id, name, display_name, parent_id')
      .or(`clinic_id.eq.${clinicId},is_system.eq.true`),
    getFirstTreatmentDateByPatient(clinicId),
  ])
  for (const { error } of [campaigns, patients, treatments, expenses, categories]) {
    if (error) throw error
  }
  return {
    campaigns: campaigns.data || [],
    patients: patients.data || [],
    treatments: treatments.data || [],
    expenses: expenses.data || [],
    categories: categories.data || [],
    firstVisitDates,
  }
}

/**
 * GET /api/analytics/channel-roi
 *
 * Calcula el ROI (Return on Investment) por CAMPAÑA de marketing
 * Compara inversión en marketing vs ingresos generados por campaña específica
 *
 * IMPORTANT: This API shows ROI for marketing_campaigns (real campaigns created by user),
 * NOT patient_sources (dummy data auto-created by triggers).
 *
 * Query params:
 * - clinicId: UUID (opcional, se obtiene del contexto)
 * - period: number (días, default: 30)
 * - startDate: YYYY-MM-DD (optional)
 * - endDate: YYYY-MM-DD (optional)
 */
export async function GET(request: NextRequest) {
  try {
    const cookieStore = cookies()
    const searchParams = request.nextUrl.searchParams

    // Resolver contexto de clínica
    const ctx = await resolveClinicContext({
      requestedClinicId: searchParams.get('clinicId'),
      cookieStore
    })

    if ('error' in ctx) {
      return NextResponse.json(
        { error: ctx.error.message },
        { status: ctx.error.status }
      )
    }

    const { clinicId, userId } = ctx
    const forbidden = await forbiddenIfMissingPermission(userId, clinicId, 'campaigns.view')
    if (forbidden) return forbidden

    // Parse date range - supports explicit dates or period lookback
    const startDateParam = searchParams.get('startDate')
    const endDateParam = searchParams.get('endDate')
    const period = parseInt(searchParams.get('period') || '30', 10)

    let startDateStr: string
    let endDateStr: string

    if (startDateParam && endDateParam) {
      startDateStr = startDateParam
      endDateStr = endDateParam
    } else {
      // Fall back to period lookback
      const startDate = clinicToday()
      startDate.setDate(startDate.getDate() - period)
      startDateStr = formatDateToISO(startDate)
      endDateStr = toClinicDateISO()
    }

    const rows = shouldReturnConvexData('marketing_campaigns')
      ? await getChannelRowsFromConvex(clinicId)
      : await getChannelRowsFromSupabase(clinicId, startDateStr, endDateStr)
    const isEmpty = rows.campaigns.length === 0
    // Advertising dated later this month has not brought anyone yet
    const { to } = elapsedDaysPeriod({ from: startDateStr, to: endDateStr }, { today: toClinicDateISO(), firstRecord: null })
    const { channels, summary } = buildChannelRoi({ from: startDateStr, to, ...rows })

    return NextResponse.json({
      period,
      dateRange: {
        start: startDateStr,
        end: endDateStr
      },
      channels,
      isEmpty,
      ...(isEmpty ? { message: 'no_campaigns' } : {}),
      summary: isEmpty ? { ...summary, totalMarketingExpensesCents: 0 } : summary
    })
  } catch (error: any) {
    // Log full Supabase error server-side (stack, code, hint, details)
    // but DON'T leak DB internals to the client — that helped attackers
    // map our schema during the v0.3.x debugging window.
    console.error('[channel-roi] Error:', {
      message: error?.message,
      code: error?.code,
      details: error?.details,
      hint: error?.hint,
      stack: error?.stack,
    })
    return NextResponse.json(
      { error: 'Failed to calculate channel ROI' },
      { status: 500 }
    )
  }
}
