import type { ReactNode } from 'react'
import { act, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import AssetsPage from './page'

const push = vi.hoisted(() => vi.fn())
const workspace = vi.hoisted(() => ({ onboarding_completed: true }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))
vi.mock('@/lib/requirements', () => ({ evaluateRequirements: async () => ({ missing: [], unknown: [] }) }))

vi.mock('@/components/layouts/AppLayout', () => ({ AppLayout: ({ children }: { children: ReactNode }) => <main>{children}</main> }))
vi.mock('@/components/pricing/use-access', () => ({ useAccess: () => ({ loading: false, allowed: () => true }) }))
vi.mock('@/contexts/workspace-context', () => ({
  useWorkspace: () => ({ currentClinic: { id: 'A' }, workspace }),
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

it('stays open to add the second one, when the guide of the initial setup opened it', async () => {
  workspace.onboarding_completed = false
  sessionStorage.setItem('return_to_setup', '1')
  render(<AssetsPage />)
  await act(async () => {})
  expect(push).not.toHaveBeenCalled()
})
