import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { resolveClinicContext } from '@/lib/clinic'
import { getLocale } from 'next-intl/server'
import { clinicToday, formatDateToISO, parseLocalDate } from '@/lib/date-utils'
import { buildChartPeriods, findBucketKey, type ChartGranularity } from '@/lib/calc/buckets'
import { collectedRevenueCents } from '@/lib/calc/metrics'
import { firstRecordDate, resolveAllTimeStart } from '@/lib/calc/period'
import { forbiddenIfMissingPermission } from '@/lib/permissions'
import { listConvexDocumentsByClinic } from '@/lib/convex/server';
import { shouldReturnConvexData } from '@/lib/data-backend';

export const dynamic = 'force-dynamic'

const GRANULARITIES: ChartGranularity[] = ['day', 'week', 'biweek', 'month']

export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams
    // SECURITY: never trust ?clinicId= blindly. resolveClinicContext
    // verifies the requested clinic actually belongs to the authenticated
    // user (or falls back to their default clinic). Bypassing this lets
    // any logged-in user read another tenant's revenue/expenses.
    const cookieStore = cookies()
    const ctx = await resolveClinicContext({
      requestedClinicId: sp.get('clinicId'),
      cookieStore,
    })
    if ('error' in ctx) {
      return NextResponse.json(
        { error: ctx.error.message },
        { status: ctx.error.status }
      )
    }
    const { clinicId, userId } = ctx
    const forbidden = await forbiddenIfMissingPermission(userId, clinicId, 'financial_reports.view')
    if (forbidden) return forbidden

    const requestedGranularity = sp.get('granularity') as ChartGranularity
    const granularity = GRANULARITIES.includes(requestedGranularity) ? requestedGranularity : 'month'
    const dateFrom = sp.get('date_from')
    const dateTo = sp.get('date_to')

    // Range: last 6 months or custom period
    const now = clinicToday()
    let start: Date
    let end: Date
    if (dateFrom && dateTo) {
      start = parseLocalDate(dateFrom)
      end = parseLocalDate(dateTo)
      end.setHours(23, 59, 59, 999)
    } else if (granularity === 'day') {
      // Last 30 days for daily view
      start = new Date(now)
      start.setDate(start.getDate() - 29)
      start.setHours(0, 0, 0, 0)
      end = new Date(now)
    } else if (granularity === 'week') {
      // Last 12 weeks
      start = new Date(now)
      start.setDate(start.getDate() - (12 * 7))
      start.setHours(0, 0, 0, 0)
      end = new Date(now)
    } else if (granularity === 'biweek') {
      // Last 6 biweeks (3 months)
      start = new Date(now.getFullYear(), now.getMonth() - 3, 1)
      end = new Date(now)
    } else {
      // Last 6 months including current
      start = new Date(now.getFullYear(), now.getMonth() - 5, 1)
      end = new Date(now)
    }

    // Fetch completed treatments (revenue)
    const startISO = formatDateToISO(start)
    const endISO = formatDateToISO(end)

    let treatments: any[] = []
    let expenses: any[] = []
    let firstRecord: string | null = null

    if (shouldReturnConvexData('dashboard')) {
      const [convexTreatments, convexExpenses] = await Promise.all([
        listConvexDocumentsByClinic('treatments', clinicId),
        listConvexDocumentsByClinic('expenses', clinicId),
      ])
      firstRecord = firstRecordDate([
        ...convexTreatments.map((row: any) => row.treatment_date),
        ...convexExpenses.map((row: any) => row.expense_date),
      ], formatDateToISO(now))
      treatments = convexTreatments.filter((row: any) => {
        const treatmentDate = String(row.treatment_date || '')
        return row.status === 'completed' && treatmentDate >= startISO && treatmentDate <= endISO
      })
      expenses = convexExpenses.filter((row: any) => {
        const expenseDate = String(row.expense_date || '')
        return expenseDate >= startISO && expenseDate <= endISO
      })
    } else {
      const { data: treatmentRows, error: tErr } = await supabaseAdmin
        .from('treatments')
        .select('price_cents, amount_paid_cents, is_paid, is_refunded, treatment_date, status')
        .eq('clinic_id', clinicId)
        .eq('status', 'completed')
        .gte('treatment_date', startISO)
        .lte('treatment_date', endISO)

      if (tErr) throw tErr

      const { data: expenseRows, error: eErr } = await supabaseAdmin
        .from('expenses')
        .select('amount_cents, expense_date')
        .eq('clinic_id', clinicId)
        .gte('expense_date', startISO)
        .lte('expense_date', endISO)

      if (eErr) throw eErr
      treatments = treatmentRows || []
      expenses = expenseRows || []
    }

    const locale = (await getLocale()) === 'en' ? 'en' : 'es'
    const chartStart = parseLocalDate(resolveAllTimeStart(startISO, { today: formatDateToISO(now), firstRecord }))
    const periods = buildChartPeriods(chartStart, end, granularity, locale)
    const totals = new Map(periods.map(period => [period.key, { revenue: 0, expenses: 0 }]))

    for (const treatment of treatments) {
      const key = findBucketKey(periods, String(treatment.treatment_date || '').slice(0, 10))
      if (key) totals.get(key)!.revenue += collectedRevenueCents(treatment)
    }
    for (const expense of expenses) {
      const key = findBucketKey(periods, String(expense.expense_date || '').slice(0, 10))
      if (key) totals.get(key)!.expenses += expense.amount_cents || 0
    }

    // `month` is the label of the period, the name that the chart expects
    const result = periods.map(period => ({ month: period.label, ...totals.get(period.key)! }))

    return NextResponse.json({ revenue: result })
  } catch (err: any) {
    console.error('charts/revenue error', err)
    return NextResponse.json({ error: 'Failed to compute revenue chart' }, { status: 500 })
  }
}
