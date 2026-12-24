import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { resolveClinicContext } from '@/lib/clinic'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { forbiddenIfMissingPermission } from '@/lib/permissions'
import {
  calculateCAC,
  calculateLTV,
  calculateLTVCACRatio,
  getLTVCACRatioQuality
} from '@/lib/calc/marketing'
import { elapsedDaysPeriod } from '@/lib/calc/period'
import { summarizeMarketing, type MarketingSummaryInput } from '@/lib/calc/marketing-summary'
import { listConvexDocumentsByClinic, listConvexTable } from '@/lib/convex/server'
import { shouldReturnConvexData } from '@/lib/data-backend'
import { clinicToday, formatDateToISO, toClinicDateISO } from '@/lib/date-utils'

export const dynamic = 'force-dynamic'

type MarketingRows = Omit<MarketingSummaryInput, 'from' | 'to'>

/** Whole history of the clinic: the lifetime value does not depend on the period. */
async function getMarketingRowsFromConvex(clinicId: string): Promise<MarketingRows> {
  const [expenses, categories, treatments, leads, patients] = await Promise.all([
    listConvexDocumentsByClinic('expenses', clinicId, 10000),
    listConvexTable('categories', 10000),
    listConvexDocumentsByClinic('treatments', clinicId, 10000),
    listConvexDocumentsByClinic('leads', clinicId, 10000),
    listConvexDocumentsByClinic('patients', clinicId, 10000),
  ])
  return {
    expenses,
    // The table has the ones of every clinic, and another one can use the same name
    categories: categories.filter(row => !row.clinic_id || row.clinic_id === clinicId),
    treatments,
    leads,
    patients,
  } as unknown as MarketingRows
}

async function getMarketingRowsFromSupabase(clinicId: string): Promise<MarketingRows> {
  const [expenses, categories, treatments, leads, patients] = await Promise.all([
    supabaseAdmin.from('expenses').select('amount_cents, expense_date, category_id, category').eq('clinic_id', clinicId),
    supabaseAdmin
      .from('categories')
      .select('id, name, display_name, parent_id')
      .or(`clinic_id.eq.${clinicId},is_system.eq.true`),
    supabaseAdmin
      .from('treatments')
      .select('patient_id, treatment_date, status, price_cents, amount_paid_cents, is_paid, is_refunded')
      .eq('clinic_id', clinicId),
    supabaseAdmin.from('leads').select('created_at, status, converted_patient_id, phone').eq('clinic_id', clinicId),
    supabaseAdmin.from('patients').select('id, campaign_id, acquisition_date, created_at, phone').eq('clinic_id', clinicId),
  ])
  for (const { error } of [expenses, categories, treatments, leads, patients]) {
    if (error) throw error
  }
  return {
    expenses: expenses.data || [],
    categories: categories.data || [],
    treatments: treatments.data || [],
    leads: leads.data || [],
    patients: patients.data || [],
  }
}

/**
 * GET /api/analytics/marketing-metrics
 *
 * Calcula métricas clave de marketing:
 * - CAC (Customer Acquisition Cost): gasto de marketing entre pacientes nuevos del período
 * - LTV (Lifetime Value): ingreso promedio por paciente en toda la historia de la clínica
 * - Conversion Rate
 * - LTV/CAC Ratio con clasificación
 *
 * Query params:
 * - clinicId: UUID (opcional, se obtiene del contexto)
 * - startDate, endDate: YYYY-MM-DD (opcional)
 * - period: number (días, default: 30), cuando no hay fechas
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

    let from = startDateParam
    let to = endDateParam
    if (!from || !to) {
      const lookback = clinicToday()
      lookback.setDate(lookback.getDate() - period)
      from = formatDateToISO(lookback)
      to = toClinicDateISO()
    }

    const rows = shouldReturnConvexData('marketing-metrics')
      ? await getMarketingRowsFromConvex(clinicId)
      : await getMarketingRowsFromSupabase(clinicId)
    const {
      conversionRate,
      lifetimeRevenueCents,
      lifetimePatients,
      ...totals
    } = summarizeMarketing({
      from,
      // Advertising dated later this month has not brought anyone yet
      to: elapsedDaysPeriod({ from, to }, { today: toClinicDateISO(), firstRecord: null }).to,
      ...rows,
    })

    const cac = calculateCAC(totals.marketingExpensesCents, totals.newPatientsCount)
    const ltv = calculateLTV(lifetimeRevenueCents, lifetimePatients)
    const ltvCacRatio = calculateLTVCACRatio(ltv, cac)

    return NextResponse.json({
      period,
      dateRange: {
        start: from,
        end: to
      },
      metrics: {
        cac: {
          cents: cac,
          formatted: `$${(cac / 100).toFixed(2)}`
        },
        ltv: {
          cents: ltv,
          formatted: `$${(ltv / 100).toFixed(2)}`
        },
        conversionRate: {
          value: conversionRate,
          formatted: `${conversionRate.toFixed(1)}%`
        },
        ltvCacRatio: {
          value: ltvCacRatio,
          formatted: `${ltvCacRatio.toFixed(2)}x`,
          quality: getLTVCACRatioQuality(ltvCacRatio)
        }
      },
      rawData: {
        ...totals,
        lifetimeRevenueCents,
        lifetimePatients,
        periodActivePatients: totals.convertedPatients
      }
    })

  } catch (error) {
    console.error('[marketing-metrics] Error:', error)
    return NextResponse.json(
      { error: 'Failed to calculate marketing metrics' },
      { status: 500 }
    )
  }
}
