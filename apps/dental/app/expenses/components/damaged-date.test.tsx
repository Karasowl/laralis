import { render, renderHook, screen } from '@testing-library/react'
import { describe, it, vi } from 'vitest'
import type { ExpenseWithRelations } from '@/lib/types/expenses'
import { ExpenseCharts } from './ExpenseCharts'
import { useExpenseColumns } from './ExpenseColumns'

vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key, useLocale: () => 'es' }))

/** Lara and other programs could store any text as the date, and one of them closed the whole screen */
describe('an expense with a date that is not in the calendar', () => {
  it.each(['2026-13-45', '24/12/2026', 'ayer', '2026-02-31'])('shows %s as it is stored', (stored) => {
    const { result } = renderHook(() => useExpenseColumns({ onEdit: vi.fn(), onDelete: vi.fn(), onArrived: vi.fn() }))
    for (const columns of [result.current.columns, result.current.mobileColumns]) {
      const date = columns.find(({ key }) => key === 'expense_date')!
      const { unmount } = render(<>{date.render!(stored, { expense_date: stored } as ExpenseWithRelations, 0)}</>)
      screen.getByText(stored)
      unmount()
    }
  })

  it('keeps the chart of the months', () => {
    const month = (name: string) => ({ month: name, amount: 100, count: 1 })
    render(<ExpenseCharts categoryBreakdown={[]} monthlyBreakdown={['2026-13', 'ayer', '2026-12'].map(month)} getCategoryLabel={String} t={(key) => key} />)
    for (const text of ['2026-13', 'ayer', /diciembre de 2026/i]) screen.getByText(text)
  })
})
