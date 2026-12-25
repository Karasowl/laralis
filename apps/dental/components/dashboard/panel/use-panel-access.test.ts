import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Permission } from '@/lib/permissions/types'
import { CLINICS_WAIT_MS, panelAccess, usePanelAccess } from './use-panel-access'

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
  const refreshClinics = vi.fn(async () => undefined)
  const waitForClinics = () => act(() => vi.advanceTimersByTimeAsync(CLINICS_WAIT_MS))

  beforeEach(() => {
    vi.useFakeTimers()
    refreshClinics.mockClear()
    state.workspace = {
      user: { id: 'user' }, workspace: { id: 'workspace' }, currentClinic: clinic, loading: false, error: null, refreshClinics,
    }
    state.permissions = { can: () => true, loading: false, error: null }
  })
  afterEach(() => { vi.useRealTimers() })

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
    ['session', () => { state.workspace = { user: null, workspace: null, currentClinic: null, loading: false, error: null } }],
  ])('says it failed when the %s could not be read, instead of loading forever', (_, fail) => {
    fail()
    const { result } = renderHook(() => usePanelAccess())
    expect(result.current).toMatchObject({ failed: true, loading: false })
  })

  it('does not call it a failure when the person signs out', async () => {
    const { result, rerender } = renderHook(() => usePanelAccess())
    state.workspace = { user: null, workspace: null, currentClinic: null, loading: false, error: null }
    rerender()
    await waitForClinics()
    expect(result.current).toMatchObject({ failed: false, noClinics: false, loading: true })
  })

  it('says that the workspace has no clinics, instead of loading forever', async () => {
    state.workspace = { ...state.workspace, currentClinic: null }
    // Without a clinic the server also denies the permissions
    state.permissions = { ...state.permissions, error: 'Clinic access denied' }
    const { result } = renderHook(() => usePanelAccess())
    expect(result.current).toMatchObject({ failed: false, noClinics: false, loading: true })
    await waitForClinics()
    expect(refreshClinics).toHaveBeenCalledTimes(1)
    expect(result.current).toMatchObject({ failed: false, noClinics: true, loading: false })
  })

  it('opens with the clinic that somebody created meanwhile', async () => {
    state.workspace = { ...state.workspace, currentClinic: null }
    refreshClinics.mockImplementationOnce(async () => { state.workspace = { ...state.workspace, currentClinic: clinic } })
    const { result } = renderHook(() => usePanelAccess())
    await waitForClinics()
    expect(result.current).toMatchObject({ clinic, failed: false, noClinics: false, loading: false })
  })

  it('does not ask for the clinics again when they arrive on time', async () => {
    state.workspace = { ...state.workspace, currentClinic: null }
    const { rerender } = renderHook(() => usePanelAccess())
    state.workspace = { ...state.workspace, currentClinic: clinic }
    rerender()
    await waitForClinics()
    expect(refreshClinics).not.toHaveBeenCalled()
  })

  it('says it failed, and not that there are none, when they could not be read the second time', async () => {
    state.workspace = { ...state.workspace, currentClinic: null }
    refreshClinics.mockImplementationOnce(async () => { state.workspace = { ...state.workspace, error: 'Failed to fetch' } })
    const { result } = renderHook(() => usePanelAccess())
    await waitForClinics()
    expect(result.current).toMatchObject({ failed: true, noClinics: false, loading: false })
  })
})
