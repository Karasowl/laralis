import type { ReactNode } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import AssetsPage from './page'

const push = vi.hoisted(() => vi.fn())
const workspace = vi.hoisted(() => ({ onboarding_completed: true }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))
vi.mock('@/lib/requirements', () => ({ evaluateRequirements: async () => ({ missing: [], unknown: [] }) }))

vi.mock('@/components/layouts/AppLayout', () => ({ AppLayout: ({ children }: { children: ReactNode }) => <main>{children}</main> }))
const access = vi.hoisted(() => ({ loading: false, allowed: (permission: string) => Boolean(permission) }))
vi.mock('@/components/pricing/use-access', () => ({ useAccess: () => access }))
vi.mock('@/hooks/use-categories', () => ({ useCategories: () => ({ categories: [] }) }))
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

it('opens the window of the categories only for whoever can change the assets', () => {
  const { rerender } = render(<AssetsPage />)
  fireEvent.click(screen.getByRole('button', { name: 'services.manage_categories' }))
  screen.getByRole('dialog', { name: 'manage_categories' })
  access.allowed = (permission) => permission !== 'assets.edit'
  rerender(<AssetsPage />)
  expect(screen.queryByText('services.manage_categories')).toBeNull()
  access.allowed = () => true
})

it('stays open to add the second one, when the guide of the initial setup opened it', async () => {
  workspace.onboarding_completed = false
  sessionStorage.setItem('return_to_setup', '1')
  render(<AssetsPage />)
  await act(async () => {})
  expect(push).not.toHaveBeenCalled()
})
