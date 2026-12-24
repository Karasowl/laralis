interface CountedExpense {
  expense_date?: string | null
  category?: string | null
  amount_cents?: number | null
}

function groupBy(expenses: CountedExpense[], keyOf: (expense: CountedExpense) => string) {
  const groups = new Map<string, { amount: number; count: number }>()
  for (const expense of expenses) {
    const { amount, count } = groups.get(keyOf(expense)) ?? { amount: 0, count: 0 }
    groups.set(keyOf(expense), { amount: amount + (expense.amount_cents || 0), count: count + 1 })
  }
  return Array.from(groups.entries())
}

/** What was spent in each category and in each month, the way the charts show it. */
export function expenseTotals(expenses: CountedExpense[]) {
  const total = expenses.reduce((sum, { amount_cents }) => sum + (amount_cents || 0), 0)
  return {
    by_category: groupBy(expenses, ({ category }) => category || 'Otros')
      .map(([category, { amount, count }]) => ({
        category, amount, count, percentage: total > 0 ? Math.round((amount / total) * 100) : 0,
      }))
      .sort((a, b) => b.amount - a.amount),
    by_month: groupBy(expenses, ({ expense_date }) => String(expense_date || '').slice(0, 7))
      .map(([month, group]) => ({ month, ...group }))
      .sort((a, b) => a.month.localeCompare(b.month)),
  }
}
