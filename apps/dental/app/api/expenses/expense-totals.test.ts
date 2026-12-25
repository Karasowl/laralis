import { describe, expect, it } from 'vitest'
import { expenseTotals } from './expense-totals'

describe('expenseTotals', () => {
  it('adds up each category, the biggest first, and each month in order', () => {
    expect(expenseTotals([
      { expense_date: '2026-12-10', category: 'Servicios', amount_cents: 59900 },
      { expense_date: '2026-11-10', category: 'Servicios', amount_cents: 59900 },
      { expense_date: '2026-12-01', category: 'Otros', amount_cents: 1850000 },
      { expense_date: '2026-12-02', category: '', amount_cents: 30200 },
    ])).toEqual({
      by_category: [
        { category: 'Otros', amount: 1880200, count: 2, percentage: 94 },
        { category: 'Servicios', amount: 119800, count: 2, percentage: 6 },
      ],
      by_month: [
        { month: '2026-11', amount: 59900, count: 1 },
        { month: '2026-12', amount: 1940100, count: 3 },
      ],
    })
  })

  it('says nothing without expenses', () => {
    expect(expenseTotals([])).toEqual({ by_category: [], by_month: [] })
  })
})
