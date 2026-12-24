import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { withPermission } from '@/lib/middleware/with-permission'
import { withRouteContext } from '@/lib/api/route-handler'
import { createRouteLogger } from '@/lib/api/logger'
import { listConvexDocumentsByClinic } from '@/lib/convex/server';
import { shouldReturnConvexData } from '@/lib/data-backend';
import { calculatePercentageChange, prorateMonthlyAmountForRange } from '@/lib/calc/metrics'
import { ALL_TIME_START, firstActivityDate, plannedCostsPeriod } from '@/lib/calc/period'
import { toClinicDateISO } from '@/lib/date-utils'
import { isFixedExpense, matchesExpenseFilters, readExpenseFilters } from '../expense-filters'
import { expenseTotals } from '../expense-totals'

export const dynamic = 'force-dynamic'

/** The plan of open dates ends with the current month. */
const NO_END = '9999-12-31'

export const GET = withPermission('expenses.view', async (request, context) =>
  withRouteContext(request, async ({ requestId }) => {
    const logger = createRouteLogger(requestId)
    try {
      const { searchParams } = new URL(request.url)
      const clinicId = context.clinicId
      const startDate = searchParams.get('start_date')
      const endDate = searchParams.get('end_date')
      const today = toClinicDateISO()
      const planned = { from: startDate || ALL_TIME_START, to: endDate || NO_END }

      // The charts follow every filter of the list. The plan covers all the fixed costs of the
      // clinic, so it can only be compared with all the expenses of those dates.
      let expenses: any[] = []
      let periodExpenses: any[] = []
      let fixedCosts: any[] = []
      let firstRecord: string | null

      if (shouldReturnConvexData('expenses')) {
        const [convexExpenses, convexFixedCosts] = await Promise.all([
          listConvexDocumentsByClinic('expenses', clinicId),
          listConvexDocumentsByClinic('fixed_costs', clinicId),
        ])
        const { start_date, end_date, ...otherFilters } = readExpenseFilters(searchParams)
        periodExpenses = convexExpenses.filter((expense: any) => matchesExpenseFilters(expense, { start_date, end_date }))
        expenses = periodExpenses.filter((expense: any) => matchesExpenseFilters(expense, otherFilters))
        fixedCosts = convexFixedCosts
        firstRecord = firstActivityDate([], convexExpenses as any[], today)
        // The treatments only matter to a plan that begins before the first expense
        if (!firstRecord || planned.from < firstRecord) {
          const treatments = await listConvexDocumentsByClinic('treatments', clinicId) as any[]
          firstRecord = firstActivityDate(treatments, convexExpenses as any[], today)
        }
      } else {
        // Build expenses query within date range
        let q = supabaseAdmin
          .from('expenses')
          .select('expense_date, category, amount_cents, is_variable')
          .eq('clinic_id', clinicId)

        if (startDate) q = q.gte('expense_date', startDate)
        if (endDate) q = q.lte('expense_date', endDate)

        const { data, error } = await q
        if (error) {
          logger.error('expenses.stats.fetch_expenses_failed', { error: error.message })
          return NextResponse.json({ error: 'Failed to fetch expenses' }, { status: 500 })
        }

        expenses = data || []
        periodExpenses = expenses
        firstRecord = firstActivityDate([], periodExpenses, today)

        const { data: fixedCostRows, error: fcError } = await supabaseAdmin
          .from('fixed_costs')
          .select('amount_cents')
          .eq('clinic_id', clinicId)
        if (fcError) {
          logger.warn('expenses.stats.fixed_costs_fetch_warning', { error: fcError.message })
        }
        fixedCosts = fixedCostRows || []
      }

      const totalCents = (expenses || []).reduce((sum, e) => sum + (e.amount_cents || 0), 0)
      const totalCount = expenses.length

      const monthlyPlannedCents = (fixedCosts || []).reduce((sum, f) => sum + (f.amount_cents || 0), 0)
      // The same months as in the panel, or each screen would say another plan for the same dates
      const period = plannedCostsPeriod(planned, { today, firstRecord })
      const plannedCents = prorateMonthlyAmountForRange(monthlyPlannedCents, period.from, period.to)

      // CRITICAL: Only compare FIXED expenses against planned fixed costs
      // Variable expenses are excluded because they are tied to treatments.
      const fixedExpensesCents = periodExpenses
        .filter(isFixedExpense)
        .reduce((sum, e) => sum + (e.amount_cents || 0), 0)

      const varianceCents = fixedExpensesCents - plannedCents
      const variancePct = calculatePercentageChange(fixedExpensesCents, plannedCents)

      return NextResponse.json({
        data: {
          total_amount: Math.round(totalCents),
          total_count: totalCount,
          ...expenseTotals(expenses),
          vs_fixed_costs: {
            // There can be a budget and no plan, in the dates before the clinic had records
            configured: monthlyPlannedCents > 0,
            planned: Math.round(plannedCents),
            actual: Math.round(fixedExpensesCents),
            variance: Math.round(varianceCents),
            variance_percentage: variancePct,
          },
        },
      })
    } catch (error) {
      logger.error('expenses.stats.unexpected_error', {
        error: error instanceof Error ? error.message : String(error),
      })
      return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
    }
  })
)
