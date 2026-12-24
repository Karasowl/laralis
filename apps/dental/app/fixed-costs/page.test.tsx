import type { ReactNode } from 'react'
import { render, screen } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import FixedCostsPage from './page'

vi.mock('@/components/layouts/AppLayout', () => ({ AppLayout: ({ children }: { children: ReactNode }) => <main>{children}</main> }))
vi.mock('@/components/pricing/use-access', () => ({ useAccess: () => ({ loading: false, allowed: () => true }) }))
vi.mock('@/components/pricing/use-screen-clinic', () => ({ useScreenClinic: () => ({ id: 'A' }) }))
vi.mock('@/app/assets/use-setup-step', () => ({ useSetupStep: () => () => false }))
vi.mock('@/hooks/use-categories', () => ({ useCategories: () => ({ categories: [] }) }))
const costs = vi.hoisted(() => ({ current: {} as Record<string, unknown> }))
vi.mock('@/hooks/use-fixed-costs', () => ({ useFixedCosts: () => costs.current }))

beforeEach(() => {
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

it('waits for the costs and the assets before it says what part of the total is each one', () => {
  const ready = costs.current
  costs.current = { ...ready, fixedCosts: [], loading: true, summary: { totalCents: null, manualCents: null, manualCount: 0, depreciationCents: 210000, assetCount: 2, depreciationFailed: false } }
  const { rerender } = render(<FixedCostsPage />)
  expect(screen.queryByText('fixedCosts.categoryBreakdown')).toBeNull()
  costs.current = ready
  rerender(<FixedCostsPage />)
  expect(screen.getByText('5.4%')).not.toBeNull()
})
