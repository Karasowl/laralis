import { NextResponse } from 'next/server'
import { z } from 'zod'

export const dynamic = 'force-dynamic'


import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { withPermission } from '@/lib/middleware/with-permission'
import { listConvexDocumentsByClinic } from '@/lib/convex/server'
import { shouldReturnConvexData } from '@/lib/data-backend'
import { collectedRevenueCents } from '@/lib/calc/metrics'
import { elapsedDaysPeriod, firstRecordDate, plannedCostsPeriod } from '@/lib/calc/period'
import { clinicToday, formatDateToISO, parseLocalDate } from '@/lib/date-utils'

type ImportedRecord = Record<string, any>

function normalizeConvexRecord(row: ImportedRecord) {
  const { _id, _creationTime, legacyId, legacyTable, convex_created_at, convex_updated_at, convex_snapshot_source, ...rest } = row
  return rest
}

const querySchema = z.object({
  clinicId: z.string().optional(),
  period: z.enum(['month', 'quarter', 'year']).optional(),
  from: z.string().optional(),
  to: z.string().optional(),
})

function startOfMonth(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), 1)
}

function startOfQuarter(date: Date) {
  const quarter = Math.floor(date.getMonth() / 3)
  return new Date(date.getFullYear(), quarter * 3, 1)
}

function startOfYear(date: Date) {
  return new Date(date.getFullYear(), 0, 1)
}

function formatISO(date: Date) {
  return formatDateToISO(date)
}

export const GET = withPermission('financial_reports.view', async (request, context) => {
  try {
    const searchParams = Object.fromEntries(request.nextUrl.searchParams.entries())
    const parsed = querySchema.safeParse(searchParams)

    if (!parsed.success) {
      const message = parsed.error.errors.map(err => err.message).join(', ')
      return NextResponse.json({ error: 'Invalid query parameters', message }, { status: 400 })
    }

    const { period = 'month', from, to } = parsed.data
    const clinicId = context.clinicId
    const now = clinicToday()

    let rangeStart: Date
    let rangeEnd: Date

    if (from && to) {
      rangeStart = parseLocalDate(from)
      rangeEnd = parseLocalDate(to)
    } else {
      // Whole, like the filters of the dashboard: the same treatments in both screens
      switch (period) {
        case 'quarter':
          rangeStart = startOfQuarter(now)
          rangeEnd = new Date(rangeStart.getFullYear(), rangeStart.getMonth() + 3, 0)
          break
        case 'year':
          rangeStart = startOfYear(now)
          rangeEnd = new Date(rangeStart.getFullYear(), 11, 31)
          break
        case 'month':
        default:
          rangeStart = startOfMonth(now)
          rangeEnd = new Date(rangeStart.getFullYear(), rangeStart.getMonth() + 1, 0)
          break
      }
    }

    if (Number.isNaN(rangeStart.getTime()) || Number.isNaN(rangeEnd.getTime())) {
      return NextResponse.json({ error: 'Invalid date range' }, { status: 400 })
    }

    const startISO = formatISO(rangeStart)
    const endISO = formatISO(rangeEnd)

    const todayISO = formatISO(now)
    const countDays = (from: string, to: string) =>
      Math.max(1, Math.round((parseLocalDate(to).getTime() - parseLocalDate(from).getTime()) / 86_400_000) + 1)

    if (shouldReturnConvexData('treatments')) {
      const [treatmentRows, expenseRows] = await Promise.all([
        listConvexDocumentsByClinic('treatments', clinicId, 10000),
        listConvexDocumentsByClinic('expenses', clinicId, 10000),
      ])
      const convexTreatments = treatmentRows.map((row: ImportedRecord) => normalizeConvexRecord(row))

      // Replicate Supabase filters: status === 'completed' and treatment_date within [startISO, endISO]
      // (treatment_date is YYYY-MM-DD so lexicographic comparison matches gte/lte semantics)
      const completed = convexTreatments.filter((row: any) => {
        const treatmentDate = String(row.treatment_date || '')
        return row.status === 'completed' && treatmentDate >= startISO && treatmentDate <= endISO
      })

      const completedPaid = completed.filter((row: any) => collectedRevenueCents(row) > 0)

      const totalCents = completedPaid.reduce((sum, row: any) => sum + collectedRevenueCents(row), 0)
      const count = completedPaid.length
      const completedDates = convexTreatments
        .filter(row => row.status === 'completed')
        .map(row => String(row.treatment_date || '').slice(0, 10))
      // Days that have not come yet, or before the first patient, do not lower the average
      const elapsed = elapsedDaysPeriod({ from: startISO, to: endISO }, {
        today: todayISO,
        firstRecord: firstRecordDate(completedDates, todayISO),
        workedToday: completedDates.includes(todayISO),
      })
      const planned = plannedCostsPeriod({ from: startISO, to: endISO }, {
        today: todayISO,
        // The same first record as the planned costs of the dashboard
        firstRecord: firstRecordDate([
          ...convexTreatments.map(row => row.treatment_date as string),
          ...expenseRows.map((row: ImportedRecord) => row.expense_date),
        ], todayISO),
      })
      const days = countDays(elapsed.from, elapsed.to)

      return NextResponse.json({
        data: {
          clinicId,
          period,
          range: { from: startISO, to: endISO },
          // From this day the clinic has fixed costs to pay
          active_from: planned.from,
          // Days of the range that already happened, to measure the pace
          elapsed_from: elapsed.from,
          elapsed_to: elapsed.to,
          total_cents: totalCents,
          completed_count: count,
          average_daily_cents: Math.round(totalCents / days),
          days,
        },
      })
    }

    const { data: treatments, error } = await supabaseAdmin
      .from('treatments')
      .select('price_cents, amount_paid_cents, is_paid, is_refunded, treatment_date, status')
      .eq('clinic_id', clinicId)
      .eq('status', 'completed')
      .gte('treatment_date', startISO)
      .lte('treatment_date', endISO)

    if (error) {
      console.error('[reports/revenue] Failed to fetch treatments', error)
      return NextResponse.json({ error: 'Failed to fetch treatments', message: error.message }, { status: 500 })
    }

    const completed = Array.isArray(treatments) ? treatments : []
    const completedPaid = completed.filter((row: any) => collectedRevenueCents(row) > 0)

    const totalCents = completedPaid.reduce((sum, row: any) => sum + collectedRevenueCents(row), 0)
    const count = completedPaid.length
    const days = countDays(startISO, endISO)
    const averageDailyCents = Math.round(totalCents / days)

    return NextResponse.json({
      data: {
        clinicId,
        period,
        range: { from: startISO, to: endISO },
        total_cents: totalCents,
        completed_count: count,
        average_daily_cents: averageDailyCents,
        days,
      },
    })
  } catch (error) {
    console.error('Unexpected error in GET /api/reports/revenue:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
})
