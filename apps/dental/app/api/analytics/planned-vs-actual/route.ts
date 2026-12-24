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
import { firstRecordDate, plannedCostsPeriod } from '@/lib/calc/period'
import { toClinicDateISO } from '@/lib/date-utils'
import { listConvexDocumentsByClinic } from '@/lib/convex/server'
import { shouldReturnConvexData } from '@/lib/data-backend'
import {
  calculatePercentageChange,
  normalizeCostCategory,
  prorateMonthlyAmountForRange,
} from '@/lib/calc/metrics'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

interface PlannedCost {
  concept: string
  amount_cents: number
}

interface ActualExpense {
  category: string
  amount_cents: number
  subcategory?: string
}

interface CategoryVariance {
  category: string
  planned_cents: number
  actual_cents: number
  variance_cents: number
  variance_pct: number | null
}

type ImportedRecord = Record<string, any>

/** Advice under the comparison, in the language of the app. */
async function varianceInsight(varianceCents: number): Promise<string> {
  const t = await getTranslations('dashboard.plannedVsActual.insight')
  if (varianceCents > 0) return t('over')
  return varianceCents < 0 ? t('under') : t('onTrack')
}

/**
 * Strip Convex internal fields so rows match the Supabase shape exactly.
 */
function normalizeConvexRecord(row: ImportedRecord) {
  const { _id, _creationTime, legacyId, legacyTable, convex_created_at, convex_updated_at, convex_snapshot_source, ...rest } = row
  return rest
}

/**
 * Convex read path: fetch the SAME tables (fixed_costs, expenses) the Supabase
 * path uses and apply the SAME JS filtering / aggregation. No relational joins
 * are involved (both tables are read flat). Money stays in integer cents.
 *
 * Mirrors the Supabase branch exactly:
 * - fixed_costs: clinic-scoped, no date filter (planned side, used for pricing)
 * - expenses: clinic-scoped, is_variable === false, optional YYYY-MM-DD date
 *   range (lexicographic-safe), summed/grouped identically.
 */
async function getPlannedVsActualFromConvex(
  clinicId: string,
  startDate: string | null,
  endDate: string | null
) {
  const [fixedCostsRows, expensesRows, treatmentsRows] = await Promise.all([
    listConvexDocumentsByClinic('fixed_costs', clinicId, 10000) as Promise<ImportedRecord[]>,
    listConvexDocumentsByClinic('expenses', clinicId, 10000) as Promise<ImportedRecord[]>,
    listConvexDocumentsByClinic('treatments', clinicId, 10000) as Promise<ImportedRecord[]>,
  ])

  // ===== 1. PLANNED fixed costs (configured for pricing) =====
  // "All time" does not plan the rent of the years before the clinic had records
  const today = toClinicDateISO()
  const planned = startDate && endDate
    ? plannedCostsPeriod({ from: startDate, to: endDate }, {
        today,
        firstRecord: firstRecordDate([
          ...(expensesRows || []).map(row => row.expense_date),
          ...(treatmentsRows || []).map(row => row.treatment_date),
        ], today),
      })
    : null
  const fixedCosts = (fixedCostsRows || []).map(normalizeConvexRecord) as PlannedCost[]
  const plannedCosts = fixedCosts.map(cost => ({
    ...cost,
    amount_cents: planned
      ? prorateMonthlyAmountForRange(cost.amount_cents || 0, planned.from, planned.to)
      : cost.amount_cents || 0,
  }))

  const totalPlannedCents = plannedCosts.reduce(
    (sum, cost) => sum + (cost.amount_cents || 0),
    0
  )

  // ===== 2. ACTUAL fixed costs (expenses where is_variable === false) =====
  const expenses = (expensesRows || [])
    .map(normalizeConvexRecord)
    // Convex reliably stores real booleans, so `is_variable === false` already
    // matches the Supabase `.eq('is_variable', false)` branch. We harden the
    // check against migration type drift (0/1 or "false" strings) while keeping
    // the same "strict false, exclude NULL/undefined" semantics Supabase enforces.
    .filter((row) => {
      const value = row.is_variable
      if (value === null || value === undefined) return false
      return value === false || value === 0 || value === 'false'
    })
    .filter((row) => {
      const expenseDate = String(row.expense_date || '')
      if (startDate && expenseDate < startDate) return false
      if (endDate && expenseDate > endDate) return false
      return true
    }) as ActualExpense[]

  const totalActualCents = expenses.reduce(
    (sum, exp) => sum + (exp.amount_cents || 0),
    0
  )

  // ===== 3. Calculate variance =====
  const totalVarianceCents = totalActualCents - totalPlannedCents
  const totalVariancePct = calculatePercentageChange(totalActualCents, totalPlannedCents)

  // ===== 4. Breakdown by category =====
  const plannedByCategory: Record<string, number> = {}
  plannedCosts.forEach((cost) => {
    const category = normalizeCostCategory(cost.concept)
    plannedByCategory[category] = (plannedByCategory[category] || 0) + (cost.amount_cents || 0)
  })

  const actualByCategory: Record<string, number> = {}
  expenses.forEach((exp) => {
    const category = normalizeCostCategory(exp.subcategory || exp.category)
    actualByCategory[category] = (actualByCategory[category] || 0) + (exp.amount_cents || 0)
  })

  const allCategories = new Set([
    ...Object.keys(plannedByCategory),
    ...Object.keys(actualByCategory)
  ])

  const categoryBreakdown: CategoryVariance[] = Array.from(allCategories).map((category) => {
    const planned = plannedByCategory[category] || 0
    const actual = actualByCategory[category] || 0
    const variance = actual - planned
    const variancePct = calculatePercentageChange(actual, planned)

    return {
      category,
      planned_cents: planned,
      actual_cents: actual,
      variance_cents: variance,
      variance_pct: variancePct
    }
  })

  categoryBreakdown.sort((a, b) =>
    Math.abs(b.variance_cents) - Math.abs(a.variance_cents)
  )

  return {
    total_planned_cents: totalPlannedCents,
    total_actual_cents: totalActualCents,
    total_variance_cents: totalVarianceCents,
    total_variance_pct: totalVariancePct,
    category_breakdown: categoryBreakdown,
    period: {
      start: startDate || null,
      end: endDate || null,
    },
    planned_count: plannedCosts.length || 0,
    actual_count: expenses.length || 0,
    metadata: {
      description: 'Planned (fixed_costs for pricing) vs Actual (expenses where is_variable=false)',
      insight: await varianceInsight(totalVarianceCents)
    }
  }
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
    if (shouldReturnConvexData('fixed_costs') && shouldReturnConvexData('expenses')) {
      const data = await getPlannedVsActualFromConvex(clinicId, startDate, endDate)
      return NextResponse.json(data)
    }

    // ===== 1. Get PLANNED fixed costs (configured for pricing) =====
    const { data: fixedCosts, error: fixedCostsError } = await supabaseAdmin
      .from('fixed_costs')
      .select('concept, amount_cents')
      .eq('clinic_id', clinicId)

    if (fixedCostsError) {
      throw fixedCostsError
    }

    const plannedCosts = ((fixedCosts as PlannedCost[]) || []).map(cost => ({
      ...cost,
      amount_cents: startDate && endDate
        ? prorateMonthlyAmountForRange(cost.amount_cents || 0, startDate, endDate)
        : cost.amount_cents || 0,
    }))

    const totalPlannedCents = plannedCosts.reduce(
      (sum, cost) => sum + (cost.amount_cents || 0),
      0
    ) || 0

    // ===== 2. Get ACTUAL fixed costs (from expenses where is_variable = false) =====
    let expensesQuery = supabaseAdmin
      .from('expenses')
      .select('category, amount_cents, subcategory')
      .eq('clinic_id', clinicId)
      .eq('is_variable', false) // Only fixed costs

    if (startDate) {
      expensesQuery = expensesQuery.gte('expense_date', startDate)
    }
    if (endDate) {
      expensesQuery = expensesQuery.lte('expense_date', endDate)
    }

    const { data: expenses, error: expensesError } = await expensesQuery

    if (expensesError) {
      throw expensesError
    }

    const totalActualCents = (expenses as ActualExpense[])?.reduce(
      (sum, exp) => sum + (exp.amount_cents || 0),
      0
    ) || 0

    // ===== 3. Calculate variance =====
    const totalVarianceCents = totalActualCents - totalPlannedCents
    const totalVariancePct = calculatePercentageChange(totalActualCents, totalPlannedCents)

    // ===== 4. Breakdown by category =====
    // Group planned costs by concept
    const plannedByCategory: Record<string, number> = {}
      ; plannedCosts.forEach((cost) => {
        const category = normalizeCostCategory(cost.concept)
        plannedByCategory[category] = (plannedByCategory[category] || 0) + (cost.amount_cents || 0)
      })

    // Group actual expenses by subcategory (or fallback to category)
    const actualByCategory: Record<string, number> = {}
      ; (expenses as ActualExpense[])?.forEach((exp) => {
        const category = normalizeCostCategory(exp.subcategory || exp.category)
        actualByCategory[category] = (actualByCategory[category] || 0) + (exp.amount_cents || 0)
      })

    // Combine and calculate variance per category
    const allCategories = new Set([
      ...Object.keys(plannedByCategory),
      ...Object.keys(actualByCategory)
    ])

    const categoryBreakdown: CategoryVariance[] = Array.from(allCategories).map((category) => {
      const planned = plannedByCategory[category] || 0
      const actual = actualByCategory[category] || 0
      const variance = actual - planned
      const variancePct = calculatePercentageChange(actual, planned)

      return {
        category,
        planned_cents: planned,
        actual_cents: actual,
        variance_cents: variance,
        variance_pct: variancePct
      }
    })

    // Sort by absolute variance (largest first)
    categoryBreakdown.sort((a, b) =>
      Math.abs(b.variance_cents) - Math.abs(a.variance_cents)
    )

    // ===== 5. Return Response =====
    return NextResponse.json({
      total_planned_cents: totalPlannedCents,
      total_actual_cents: totalActualCents,
      total_variance_cents: totalVarianceCents,
      total_variance_pct: totalVariancePct,
      category_breakdown: categoryBreakdown,
      period: {
        start: startDate || null,
        end: endDate || null,
      },
      planned_count: plannedCosts.length,
      actual_count: expenses?.length || 0,
      metadata: {
        description: 'Planned (fixed_costs for pricing) vs Actual (expenses where is_variable=false)',
        insight: await varianceInsight(totalVarianceCents)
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
