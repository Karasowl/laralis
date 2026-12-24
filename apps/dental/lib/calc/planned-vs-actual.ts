/**
 * Planned fixed costs against the fixed expenses that were registered, in cents.
 */
import { calculatePercentageChange, normalizeCostCategory } from './metrics'

export interface PlannedCost {
  id?: string | null
  /** Words of the person: "Asistente", "Local del centro". */
  concept?: string | null
  /** Category chosen from the list: salaries, rent, utilities. */
  category?: string | null
  amount_cents?: number | null
}

export interface ActualCost {
  category?: string | null
  subcategory?: string | null
  /** Type that the person chose for this expense: rent, salaries, other. */
  expense_category?: string | null
  /** Fixed cost that the person chose for this expense. */
  related_fixed_cost_id?: string | null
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
 * The most specific name decides when it is a known category. If it is not ("Asistente",
 * "Gas"), the general one does, so a planned cost meets the expenses of the same kind.
 */
function costKind(specific: string | null | undefined, general: string | null | undefined): string {
  const bySpecific = normalizeCostCategory(specific || general)
  if (SHARED_CATEGORIES.has(bySpecific)) return bySpecific
  const byGeneral = normalizeCostCategory(general)
  return SHARED_CATEGORIES.has(byGeneral) ? byGeneral : bySpecific
}

export const plannedCostCategory = (cost: PlannedCost) => costKind(cost.concept, cost.category)

/** The type decides, except "other", which is what the form has before anyone chooses. */
function actualCostCategory(cost: ActualCost): string {
  const byType = normalizeCostCategory(cost.expense_category)
  return SHARED_CATEGORIES.has(byType) ? byType : costKind(cost.subcategory, cost.category)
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
  const linkedCategory = new Map(planned.map(cost => [cost.id, plannedCostCategory(cost)]))
  const actualTotals = sumByCategory(actual, cost =>
    (cost.related_fixed_cost_id && linkedCategory.get(cost.related_fixed_cost_id)) || actualCostCategory(cost))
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
