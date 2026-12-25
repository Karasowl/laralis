import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BreakEvenNumbers } from '@/components/dashboard/panel/break-even'
import { PanelCurrencyProvider } from '@/components/dashboard/panel/PanelCurrency'
import { ContributionAnalysis } from './ContributionAnalysis'

vi.mock('next-intl', () => ({
  useLocale: () => 'es',
  useTranslations: () => (key: string, values?: Record<string, string>) => (
    values ? `${key}: ${Object.values(values).join(' | ')}` : key
  ),
}))
vi.mock('@/contexts/workspace-context', () => ({
  useWorkspace: () => ({ currentClinic: { id: 'clinic', currency: 'PEN', locale: 'es-PE' } }),
}))

afterEach(() => { vi.unstubAllGlobals() })

describe('ContributionAnalysis', () => {
  it('writes what is left of every hundred in the money of the clinic', () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})))
    render(
      <PanelCurrencyProvider>
        <ContributionAnalysis numbers={{ variableCostPercentage: 35, contributionMargin: 65 } as BreakEvenNumbers} />
      </PanelCurrencyProvider>
    )
    const text = screen.getByText(/sections\.contributionPerHundred/).textContent?.replace(/\s/g, ' ')
    expect(text).toBe('sections.contributionPerHundred: S/ 100.00 | S/ 65.00')
  })

  it('does not say where the variable cost comes from while another one is being tried out', () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})))
    const numbers = { variableCostPercentage: 35, contributionMargin: 65 } as BreakEvenNumbers
    const show = (variableCostPercentage?: number) => (
      <PanelCurrencyProvider>
        <ContributionAnalysis numbers={numbers} variableCostPercentage={variableCostPercentage} />
      </PanelCurrencyProvider>
    )
    const { rerender } = render(show(35))
    expect(screen.getByText('sections.costBreakdownEstimate: 35.0%')).toBeTruthy()
    rerender(show(40))
    expect(screen.queryByText(/costBreakdownEstimate/)).toBeNull()
  })
})
