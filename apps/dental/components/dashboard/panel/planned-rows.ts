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

// The route groups the costs with these Spanish names
const GROUPED_CATEGORIES: Record<string, string> = {
  'Nómina': 'payroll',
  'Renta': 'rent',
  'Marketing': 'marketing',
  'Servicios': 'utilities',
  'Luz, agua e internet': 'utilities',
  'Mantenimiento': 'maintenance',
  'Limpieza': 'cleaning',
  'Insumos': 'supplies',
  'Seguros': 'insurance',
  'Software': 'software',
  'Sin categoría': 'uncategorized',
}

// The ones of the expense form that it leaves as they are. Their messages have the same name, without accents
const FORM_CATEGORIES = ['equipos', 'administrativos', 'otros']
const FORM_SUBCATEGORIES = [
  'dental', 'mobiliario', 'tecnologia', 'herramientas', 'anestesia', 'proteccion', 'gas', 'instalaciones',
  'eventos', 'papeleria', 'contabilidad', 'legal', 'beneficios', 'capacitacion',
]

/** Message of a category that comes with the app. Null for the ones that the clinic typed. */
export function categoryMessage(name: string): string | null {
  const grouped = GROUPED_CATEGORIES[name]
  if (grouped) return `dashboard.plannedVsActual.categories.${grouped}`
  const key = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  if (FORM_CATEGORIES.includes(key)) return `expenses.categories.${key}`
  return FORM_SUBCATEGORIES.includes(key) ? `expenses.subcategories.${key}` : null
}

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
