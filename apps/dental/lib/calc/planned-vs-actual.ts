/**
 * Planned fixed costs against the fixed expenses that were registered, in cents.
 */
import { calculatePercentageChange, normalizeCostCategory } from './metrics'

export interface PlannedCost {
  /** Words of the person: "Asistente", "Local del centro". */
  concept?: string | null
  /** Category chosen from the list: salaries, rent, utilities. */
  category?: string | null
  amount_cents?: number | null
}

export interface ActualCost {
  category?: string | null
  subcategory?: string | null
  amount_cents?: number | null
}

export interface CategoryVariance {
  category: string
  planned_cents: number
  actual_cents: number
  variance_cents: number
  variance_pct: number | null
}

const SHARED_CATEGORIES = new Set([
  'Nómina', 'Renta', 'Marketing', 'Servicios', 'Mantenimiento', 'Limpieza', 'Insumos', 'Seguros', 'Software',
])

/**
 * The concept decides when it names a known category. If it does not ("Asistente"), the
 * category of the cost does, so it meets the expenses of the same kind.
 */
export function plannedCostCategory(cost: PlannedCost): string {
  const byConcept = normalizeCostCategory(cost.concept)
  if (SHARED_CATEGORIES.has(byConcept)) return byConcept
  const byCategory = normalizeCostCategory(cost.category)
  return SHARED_CATEGORIES.has(byCategory) ? byCategory : byConcept
}

function sumByCategory<T extends { amount_cents?: number | null }>(
  rows: T[],
  categoryOf: (row: T) => string
): Map<string, number> {
  const totals = new Map<string, number>()
  for (const row of rows) {
    const category = categoryOf(row)
    totals.set(category, (totals.get(category) || 0) + (Number(row.amount_cents) || 0))
  }
  return totals
}

export function comparePlannedVsActual(planned: PlannedCost[], actual: ActualCost[]) {
  const plannedTotals = sumByCategory(planned, plannedCostCategory)
  const actualTotals = sumByCategory(actual, cost => normalizeCostCategory(cost.subcategory || cost.category))
  const total = (totals: Map<string, number>) => Array.from(totals.values()).reduce((sum, cents) => sum + cents, 0)
  const plannedCents = total(plannedTotals)
  const actualCents = total(actualTotals)

  const categories = Array.from(new Set([...Array.from(plannedTotals.keys()), ...Array.from(actualTotals.keys())]))
  const breakdown: CategoryVariance[] = categories.map(category => {
    const plannedInCategory = plannedTotals.get(category) || 0
    const actualInCategory = actualTotals.get(category) || 0
    return {
      category,
      planned_cents: plannedInCategory,
      actual_cents: actualInCategory,
      variance_cents: actualInCategory - plannedInCategory,
      variance_pct: calculatePercentageChange(actualInCategory, plannedInCategory),
    }
  })

  return {
    total_planned_cents: plannedCents,
    total_actual_cents: actualCents,
    total_variance_cents: actualCents - plannedCents,
    total_variance_pct: calculatePercentageChange(actualCents, plannedCents),
    category_breakdown: breakdown.sort((a, b) => Math.abs(b.variance_cents) - Math.abs(a.variance_cents)),
  }
}
