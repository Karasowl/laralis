import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { getLocale } from 'next-intl/server'
import { resolveClinicContext } from '@/lib/clinic'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { forbiddenIfMissingPermission } from '@/lib/permissions'
import { createMarketingExpenseFilter, hasCACHistory } from '@/lib/calc/marketing'
import { buildBuckets, chooseGranularity } from '@/lib/calc/buckets'
import { buildCacTrend } from '@/lib/calc/cac-trend'
import { getFirstTreatmentDateByPatient } from '@/lib/calc/patient-acquisition'
import { firstTreatmentDateByPatient } from '@/lib/calc/patient-metrics'
import { firstRecordDate, resolveAllTimeStart } from '@/lib/calc/period'
import { listConvexDocumentsByClinic, listConvexTable } from '@/lib/convex/server'
import { shouldReturnConvexData } from '@/lib/data-backend'
import { clinicToday, formatDateToISO, parseLocalDate } from '@/lib/date-utils'

export const dynamic = 'force-dynamic'

type ImportedRecord = Record<string, any>

interface CacTrendRows {
  expenses: ImportedRecord[]
  categories: ImportedRecord[]
  firstTreatmentDate: Map<string, string>
}

async function getCacTrendRowsFromConvex(clinicId: string): Promise<CacTrendRows> {
  const [categories, expenses, treatments] = await Promise.all([
    listConvexTable('categories', 10000) as Promise<ImportedRecord[]>,
    listConvexDocumentsByClinic('expenses', clinicId, 10000) as Promise<ImportedRecord[]>,
    listConvexDocumentsByClinic('treatments', clinicId, 10000) as Promise<ImportedRecord[]>,
  ])
  return {
    categories: categories.filter(row => !row.clinic_id || row.clinic_id === clinicId),
    expenses,
    firstTreatmentDate: firstTreatmentDateByPatient(treatments),
  }
}

async function getCacTrendRowsFromSupabase(clinicId: string): Promise<CacTrendRows> {
  const [categories, expenses, firstTreatmentDate] = await Promise.all([
    supabaseAdmin
      .from('categories')
      .select('id, name, display_name, parent_id')
      .or(`clinic_id.eq.${clinicId},is_system.eq.true`),
    supabaseAdmin
      .from('expenses')
      .select('amount_cents, expense_date, category_id, category')
      .eq('clinic_id', clinicId),
    getFirstTreatmentDateByPatient(clinicId),
  ])
  if (categories.error) throw categories.error
  if (expenses.error) throw expenses.error
  return { categories: categories.data || [], expenses: expenses.data || [], firstTreatmentDate }
}

/**
 * GET /api/analytics/cac-trend
 *
 * Customer Acquisition Cost evolution inside a period, with adaptive points:
 *   <= 45 days  -> daily
 *   <= 365 days -> weekly
 *   >  365 days -> monthly
 *
 * Every point is accumulated since the start of the period (see lib/calc/cac-trend.ts).
 * The `month` field is the label of the point and may be a day or a week.
 */
export async function GET(request: NextRequest) {
  try {
    const cookieStore = cookies()
    const searchParams = request.nextUrl.searchParams

    const ctx = await resolveClinicContext({
      requestedClinicId: searchParams.get('clinicId'),
      cookieStore,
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

    const startDateParam = searchParams.get('startDate')
    const endDateParam = searchParams.get('endDate')
    const months = parseInt(searchParams.get('months') || '12', 10)

    const { expenses, categories, firstTreatmentDate } = shouldReturnConvexData('expenses')
      ? await getCacTrendRowsFromConvex(clinicId)
      : await getCacTrendRowsFromSupabase(clinicId)

    const today = clinicToday()
    const hasRange = startDateParam && endDateParam
    const todayISO = formatDateToISO(today)
    const firstRecord = firstRecordDate(
      [...Array.from(firstTreatmentDate.values()), ...expenses.map(expense => expense.expense_date)],
      todayISO
    )
    const rangeStart = hasRange
      ? parseLocalDate(resolveAllTimeStart(startDateParam, { today: todayISO, firstRecord }))
      : new Date(today.getFullYear(), today.getMonth() - months, today.getDate())
    const requestedEnd = hasRange ? parseLocalDate(endDateParam) : today

    const granularity = chooseGranularity(rangeStart, requestedEnd)
    const locale = (await getLocale()) === 'en' ? 'en' : 'es'
    // The days of the month that have not come yet have no cost to show
    const rangeEnd = requestedEnd > today ? today : requestedEnd
    const buckets = buildBuckets(rangeStart, rangeEnd, granularity, locale)

    const marketingExpenses = expenses.filter(createMarketingExpenseFilter(categories))
    const firstVisitDates = Array.from(firstTreatmentDate.values())
    const { trend, summary } = buildCacTrend({ buckets, expenses: marketingExpenses, firstVisitDates })

    return NextResponse.json({
      granularity,
      months: buckets.length,
      trend,
      summary: {
        ...summary,
        // Without it the average only has the period itself, and there is nothing to compare
        hasHistory: hasCACHistory(marketingExpenses, firstVisitDates, {
          from: formatDateToISO(rangeStart),
          to: formatDateToISO(rangeEnd),
        }),
      },
    })
  } catch (error: any) {
    // Log full error server-side; respond with a generic message so DB
    // schema details (column names, hints) don't leak to the client.
    console.error('[cac-trend] Error:', {
      message: error?.message,
      code: error?.code,
      details: error?.details,
      hint: error?.hint,
      stack: error?.stack,
    })
    return NextResponse.json(
      { error: 'Failed to calculate CAC trend' },
      { status: 500 }
    )
  }
}
