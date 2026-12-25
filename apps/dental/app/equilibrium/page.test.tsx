import type { ReactNode } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import EquilibriumPage from './page'

const state = vi.hoisted(() => ({
  clinic: { id: 'clinic', name: 'Centro' },
  loading: false,
  failed: false,
  noClinics: false,
  access: { breakEven: true, reports: true, settings: true, services: true, editGoal: true },
}))

vi.mock('@/components/dashboard/panel/use-panel-access', () => ({ usePanelAccess: () => state }))
vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => ({ currentClinic: state.clinic }) }))
vi.mock('@/components/layouts/AppLayout', () => ({
  AppLayout: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}))

const ANSWERS: Record<string, unknown> = {
  '/api/fixed-costs': { data: [{ amount_cents: 4_680_000 }] },
  '/api/assets/summary': { data: { monthly_depreciation_cents: 200_000 } },
  '/api/settings/time': { data: { work_days: 26, hours_per_day: 8, real_pct: 75, monthly_goal_cents: null } },
  '/api/equilibrium/variable-cost': { data: { variableCostPercentage: 35 } },
  '/api/reports/revenue': { data: { total_cents: 7_775_000 } },
}

const asked = () => vi.mocked(fetch).mock.calls.map(([address]) => String(address).split('?')[0])

beforeEach(() => {
  Object.assign(state, {
    clinic: { id: 'clinic', name: 'Centro' },
    noClinics: false,
    access: { breakEven: true, reports: true, settings: true, services: true, editGoal: true },
  })
  vi.stubGlobal('fetch', vi.fn(async (address: string) => new Response(JSON.stringify(ANSWERS[address.split('?')[0]] ?? {}))))
})
afterEach(() => { vi.unstubAllGlobals() })

describe('EquilibriumPage', () => {
  it('shows the progress of the month to who can read the income', async () => {
    render(<EquilibriumPage />)
    expect(await screen.findByText('$48,800.00')).toBeTruthy()
    expect(screen.getByText('$77,750.00')).toBeTruthy()
  })

  it('keeps the costs and the goal, without a progress at zero, for who cannot', async () => {
    state.access.reports = false
    render(<EquilibriumPage />)
    expect(await screen.findByText('$48,800.00')).toBeTruthy()
    expect(asked()).not.toContain('/api/reports/revenue')
    expect(screen.queryByText('$0.00')).toBeNull()
  })

  it('asks for nothing when the costs cannot be read', () => {
    state.access.breakEven = false
    render(<EquilibriumPage />)
    expect(fetch).not.toHaveBeenCalled()
    expect(screen.getByText('description')).toBeTruthy()
  })

  it('says that there are no clinics instead of closing the door', () => {
    Object.assign(state, { clinic: null, noClinics: true })
    render(<EquilibriumPage />)
    expect(screen.getByRole('link', { name: 'goToClinics' })).toBeTruthy()
    expect(screen.queryByText('description')).toBeNull()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('takes the person to the value that is wrong, in the middle of the screen', async () => {
    const scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView
    render(<EquilibriumPage />)
    await screen.findByText('$48,800.00')
    const workDays = document.getElementById('simulation-workDays') as HTMLInputElement
    fireEvent.change(workDays, { target: { value: '45' } })
    fireEvent.click(screen.getByText('simulation.apply'))
    expect(document.activeElement).toBe(workDays)
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'center' })
    expect(scrollIntoView.mock.contexts[0]).toBe(workDays)
    expect(screen.getByText('validation.workDays')).toBeTruthy()
  })
})
