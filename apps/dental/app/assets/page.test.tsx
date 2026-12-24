import type { ReactNode } from 'react'
import { render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import AssetsPage from './page'

vi.mock('@/components/layouts/AppLayout', () => ({ AppLayout: ({ children }: { children: ReactNode }) => <main>{children}</main> }))
vi.mock('@/components/pricing/use-access', () => ({ useAccess: () => ({ loading: false, allowed: () => true }) }))
vi.mock('@/contexts/workspace-context', () => ({
  useWorkspace: () => ({ currentClinic: { id: 'A' }, workspace: { onboarding_completed: true } }),
}))
vi.mock('@/hooks/use-swr-crud', () => {
  const items = ['Sillón', 'Compresor'].map((name) => ({
    id: name, name, clinic_id: 'A', purchase_price_cents: 1800000, depreciation_months: 36, category: 'Dental', purchase_date: null,
  }))
  return { useSwrCrud: () => ({ items, response: { data: items }, loading: false, refresh: vi.fn() }) }
})

it.each(['Sillón', 'Compresor'])('says in the menu of %s that it is about it', (name) => {
  render(<AssetsPage />)
  expect(screen.getByRole('button', { name: `common.actions: ${name}` })).not.toBeNull()
})
