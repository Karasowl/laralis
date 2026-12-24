import type { ReactNode } from 'react'
import { render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import FixedCostsPage from './page'

vi.mock('@/components/layouts/AppLayout', () => ({ AppLayout: ({ children }: { children: ReactNode }) => <main>{children}</main> }))
vi.mock('@/components/pricing/use-access', () => ({ useAccess: () => ({ loading: false, allowed: () => true }) }))
vi.mock('@/components/pricing/use-screen-clinic', () => ({ useScreenClinic: () => ({ id: 'A' }) }))
vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => ({ workspace: { onboarding_completed: true } }) }))
vi.mock('@/hooks/use-categories', () => ({ useCategories: () => ({ categories: [] }) }))
vi.mock('@/hooks/use-fixed-costs', () => {
  const fixedCosts = ['Renta del local', 'Luz y agua'].map((concept) => ({
    id: concept, concept, clinic_id: 'A', category: 'Alquiler', amount_cents: 1850000, created_at: '', updated_at: '',
  }))
  const summary = { totalCents: 3700000, manualCents: 3700000, manualCount: 2, depreciationCents: 0, assetCount: 0, depreciationFailed: false }
  return { useFixedCosts: () => ({ fixedCosts, loading: false, failed: false, summary }) }
})

it.each(['Renta del local', 'Luz y agua'])('says in the menu of %s that it is about it', (concept) => {
  render(<FixedCostsPage />)
  expect(screen.getByRole('button', { name: `common.actions: ${concept}` })).not.toBeNull()
})
