import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { ExpenseStats, ExpenseWithRelations } from '@/lib/types/expenses'
import { ExpenseSummary } from './ExpenseSummary'

const expenses = [
  { id: 'e1', amount_cents: 1850000, is_recurring: true },
  { id: 'e2', amount_cents: 5, is_recurring: false },
] as ExpenseWithRelations[]
const stats = {
  vs_fixed_costs: { configured: true, planned: 3375050, actual: 1850005, variance: -1525045, variance_percentage: -45.2 },
} as ExpenseStats

describe('ExpenseSummary', () => {
  it('adds up the expenses and compares them with the plan', () => {
    render(<ExpenseSummary expenses={expenses} listLoading={false} listFailed={false} stats={stats} statsLoading={false} />)
    for (const amount of ['$18,500.05', '-$15,250.45', '1']) screen.getByText(amount)
  })

  it('asks for the plan only when the clinic has no fixed costs, not in dates without one', () => {
    const empty = { planned: 0, actual: 0, variance: 0, variance_percentage: null }
    const show = (configured: boolean) => (
      <ExpenseSummary expenses={[]} listLoading={false} listFailed={false} statsLoading={false}
        stats={{ vs_fixed_costs: { ...empty, configured } } as ExpenseStats} />
    )
    const { rerender } = render(show(true))
    screen.getByText('summary.varianceNoReference')
    expect(screen.queryByText('summary.planNotConfiguredTitle')).toBeNull()
    rerender(show(false))
    screen.getByText('summary.planNotConfiguredTitle')
  })

  it.each([
    { state: 'loading', loading: true, failed: false },
    { state: 'failed', loading: false, failed: true },
  ])('does not say zero nor ask for a plan while it is $state', ({ loading, failed }) => {
    render(<ExpenseSummary expenses={[]} listLoading={loading} listFailed={failed} stats={null} statsLoading={loading} />)
    for (const wrong of ['$0.00', '0', 'summary.planNotConfiguredTitle']) expect(screen.queryByText(wrong)).toBeNull()
  })
})
