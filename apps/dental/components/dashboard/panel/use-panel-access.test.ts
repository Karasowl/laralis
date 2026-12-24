import { renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Permission } from '@/lib/permissions/types'
import { panelAccess, usePanelAccess } from './use-panel-access'

const clinic = { id: 'clinic', name: 'Centro' }
const state = vi.hoisted(() => ({ workspace: {} as Record<string, unknown>, permissions: {} as Record<string, unknown> }))
vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => state.workspace }))
vi.mock('@/hooks/use-permissions', () => ({ usePermissions: () => state.permissions }))

const accessWith = (...granted: Permission[]) => panelAccess((permission) => granted.includes(permission))

describe('panelAccess', () => {
  it('shows everything to who can do everything', () => {
    expect(Object.values(panelAccess(() => true)).every(Boolean)).toBe(true)
  })

  it('does not open the panel with a permission that fills none of its tabs', () => {
    expect(accessWith('expenses.view', 'fixed_costs.view', 'break_even.view').panel).toBe(false)
    expect(accessWith('campaigns.view').panel).toBe(false)
    expect(accessWith('financial_reports.view')).toMatchObject({ panel: true, reports: true })
  })

  it('opens it with only the marketing tab for who can read that one', () => {
    expect(accessWith('campaigns.view', 'expenses.view')).toMatchObject({ panel: true, reports: false, marketing: true })
  })

  it('asks for every cost behind the break-even point, one missing would be a zero', () => {
    expect(accessWith('break_even.view').breakEven).toBe(false)
    expect(accessWith('break_even.view', 'fixed_costs.view', 'assets.view')).toMatchObject({
      breakEven: true,
      reports: false,
    })
  })

  it('only offers to change the goal to who can read it and save it', () => {
    expect(accessWith('settings.edit').editGoal).toBe(false)
    expect(accessWith('settings.view').editGoal).toBe(false)
    expect(accessWith('settings.view', 'settings.edit').editGoal).toBe(true)
  })
})

describe('usePanelAccess', () => {
  beforeEach(() => {
    state.workspace = { user: { id: 'user' }, currentClinic: clinic, loading: false, error: null }
    state.permissions = { can: () => true, loading: false, error: null }
  })

  it('is ready with the clinic and the permissions', () => {
    const { result } = renderHook(() => usePanelAccess())
    expect(result.current).toMatchObject({ clinic, failed: false, loading: false })
  })

  it('waits for the clinic, which arrives after the workspace says it has loaded', () => {
    state.workspace = { ...state.workspace, currentClinic: null }
    const { result } = renderHook(() => usePanelAccess())
    expect(result.current).toMatchObject({ failed: false, loading: true })
  })

  it.each([
    ['permissions', () => { state.permissions = { ...state.permissions, error: 'Failed to fetch' } }],
    ['clinics', () => { state.workspace = { ...state.workspace, currentClinic: null, error: 'Failed to fetch' } }],
    ['session', () => { state.workspace = { user: null, currentClinic: null, loading: false, error: null } }],
  ])('says it failed when the %s could not be read, instead of loading forever', (_, fail) => {
    fail()
    const { result } = renderHook(() => usePanelAccess())
    expect(result.current).toMatchObject({ failed: true, loading: false })
  })

  it('does not call it a failure when the person signs out', () => {
    const { result, rerender } = renderHook(() => usePanelAccess())
    state.workspace = { user: null, currentClinic: null, loading: false, error: null }
    rerender()
    expect(result.current).toMatchObject({ failed: false, loading: true })
  })
})
