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
  /** Equipment that was registered with this expense. */
  related_asset_id?: string | null
  /** It depends on the treatments. Some imported rows have it as text. */
  is_variable?: boolean | string | null
  amount_cents?: number | null
}

export interface CategoryVariance {
  category: string
  planned_cents: number
  actual_cents: number
  variance_cents: number
  variance_pct: number | null
}

/** An expense without the mark is fixed, which is how the form shows it */
export const isFixedExpense = (expense: Pick<ActualCost, 'is_variable'>) =>
  !expense.is_variable || expense.is_variable === 'false'

/**
 * Expenses that the plan of the month covers. The equipment that was bought is money spent, but the
 * monthly costs already have its wear, so its whole price would count twice.
 */
export const countsAgainstPlan = (expense: Pick<ActualCost, 'is_variable' | 'related_asset_id'>) =>
  isFixedExpense(expense) && !expense.related_asset_id

/** "Papelería" and "papeleria" are the same name. */
const plainName = (name: string) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

const SHARED_CATEGORIES = new Map([
  'Nómina', 'Renta', 'Marketing', 'Servicios', 'Mantenimiento', 'Limpieza', 'Insumos', 'Seguros', 'Software',
].map(name => [plainName(name), name]))

const sharedCategory = (name: string | null | undefined) => SHARED_CATEGORIES.get(plainName(normalizeCostCategory(name)))

/**
 * The most specific name decides when it is a known category. If it is not ("Asistente",
 * "Gas"), the general one does, so a planned cost meets the expenses of the same kind.
 */
const costKind = (specific: string | null | undefined, general: string | null | undefined): string =>
  sharedCategory(specific || general) ?? sharedCategory(general) ?? normalizeCostCategory(specific || general)

export const plannedCostCategory = (cost: PlannedCost) => costKind(cost.concept, cost.category)

/** The type decides, except "other", which is what the form has before anyone chooses. */
const actualCostCategory = (cost: ActualCost): string =>
  sharedCategory(cost.expense_category) ?? costKind(cost.subcategory, cost.category)

/** The expenses that the plan does not cover are left out here, so every screen compares the same ones. */
export function comparePlannedVsActual(planned: PlannedCost[], actual: ActualCost[]) {
  // The first name that appears, usually the one of the plan, is the one of the row
  const names = new Map<string, string>()
  const sumByCategory = <T extends { amount_cents?: number | null }>(rows: T[], categoryOf: (row: T) => string) => {
    const totals = new Map<string, number>()
    for (const row of rows) {
      const category = categoryOf(row)
      const key = plainName(category)
      if (!names.has(key)) names.set(key, category)
      totals.set(key, (totals.get(key) || 0) + (Number(row.amount_cents) || 0))
    }
    return totals
  }

  const plannedTotals = sumByCategory(planned, plannedCostCategory)
  const linkedCategory = new Map(planned.map(cost => [cost.id, plannedCostCategory(cost)]))
  const actualTotals = sumByCategory(actual.filter(countsAgainstPlan), cost =>
    (cost.related_fixed_cost_id && linkedCategory.get(cost.related_fixed_cost_id)) || actualCostCategory(cost))
  const total = (totals: Map<string, number>) => Array.from(totals.values()).reduce((sum, cents) => sum + cents, 0)
  const plannedCents = total(plannedTotals)
  const actualCents = total(actualTotals)

  const breakdown: CategoryVariance[] = Array.from(names, ([key, category]) => {
    const plannedInCategory = plannedTotals.get(key) || 0
    const actualInCategory = actualTotals.get(key) || 0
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
