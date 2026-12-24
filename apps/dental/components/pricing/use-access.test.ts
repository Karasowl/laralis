import { renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useAccess } from './use-access'

const known = vi.hoisted(() => ({ value: {} as Record<string, unknown> }))
vi.mock('@/hooks/use-permissions', () => ({ usePermissions: () => known.value }))

const accessWith = (granted: string[], state: { loading?: boolean; error?: string | null } = {}) => {
  known.value = { loading: false, error: null, ...state, can: (permission: string) => granted.includes(permission) }
  return renderHook(() => useAccess()).result.current
}

describe('useAccess', () => {
  it('allows nothing until the role of the person is known', () => {
    const access = accessWith([], { loading: true })
    expect(access.loading).toBe(true)
    expect(access.allowed('services.view')).toBe(false)
  })

  it('follows the role of the person', () => {
    const { allowed, loading } = accessWith(['services.view'])
    expect(loading).toBe(false)
    expect((['services.view', 'services.edit', 'services.delete'] as const).map(allowed)).toEqual([true, false, false])
  })

  it('does not deny the screen to its owner when the signal drops or the server fails', () => {
    const { allowed } = accessWith([], { error: 'Failed to fetch' })
    expect((['services.view', 'services.edit'] as const).map(allowed)).toEqual([true, true])
  })
})
