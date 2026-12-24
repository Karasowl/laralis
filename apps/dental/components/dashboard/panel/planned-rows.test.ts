import { describe, expect, it } from 'vitest'
import { normalizeCostCategory } from '@/lib/calc/metrics'
import { EXPENSE_CATEGORIES, EXPENSE_SUBCATEGORIES } from '@/lib/types/expenses'
import en from '@/messages/en.json'
import enExpenses from '@/messages/expenses.en.json'
import es from '@/messages/es.json'
import esExpenses from '@/messages/expenses.es.json'
import { buildPlannedRows, categoryMessage } from './planned-rows'

const category = (name: string, planned: number, actual: number) => ({
  category: name,
  planned_cents: planned,
  actual_cents: actual,
  variance_cents: actual - planned,
  variance_pct: null,
})

describe('buildPlannedRows', () => {
  it('shows every category while they fit', () => {
    const rows = buildPlannedRows([category('Renta', 1_000_000, 0), category('Software', 0, 50_000)])
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({ category: 'Renta', plannedCents: 1_000_000, varianceCents: -1_000_000 })
  })

  it('adds up the rest so the list matches the totals', () => {
    const breakdown = Array.from({ length: 9 }, (_, index) => category(`C${index}`, 10_000, index * 1_000))
    const rows = buildPlannedRows(breakdown)
    expect(rows).toHaveLength(6)
    expect(rows[5]).toMatchObject({ category: '', categories: 4 })
    expect(rows.reduce((sum, row) => sum + row.plannedCents, 0)).toBe(90_000)
    expect(rows.reduce((sum, row) => sum + row.actualCents, 0)).toBe(36_000)
  })

  it('has no rows without categories', () => {
    expect(buildPlannedRows([])).toEqual([])
  })
})

describe('categoryMessage', () => {
  const read = (messages: object, path: string) =>
    path.split('.').reduce<unknown>((part, key) => (part as Record<string, unknown> | undefined)?.[key], messages)

  it('translates everything that the expense form offers, as the route names it', () => {
    const offered = [...Object.values(EXPENSE_CATEGORIES), ...Object.values(EXPENSE_SUBCATEGORIES)]
    for (const name of offered.map(normalizeCostCategory)) {
      const message = categoryMessage(name)
      expect(message, name).not.toBeNull()
      expect(read({ ...es, ...esExpenses }, message!), name).toBeTypeOf('string')
      expect(read({ ...en, ...enExpenses }, message!), name).toBeTypeOf('string')
    }
  })

  it('leaves the names that the clinic typed as they are', () => {
    expect(categoryMessage('Café para la sala')).toBeNull()
    expect(categoryMessage('unknown')).toBeNull()
  })
})
