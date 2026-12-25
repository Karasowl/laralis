import { render, renderHook, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import type { ExpenseWithRelations } from '@/lib/types/expenses'
import { useExpenseColumns } from './ExpenseColumns'

vi.mock('next-intl', () => ({
  useTranslations: () => Object.assign((key: string) => key, { has: () => false }),
  useLocale: () => 'es',
}))

/** The menus of two expenses without a description had the same name, and only the eyes could tell them apart */
it.each([
  [{ description: 'Guantes', vendor: 'Depósito Sur', category: 'Laboratorio' }, 'actions: Guantes'],
  [{ description: '', vendor: 'Depósito Sur', category: 'Laboratorio' }, 'actions: Depósito Sur'],
  [{ description: '', vendor: '', category: 'Laboratorio' }, 'actions: Laboratorio'],
])('names the menu of %o', (expense, name) => {
  const { result } = renderHook(() => useExpenseColumns({ onEdit: vi.fn(), onDelete: vi.fn(), onArrived: vi.fn() }))
  for (const columns of [result.current.columns, result.current.mobileColumns]) {
    const menu = columns.find(({ key }) => key === 'actions')!
    const { unmount } = render(<>{menu.render!(undefined, expense as ExpenseWithRelations, 0)}</>)
    expect(screen.getByRole('button').getAttribute('aria-label')).toBe(name)
    unmount()
  }
})
