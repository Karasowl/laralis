import { NextResponse } from 'next/server'
import { getTranslations } from 'next-intl/server'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { withPermission } from '@/lib/middleware/with-permission'
import { withRouteContext } from '@/lib/api/route-handler'
import { createRouteLogger } from '@/lib/api/logger'
import { listConvexDocumentsByClinic } from '@/lib/convex/server';
import { shouldReturnConvexData } from '@/lib/data-backend';
import { calculatePercentageChange, prorateMonthlyAmountForRange } from '@/lib/calc/metrics'
import { CLINIC_TIME_ZONE } from '@/lib/ai/data-tools/values'
import { isFixedExpense } from '../expense-filters'

export const dynamic = 'force-dynamic'


type Severity = 'high' | 'medium' | 'low'
type AmountRow = { amount_cents: number | null }

export const GET = withPermission('expenses.view', async (request, context) =>
  withRouteContext(request, async ({ requestId }) => {
    const logger = createRouteLogger(requestId)
    try {
      const clinicId = context.clinicId

      let supplies: any[] = []
      let fixedCosts: any[] = []
      let expenses: any[] = []

      if (shouldReturnConvexData('expenses')) {
        ;[supplies, fixedCosts, expenses] = await Promise.all([
          listConvexDocumentsByClinic('supplies', clinicId),
          listConvexDocumentsByClinic('fixed_costs', clinicId),
          listConvexDocumentsByClinic('expenses', clinicId),
        ])
      } else {
        // Fetch supplies for low stock + price change insights
        const { data: supplyRows, error: suppliesError } = await supabaseAdmin
          .from('supplies')
          .select('id,name,category,stock_quantity,min_stock_alert,price_per_portion_cents,last_purchase_price_cents')
          .eq('clinic_id', clinicId)

        if (suppliesError) {
          logger.warn('expenses.alerts.supplies_fetch_warning', { error: suppliesError.message })
        }
        supplies = supplyRows || []
      }

      const lowStock = supplies
        .map(s => ({
          id: s.id,
          name: s.name,
          category: s.category,
          stock_quantity: s.stock_quantity ?? s.current_stock ?? 0,
          // Same default as the supplies screen
          min_stock_alert: s.min_stock_alert ?? s.min_stock ?? 10,
          clinic_id: clinicId,
          clinic_name: ''
        }))
        .filter(s => s.stock_quantity <= s.min_stock_alert)
        .sort((a, b) => a.stock_quantity - b.stock_quantity)

      // Both prices are for a whole box or presentation
      const priceChanges = supplies
        .filter(s => s.price_cents > 0 && s.last_purchase_price_cents > 0)
        .map(s => ({
          id: s.id,
          name: s.name,
          category: s.category,
          registered_price_cents: s.price_cents,
          last_purchase_price_cents: s.last_purchase_price_cents,
          price_change_percentage: Math.round(((s.last_purchase_price_cents - s.price_cents) / s.price_cents) * 100),
        }))
        .filter(p => Math.abs(p.price_change_percentage) >= 15)
        .sort((a, b) => Math.abs(b.price_change_percentage) - Math.abs(a.price_change_percentage))

      // Budget alert: the current month of the clinic, whose evening is already tomorrow in UTC
      const endDate = new Intl.DateTimeFormat('en-CA', { timeZone: CLINIC_TIME_ZONE }).format(new Date())
      const startDate = `${endDate.slice(0, 7)}-01`

      if (!shouldReturnConvexData('expenses')) {
        const { data: fixedCostRows, error: fcError } = await supabaseAdmin
          .from('fixed_costs')
          .select('amount_cents')
          .eq('clinic_id', clinicId)

        if (fcError) {
          logger.warn('expenses.alerts.fixed_costs_fetch_warning', { error: fcError.message })
        }
        fixedCosts = fixedCostRows || []

        const { data: expenseRows, error: expError } = await supabaseAdmin
          .from('expenses')
          .select('amount_cents,expense_date,is_variable')
          .eq('clinic_id', clinicId)
          .gte('expense_date', startDate)
          .lte('expense_date', endDate)

        if (expError) {
          logger.warn('expenses.alerts.expenses_fetch_warning', { error: expError.message })
        }
        expenses = expenseRows || []
      } else {
        expenses = expenses.filter((expense: any) => {
          const expenseDate = String(expense.expense_date || '')
          return expenseDate >= startDate && expenseDate <= endDate
        })
      }

      const monthlyPlanned = (fixedCosts || []).reduce((sum, r: AmountRow) => sum + (r.amount_cents || 0), 0)
      const planned = prorateMonthlyAmountForRange(monthlyPlanned, startDate, endDate)
      const actual = (expenses || [])
        .filter(isFixedExpense)
        .reduce((sum, r: AmountRow) => sum + (r.amount_cents || 0), 0)
      const variance = actual - planned
      const percentage = calculatePercentageChange(actual, planned)

      const budget_alerts: Array<{ type: string; message: string; severity: Severity; details: { planned: number; actual: number; variance: number; percentage: number } }> = []
      // Without expenses it would always say that the clinic is 100% below its budget
      if (planned > 0 && actual > 0 && variance !== 0 && percentage !== null) {
        const t = await getTranslations()
        budget_alerts.push({
          type: 'budget',
          message: t(variance > 0 ? 'expenses.alerts.budgetOver' : 'expenses.alerts.budgetUnder', { percentage: Math.abs(percentage) }),
          severity: variance < 0 ? 'low' : percentage >= 15 ? 'high' : 'medium',
          details: { planned, actual, variance, percentage }
        })
      }

      const budgetCount = (severity: Severity) => budget_alerts.filter(a => a.severity === severity).length
      const outOfStock = lowStock.filter(s => s.stock_quantity === 0).length
      const by_severity = {
        high: budgetCount('high') + outOfStock,
        medium: budgetCount('medium') + lowStock.length - outOfStock,
        low: budgetCount('low') + priceChanges.length,
      }

      const total_alerts = by_severity.high + by_severity.medium + by_severity.low

      return NextResponse.json({
        data: {
          low_stock: lowStock.slice(0, 5),
          low_stock_count: lowStock.length,
          price_changes: priceChanges.slice(0, 3),
          price_changes_count: priceChanges.length,
          budget_alerts,
          summary: { total_alerts, by_severity }
        }
      })
    } catch (error) {
      logger.error('expenses.alerts.unexpected_error', {
        error: error instanceof Error ? error.message : String(error),
      })
      return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
    }
  })
)
