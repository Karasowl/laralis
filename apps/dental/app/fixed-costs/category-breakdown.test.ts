import { describe, expect, it } from 'vitest'
import { groupByCategory } from './category-breakdown'

const names: Record<string, string> = { rent: 'Renta', salaries: 'Salarios' }
const labelOf = (category: string) => names[category] ?? category

describe('groupByCategory', () => {
  it('joins the costs that show the same name, stored as a code or as a text', () => {
    const lines = groupByCategory([
      { category: 'salaries', amount_cents: 1200000 },
      { category: 'rent', amount_cents: 1850000 },
      { category: 'Salarios', amount_cents: 300000 },
      { category: 'salarios ', amount_cents: 50000 },
    ], labelOf)
    expect(lines.map((line) => [line.label, line.totalCents])).toEqual([
      ['Renta', 1850000],
      ['Salarios', 1550000],
    ])
  })

  it('leaves out the categories without amount', () => {
    expect(groupByCategory([{ category: 'rent', amount_cents: 0 }], labelOf)).toEqual([])
    expect(groupByCategory([], labelOf)).toEqual([])
  })
})
