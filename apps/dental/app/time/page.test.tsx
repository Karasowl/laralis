import type { ReactNode } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import TimeSettingsPage from './page'

const time = vi.hoisted(() => ({ current: {} as Record<string, unknown>, options: {} }))

vi.mock('@/components/layouts/AppLayout', () => ({ AppLayout: ({ children }: { children: ReactNode }) => <main>{children}</main> }))
vi.mock('@/components/pricing/use-access', () => ({ useAccess: () => ({ loading: false, allowed: () => true }) }))
vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => ({ currentClinic: { id: 'A' }, clinics: [], loading: false }) }))
vi.mock('@/hooks/use-time-settings', () => ({
  useTimeSettings: (options: object) => {
    time.options = options
    return time.current
  },
}))
vi.mock('@/hooks/use-categories', () => ({
  useCategories: (type: string) => ({
    categories: type === 'fixed_costs' ? [{ clinic_id: null, name: 'rent', display_name: 'Alquiler' }] : [],
  }),
}))

const refreshData = vi.fn(async () => true)

beforeEach(() => {
  refreshData.mockReset()
  time.current = {
    settings: { work_days: 22, hours_per_day: 8, real_pct: 80 },
    calculations: { realHoursMonth: 140.8, fixedCostPerMinuteCents: 424, fixedCostPerHourCents: 25440 },
    fixedCosts: [],
    assetsDepreciation: 210000,
    totalFixedCosts: 3585050,
    hasRecord: true,
    costsAvailable: true,
    settingsRead: true,
    ready: true,
    loading: false,
    error: null,
    refreshData,
  }
})

describe('Time screen', () => {
  it('asks for its figures again when the person comes back to the tab', () => {
    render(<TimeSettingsPage />)
    expect(time.options).toEqual({ clinicId: 'A', refreshOnReturn: true })
  })

  it('keeps the keyboard on the button that reads everything again, and reads only once', async () => {
    let end: (updated: boolean) => void = () => {}
    refreshData.mockImplementationOnce(() => new Promise((resolve) => { end = resolve }))
    render(<TimeSettingsPage />)
    const button = screen.getByRole('button', { name: 'refresh' })

    fireEvent.click(button)
    fireEvent.click(button)
    expect(refreshData).toHaveBeenCalledTimes(1)
    // The browser takes the keyboard away from a disabled button and does not give it back
    expect(button.hasAttribute('disabled')).toBe(false)
    expect(button.getAttribute('aria-disabled')).toBe('true')

    await act(async () => end(true))
    expect(button.getAttribute('aria-disabled')).toBe('false')
  })

  it('says that the fixed costs are missing when they add up to zero', () => {
    time.current = { ...time.current, totalFixedCosts: 0, assetsDepreciation: 0 }
    render(<TimeSettingsPage />)
    expect(screen.queryByText('fixed_costs_missing')).not.toBeNull()
  })

  it('says that the marked weekdays are not the written days, for who saved them like that', () => {
    const manual = { monday: true, tuesday: false, wednesday: true, thursday: false, friday: true, saturday: false, sunday: false }
    const settings = (work_days: number) => ({
      work_days, hours_per_day: 8, real_pct: 80, working_days_config: { manual, detected: null, useHistorical: false },
    })
    time.current = { ...time.current, settings: settings(22) }
    const { rerender } = render(<TimeSettingsPage />)
    expect(screen.queryByText('days_differ')).not.toBeNull()
    time.current = { ...time.current, settings: settings(13) }
    rerender(<TimeSettingsPage />)
    expect(screen.queryByText('days_differ')).toBeNull()
  })

  it('does not say it when there are costs, nor when they are not known', () => {
    const { rerender } = render(<TimeSettingsPage />)
    expect(screen.queryByText('fixed_costs_missing')).toBeNull()
    time.current = { ...time.current, totalFixedCosts: 0, assetsDepreciation: 0, costsAvailable: false }
    rerender(<TimeSettingsPage />)
    expect(screen.queryByText('fixed_costs_missing')).toBeNull()
  })

  it('calls a category the same whether the cost holds its code or its name, like the Fixed costs screen', () => {
    time.current = {
      ...time.current,
      fixedCosts: [
        { id: 'c1', concept: 'Consultorio', category: 'rent', amount_cents: 1850000 },
        { id: 'c2', concept: 'Bodega', category: 'Alquiler', amount_cents: 200000 },
        { id: 'c3', concept: 'Estacionamiento', category: 'Pensión del auto', amount_cents: 90000 },
      ],
    }
    render(<TimeSettingsPage />)
    expect(screen.getAllByText('Alquiler')).toHaveLength(2)
    expect(screen.queryByText('Pensión del auto')).not.toBeNull()
  })
})
