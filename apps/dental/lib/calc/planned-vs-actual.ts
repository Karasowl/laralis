/**
 * Planned fixed costs against the fixed expenses that were registered, in cents.
 */
import { formatDateToISO, parseLocalDate } from '@/lib/date-utils'
import { amountOfMonth, type DatedCost } from './fixed-costs'
import { calculatePercentageChange, isUnchosenCategory, normalizeCostCategory } from './metrics'
import { isOutsidePayment } from './outside-work'
import type { Period } from './period'

export interface PlannedCost extends DatedCost {
  id?: string | null
  /** Words of the person: "Asistente", "Local del centro". */
  concept?: string | null
  /** Category chosen from the list: salaries, rent, utilities. */
  category?: string | null
}

export interface ActualCost {
  description?: string | null
  vendor?: string | null
  category?: string | null
  subcategory?: string | null
  /** Type that the person chose for this expense: rent, salaries, other. */
  expense_category?: string | null
  /** Fixed cost that the person chose for this expense. */
  related_fixed_cost_id?: string | null
  /** Equipment that was registered with this expense. */
  related_asset_id?: string | null
  /** The equipment that it registered was deleted from the assets later. */
  bought_asset?: boolean | null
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

/** Months that the dates touch, as YYYY-MM. None when `from` is after `to`. */
export function monthsOf({ from, to }: Period): string[] {
  const start = parseLocalDate(from)
  const end = parseLocalDate(to)
  if (!(start <= end)) return []
  const count = (end.getFullYear() - start.getFullYear()) * 12 + end.getMonth() - start.getMonth() + 1
  return Array.from({ length: count }, (_, index) =>
    formatDateToISO(new Date(start.getFullYear(), start.getMonth() + index, 1)).slice(0, 7))
}

/**
 * Plan of the dates: what each fixed cost adds up in the months that they touch, with what it cost
 * in each one. A month counts whole although the dates only take a part of it. The rent and the
 * salaries are paid at once, so sharing them by days would warn about a month that is going well.
 */
export function plannedCostsOf<T extends PlannedCost>(costs: T[], period: Period): Array<T & { amount_cents: number }> {
  const months = monthsOf(period)
  return costs.map(cost => ({
    ...cost,
    amount_cents: months.reduce((sum, month) => sum + (amountOfMonth(cost, month) ?? 0), 0),
  }))
}

/** An expense without the mark is fixed, which is how the form shows it */
export const isFixedExpense = (expense: Pick<ActualCost, 'is_variable'>) =>
  !expense.is_variable || expense.is_variable === 'false'

/**
 * Expenses that the plan of the month covers. The equipment that was bought is money spent, but the
 * monthly costs already have its wear, so its whole price would count twice. A lab or a specialist is
 * paid for each treatment, also when nobody marked it, unless the person linked it to a fixed cost.
 */
export const countsAgainstPlan = (expense: ActualCost) =>
  isFixedExpense(expense) && !expense.related_asset_id && !expense.bought_asset
  && (Boolean(expense.related_fixed_cost_id) || !isOutsidePayment(expense))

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

/** "Insumos" written as the concept of an expense that was left in "Others". */
const saysSupplies = (cost: ActualCost) =>
  !cost.subcategory && isUnchosenCategory(cost.category) && /\binsumos?\b/i.test(cost.description || '')

/** The type decides, except "other", which is what the form has before anyone chooses. */
const actualCostCategory = (cost: ActualCost): string =>
  sharedCategory(cost.expense_category) ?? (saysSupplies(cost) ? 'Insumos' : costKind(cost.subcategory, cost.category))

/**
 * The expenses that the plan does not cover are left out here, so every screen compares the same ones.
 * The supplies are a cost of the treatments, also when nobody marked them, unless the plan has some.
 */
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
  const plansSupplies = planned.some(cost => plannedCostCategory(cost) === 'Insumos')
  const covered = actual.filter(cost => countsAgainstPlan(cost)
    && (plansSupplies || Boolean(cost.related_fixed_cost_id) || actualCostCategory(cost) !== 'Insumos'))
  const actualTotals = sumByCategory(covered, cost =>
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
