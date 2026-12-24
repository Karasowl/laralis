import { describe, expect, it } from 'vitest'
import { buildPlannedRows } from './planned-rows'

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
