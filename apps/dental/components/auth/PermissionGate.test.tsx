import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PermissionGate } from './PermissionGate'

const answer = vi.hoisted(() => ({ current: {} as Record<string, unknown> }))
vi.mock('@/hooks/use-permissions', () => ({ usePermissions: () => answer.current }))

const refetch = vi.fn()
const withAnswer = (allowed: boolean, error: string | null) => {
  answer.current = { canAll: () => allowed, canAny: () => allowed, loading: false, error, refetch }
}
const show = () => render(
  <PermissionGate permission="expenses.view" fallbackType="message">Lista de gastos</PermissionGate>
)

describe('PermissionGate', () => {
  beforeEach(() => refetch.mockClear())

  it('says no to who has no permission', () => {
    withAnswer(false, null)
    show()

    expect(screen.getByText('denied.title')).toBeTruthy()
    expect(screen.queryByText('Lista de gastos')).toBeNull()
  })

  it('does not say no when the permissions could not be read, and lets the person try again', () => {
    withAnswer(false, 'Internal server error')
    show()

    expect(screen.queryByText('denied.title')).toBeNull()
    expect(screen.queryByText('Lista de gastos')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'retry' }))
    expect(refetch).toHaveBeenCalledTimes(1)
  })
})
