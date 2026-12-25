import type { ReactNode } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { RealTexts } from '@/tests/helpers/real-texts'
import FixedCostsPage from './page'

// The whole screen with the texts that a clinic reads
vi.unmock('next-intl')
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => router, usePathname: () => '/fixed-costs', useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/components/layouts/AppLayout', () => ({ AppLayout: ({ children }: { children: ReactNode }) => <main>{children}</main> }))
const access = vi.hoisted(() => ({ loading: false, denied: [] as string[], allowed: ((): boolean => true) as (permission: string) => boolean }))
vi.mock('@/components/pricing/use-access', () => ({ useAccess: () => access }))
vi.mock('@/components/pricing/use-screen-clinic', () => ({ useScreenClinic: () => ({ id: 'A' }) }))
vi.mock('@/app/assets/use-setup-step', () => ({ useSetupStep: () => () => false }))
vi.mock('@/hooks/use-categories', () => ({ useCategories: () => ({ categories: [] }) }))
const costs = vi.hoisted(() => ({ current: {} as Record<string, unknown> }))
vi.mock('@/hooks/use-fixed-costs', () => ({ useFixedCosts: () => costs.current }))

const cost = (concept: string, amount_cents: number, more = {}) => ({
  id: concept, concept, clinic_id: 'A', category: 'utilities', amount_cents, created_at: '', updated_at: '', ...more,
})
const show = (locale?: 'en') => render(<RealTexts locale={locale}><FixedCostsPage /></RealTexts>)
const read = () => document.body.textContent?.replace(/\s+/g, ' ') ?? ''

beforeEach(() => {
  router.push.mockClear()
  access.denied = []
  access.allowed = (permission) => !access.denied.includes(permission)
  costs.current = {
    // The first one was saved before the frequency existed
    fixedCosts: [cost('Internet', 60000), cost('Seguro', 100000, { frequency: 'yearly', payment_cents: 1200000 })],
    loading: false,
    failed: false,
    summary: { totalCents: 370000, manualCents: 160000, manualCount: 2, depreciationCents: 210000, assetCount: 2, depreciationFailed: false },
  }
})
afterEach(() => { vi.unstubAllGlobals() })

it('says that the list is not what was paid, and where the payments go', () => {
  show()
  expect(read()).toContain('Lo que pagas cada mes aunque no llegue nadie. Sirve para calcular tus precios y cuánto necesitas cobrar.')
  expect(read()).toContain('Esta lista no resta de tu ganancia. Cuando pagues, regístralo también en Gastos. Ir a Gastos')
  expect(screen.getByRole('link', { name: 'Ir a Gastos' }).getAttribute('href')).toBe('/expenses')
})

it('shows what a yearly payment takes per month next to what the person typed', () => {
  show()
  expect(read()).toContain('Al mes')
  expect(read()).toContain('$1,000.00Pagas $12,000.00 al año')
  // The one of every month has nothing to explain
  expect(read()).toContain('$600.00')
  expect(read()).not.toContain('Pagas $600.00')
})

it('says where the wear comes from and opens that list', () => {
  show()
  const card = screen.getByRole('button', { name: /^Desgaste de tus aparatos.*Sale de tu lista de Aparatos y mobiliario$/ })
  fireEvent.click(card)
  expect(router.push).toHaveBeenCalledWith('/assets')
  expect(read()).toContain('Luz, agua e internet')
  expect(read()).not.toMatch(/depreciaci|activos/i)
})

it('does not send anybody to a list that they cannot open', () => {
  access.denied = ['expenses.view', 'assets.view']
  show()
  expect(screen.queryByRole('link', { name: 'Ir a Gastos' })).toBeNull()
  expect(screen.queryByRole('button', { name: /Desgaste de tus aparatos/ })).toBeNull()
  expect(read()).toContain('Esta lista no resta de tu ganancia.')
})

it('says what to add in a clinic that has nothing yet', () => {
  costs.current = {
    fixedCosts: [], loading: false, failed: false,
    summary: { totalCents: 0, manualCents: 0, manualCount: 0, depreciationCents: 0, assetCount: 0, depreciationFailed: false },
  }
  show()
  expect(read()).toContain('Agrega lo que pagas cada mes, como la renta y los sueldos, para saber cuánto necesitas cobrar')
})

it('keeps the payment of the year under the amount on a phone', () => {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(max-width: 767px)', media: query, addEventListener: vi.fn(), removeEventListener: vi.fn(),
  }))
  show()
  expect(read()).toContain('Pagas $12,000.00 al año')
  expect(read()).toContain('Al mes')
})

it('reads the same in English', () => {
  show('en')
  expect(read()).toContain('This list does not reduce your profit. When you pay, record it in Expenses too.')
  expect(read()).toContain('You pay $12,000.00 a year')
})
