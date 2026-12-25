import type { ReactNode } from 'react'
import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { panelAccess } from '@/components/dashboard/panel/use-panel-access'
import type { Permission } from '@/lib/permissions/types'
import { finishJump, pressSamePage, router, SlowBrowser } from '@/tests/helpers/slow-router'
import DashboardPage from './page'

const state = vi.hoisted(() => ({ current: {} as Record<string, unknown> }))

vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/' }))
vi.mock('@/components/dashboard/panel/use-panel-access', async (original) => ({
  ...(await original<typeof import('@/components/dashboard/panel/use-panel-access')>()),
  usePanelAccess: () => state.current,
}))
vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => ({ currentClinic: null }) }))
vi.mock('@/components/layouts/AppLayout', () => ({
  AppLayout: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}))
vi.mock('@/components/ui/smart-filters', () => ({ SmartFilters: () => <p>filters</p> }))
vi.mock('@/components/dashboard/panel/OverviewTab', () => ({ OverviewTab: () => <p>summary</p> }))
vi.mock('@/components/dashboard/panel/OverviewCharts', () => ({}))

const show = (loading: boolean, ...granted: Permission[]) => {
  state.current = {
    clinic: loading ? null : { id: 'clinic', name: 'Centro' },
    loading,
    failed: false,
    noClinics: false,
    access: panelAccess((permission) => granted.includes(permission)),
  }
  return <DashboardPage />
}

describe('DashboardPage', () => {
  beforeEach(() => { router.replace.mockClear() })

  it('never paints the panel for who works in the treatments', async () => {
    const { rerender } = render(show(true), { wrapper: SlowBrowser })
    expect(screen.queryByRole('heading')).toBeNull()
    expect(screen.queryByRole('tab')).toBeNull()
    expect(screen.getByText('loading')).toBeTruthy()

    rerender(show(false, 'treatments.view', 'expenses.view'))
    expect(screen.queryByRole('heading')).toBeNull()
    expect(screen.queryByText('title')).toBeNull()
    expect(router.replace.mock.calls).toEqual([['/treatments']])

    // Not even when they press the logo before the treatments arrive
    await pressSamePage()
    expect(screen.queryByRole('heading')).toBeNull()
    expect(router.replace).toHaveBeenCalledTimes(2)
    await finishJump()
    expect(screen.queryByText('loading')).toBeNull()
  })

  it('opens the summary to who can see the money', async () => {
    render(show(false, 'treatments.view', 'financial_reports.view'))
    expect(await screen.findByText('summary')).toBeTruthy()
    expect(screen.getAllByRole('tab')).toHaveLength(4)
    expect(router.replace).not.toHaveBeenCalled()
  })

  it('opens the tab that the address asks for, and the summary when it does not exist', async () => {
    const selected = () => screen.getByRole('tab', { selected: true }).textContent
    window.history.replaceState(null, '', '/?tab=marketing')
    const { unmount } = render(show(false, 'treatments.view', 'financial_reports.view', 'campaigns.view'))
    expect(selected()).toBe('tabs.marketing')
    unmount()
    window.history.replaceState(null, '', '/?tab=nothing')
    render(show(false, 'treatments.view', 'financial_reports.view'))
    expect(selected()).toBe('tabs.overview')
    window.history.replaceState(null, '', '/')
  })

  it('explains it to who can see neither the money nor the treatments', () => {
    render(show(false, 'expenses.view'))
    expect(screen.getAllByText('***')).toHaveLength(4)
    expect(router.replace).not.toHaveBeenCalled()
  })
})
