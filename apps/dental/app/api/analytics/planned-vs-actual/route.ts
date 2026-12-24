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
import { ALL_TIME_START, firstActivityDate, monthsCoverage, plannedCostsPeriod } from '@/lib/calc/period'
import {
  comparePlannedVsActual,
  countsAgainstPlan,
  monthsOf,
  plannedCostsOf,
  type ActualCost,
  type PlannedCost,
} from '@/lib/calc/planned-vs-actual'
import { listConvexDocumentsByClinic } from '@/lib/convex/server'
import { shouldReturnConvexData } from '@/lib/data-backend'
import { toClinicDateISO } from '@/lib/date-utils'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type ImportedRecord = Record<string, any>

interface PlanRows {
  /** Monthly fixed costs, used for pricing. */
  fixedCosts: PlannedCost[]
  /** Expenses of the period that the plan covers. */
  expenses: ActualCost[]
  /** Day of the first treatment or expense of the clinic. */
  firstRecord: string | null
}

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
      return countsAgainstPlan(row) && (!startDate || date >= startDate) && (!endDate || date <= endDate)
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
    .is('related_asset_id', null)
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
    const today = toClinicDateISO()
    const planned = plannedCostsPeriod(
      { from: startDate || ALL_TIME_START, to: endDate || today },
      { today, firstRecord }
    )
    const plannedCosts = plannedCostsOf(fixedCosts, planned)

    const t = await getTranslations('dashboard.plannedVsActual')
    const comparison = comparePlannedVsActual(plannedCosts, expenses)

    return NextResponse.json({
      ...comparison,
      category_breakdown: comparison.category_breakdown.map(item => ({
        ...item,
        category: CATEGORY_KEYS[item.category] ? t(`categories.${CATEGORY_KEYS[item.category]}`) : item.category,
      })),
      // The plan is of whole months, so the card says how many and whether the dates take them all
      planned_months: monthsOf(planned).length,
      coverage: monthsCoverage(planned, today),
      period: {
        start: startDate || null,
        end: endDate || null,
      },
      planned_count: plannedCosts.length,
      actual_count: expenses.length,
    })
  } catch (error) {
    console.error('Error in GET /api/analytics/planned-vs-actual:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
})
