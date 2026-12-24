import type { CategoryVariance } from '@/hooks/use-planned-vs-actual'

export interface PlannedRow {
  /** Category as the route sends it. Empty in the row that adds up the rest. */
  category: string
  plannedCents: number
  actualCents: number
  varianceCents: number
  /** How many categories this row adds up. */
  categories: number
}

const MAX_ROWS = 6

/**
 * Categories with the biggest difference first. The rest go together in a last
 * row, so the list always adds up to the totals of the card.
 */
export function buildPlannedRows(breakdown: CategoryVariance[], maxRows = MAX_ROWS): PlannedRow[] {
  const rows = breakdown.map((item) => ({
    category: item.category,
    plannedCents: item.planned_cents,
    actualCents: item.actual_cents,
    varianceCents: item.variance_cents,
    categories: 1,
  }))
  if (rows.length <= maxRows) return rows

  const rest = rows.slice(maxRows - 1)
  return [
    ...rows.slice(0, maxRows - 1),
    rest.reduce((sum, row) => ({
      category: '',
      plannedCents: sum.plannedCents + row.plannedCents,
      actualCents: sum.actualCents + row.actualCents,
      varianceCents: sum.varianceCents + row.varianceCents,
      categories: sum.categories + 1,
    }), { category: '', plannedCents: 0, actualCents: 0, varianceCents: 0, categories: 0 }),
  ]
}
