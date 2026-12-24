import type { ReactNode } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import FixedCostsPage from './page'

vi.mock('@/components/layouts/AppLayout', () => ({ AppLayout: ({ children }: { children: ReactNode }) => <main>{children}</main> }))
const access = vi.hoisted(() => ({ loading: false, allowed: (permission: string) => Boolean(permission) }))
vi.mock('@/components/pricing/use-access', () => ({ useAccess: () => access }))
vi.mock('@/components/pricing/use-screen-clinic', () => ({ useScreenClinic: () => ({ id: 'A' }) }))
vi.mock('@/app/assets/use-setup-step', () => ({ useSetupStep: () => () => false }))
vi.mock('@/hooks/use-categories', () => ({ useCategories: () => ({ categories: [] }) }))
const costs = vi.hoisted(() => ({ current: {} as Record<string, unknown> }))
vi.mock('@/hooks/use-fixed-costs', () => ({ useFixedCosts: () => costs.current }))

beforeEach(() => {
  access.allowed = () => true
  const fixedCosts = ['Renta del local', 'Luz y agua'].map((concept) => ({
    id: concept, concept, clinic_id: 'A', category: 'Alquiler', amount_cents: 1850000, created_at: '', updated_at: '',
  }))
  const summary = { totalCents: 3910000, manualCents: 3700000, manualCount: 2, depreciationCents: 210000, assetCount: 2, depreciationFailed: false }
  costs.current = { fixedCosts, loading: false, failed: false, summary }
})

it.each(['Renta del local', 'Luz y agua'])('says in the menu of %s that it is about it', (concept) => {
  render(<FixedCostsPage />)
  expect(screen.getByRole('button', { name: `common.actions: ${concept}` })).not.toBeNull()
})

it('opens the window of the categories only for whoever can change the costs', () => {
  const { rerender } = render(<FixedCostsPage />)
  fireEvent.click(screen.getByRole('button', { name: 'services.manage_categories' }))
  screen.getByRole('dialog', { name: 'manage_categories' })
  access.allowed = (permission) => permission !== 'fixed_costs.edit'
  rerender(<FixedCostsPage />)
  expect(screen.queryByText('services.manage_categories')).toBeNull()
})

it('waits for the costs and the assets before it says what part of the total is each one', () => {
  const ready = costs.current
  const withoutAssets = { totalCents: null, manualCents: 3700000, manualCount: 2, depreciationCents: null, assetCount: 0, depreciationFailed: false }
  const text = () => document.body.textContent
  const linesOfTheAssets = () => screen.getByText('fixedCosts.summary.depreciation').closest('.space-y-2')?.querySelectorAll('p').length
  costs.current = { ...ready, fixedCosts: [], loading: true, summary: { ...withoutAssets, manualCents: null, manualCount: 0 } }
  const { rerender } = render(<FixedCostsPage />)
  expect(text()).not.toContain('fixedCosts.categoryBreakdown')

  // The card is above the list on a phone. If it came later, it would push the list under the finger.
  costs.current = { ...ready, summary: withoutAssets }
  rerender(<FixedCostsPage />)
  screen.getByText('fixedCosts.categoryBreakdown')
  screen.getByText('fixedCosts.categories.depreciation')
  expect(text()).not.toContain('%')
  const lines = linesOfTheAssets()

  costs.current = ready
  rerender(<FixedCostsPage />)
  screen.getByText('94.6%')
  screen.getByText('5.4%')
  expect(linesOfTheAssets()).toBe(lines)
})
