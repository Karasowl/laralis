/**
 * Analytics: Planned vs Actual Costs
 *
 * GET /api/analytics/planned-vs-actual
 * Compares planned fixed costs (used for pricing) vs actual expenses
 *
 * This is a UNIQUE differentiator vs competitors:
 * - Most apps only track actual expenses
 * - Laralis shows variance between what you PLANNED (fixed_costs for pricing)
 *   and what you ACTUALLY spent (expenses)
 * - Helps identify cost overruns and optimize pricing
 *
 * Query params:
 * - clinic_id (required)
 * - start_date (optional, YYYY-MM-DD)
 * - end_date (optional, YYYY-MM-DD)
 */

import { NextResponse } from 'next/server'
import { getTranslations } from 'next-intl/server'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { withPermission } from '@/lib/middleware/with-permission'
import { prorateMonthlyAmountForRange } from '@/lib/calc/metrics'
import { firstActivityDate, plannedCostsPeriod } from '@/lib/calc/period'
import { comparePlannedVsActual, type ActualCost, type PlannedCost } from '@/lib/calc/planned-vs-actual'
import { listConvexDocumentsByClinic } from '@/lib/convex/server'
import { shouldReturnConvexData } from '@/lib/data-backend'
import { parseLocalDate, toClinicDateISO } from '@/lib/date-utils'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type ImportedRecord = Record<string, any>

interface PlanRows {
  /** Monthly fixed costs, used for pricing. */
  fixedCosts: PlannedCost[]
  /** Fixed expenses (is_variable === false) of the period. */
  expenses: ActualCost[]
  /** Day of the first treatment or expense of the clinic. */
  firstRecord: string | null
}

/** Strictly false: an empty value is not a fixed expense. 0 and "false" come from old rows. */
const isFixedExpense = (value: unknown) => value === false || value === 0 || value === 'false'

async function getPlanRowsFromConvex(
  clinicId: string,
  startDate: string | null,
  endDate: string | null
): Promise<PlanRows> {
  const [fixedCosts, expenses, treatments] = await Promise.all([
    listConvexDocumentsByClinic('fixed_costs', clinicId, 10000) as Promise<ImportedRecord[]>,
    listConvexDocumentsByClinic('expenses', clinicId, 10000) as Promise<ImportedRecord[]>,
    listConvexDocumentsByClinic('treatments', clinicId, 10000) as Promise<ImportedRecord[]>,
  ])

  return {
    fixedCosts,
    expenses: expenses.filter(row => {
      const date = String(row.expense_date || '')
      return isFixedExpense(row.is_variable) && (!startDate || date >= startDate) && (!endDate || date <= endDate)
    }),
    firstRecord: firstActivityDate(treatments, expenses, toClinicDateISO()),
  }
}

async function getPlanRowsFromSupabase(
  clinicId: string,
  startDate: string | null,
  endDate: string | null
): Promise<PlanRows> {
  let expensesQuery = supabaseAdmin
    .from('expenses')
    .select('category, amount_cents, subcategory, expense_category, related_fixed_cost_id')
    .eq('clinic_id', clinicId)
    .eq('is_variable', false)
  if (startDate) expensesQuery = expensesQuery.gte('expense_date', startDate)
  if (endDate) expensesQuery = expensesQuery.lte('expense_date', endDate)

  const [fixedCosts, expenses] = await Promise.all([
    supabaseAdmin.from('fixed_costs').select('id, concept, category, amount_cents').eq('clinic_id', clinicId),
    expensesQuery,
  ])
  if (fixedCosts.error) throw fixedCosts.error
  if (expenses.error) throw expenses.error

  return { fixedCosts: fixedCosts.data || [], expenses: expenses.data || [], firstRecord: startDate }
}

/** Keys of the messages for the categories that Laralis recognizes. */
const CATEGORY_KEYS: Record<string, string> = {
  'Nómina': 'payroll',
  'Renta': 'rent',
  'Marketing': 'marketing',
  'Servicios': 'utilities',
  'Mantenimiento': 'maintenance',
  'Limpieza': 'cleaning',
  'Insumos': 'supplies',
  'Seguros': 'insurance',
  'Software': 'software',
  'Sin categoría': 'none',
}

export const GET = withPermission('financial_reports.view', async (request, context) => {
  try {
    const searchParams = request.nextUrl.searchParams
    const startDate = searchParams.get('start_date')
    const endDate = searchParams.get('end_date')
    const clinicId = context.clinicId

    // This route reads two domains: fixed_costs (planned) + expenses (actual).
    // Only serve from Convex when BOTH are flipped to Convex, so we never mix a
    // Convex planned side with a stale Supabase actual side (or vice versa).
    const useConvex = shouldReturnConvexData('fixed_costs') && shouldReturnConvexData('expenses')
    const { fixedCosts, expenses, firstRecord } = useConvex
      ? await getPlanRowsFromConvex(clinicId, startDate, endDate)
      : await getPlanRowsFromSupabase(clinicId, startDate, endDate)

    // "All time" does not plan the rent of the years before the clinic had records
    const planned = startDate && endDate
      ? plannedCostsPeriod({ from: startDate, to: endDate }, { today: toClinicDateISO(), firstRecord })
      : null
    const plannedCosts = fixedCosts.map(cost => ({
      ...cost,
      amount_cents: planned
        ? prorateMonthlyAmountForRange(cost.amount_cents || 0, planned.from, planned.to)
        : cost.amount_cents || 0,
    }))

    const t = await getTranslations('dashboard.plannedVsActual')
    const comparison = comparePlannedVsActual(plannedCosts, expenses)
    const variance = comparison.total_variance_cents
    // In a few days the rent of the month looks like an excess, and it is not
    const isPartOfAMonth = startDate && endDate
      && parseLocalDate(endDate).getTime() - parseLocalDate(startDate).getTime() < 27 * 86_400_000
    const insight = isPartOfAMonth ? 'partial' : variance > 0 ? 'over' : variance < 0 ? 'under' : 'onTrack'

    return NextResponse.json({
      ...comparison,
      category_breakdown: comparison.category_breakdown.map(item => ({
        ...item,
        category: CATEGORY_KEYS[item.category] ? t(`categories.${CATEGORY_KEYS[item.category]}`) : item.category,
      })),
      period: {
        start: startDate || null,
        end: endDate || null,
      },
      planned_count: plannedCosts.length,
      actual_count: expenses.length,
      metadata: {
        description: 'Planned (fixed_costs for pricing) vs Actual (expenses where is_variable=false)',
        insight: t(`insight.${insight}`)
      }
    })
  } catch (error) {
    console.error('Error in GET /api/analytics/planned-vs-actual:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
})
