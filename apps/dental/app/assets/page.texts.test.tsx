import type { ReactNode } from 'react'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Asset } from '@/lib/types'
import { RealTexts } from '@/tests/helpers/real-texts'
import AssetsPage from './page'

// The whole screen with the texts that a clinic reads
vi.unmock('next-intl')
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/components/layouts/AppLayout', () => ({ AppLayout: ({ children }: { children: ReactNode }) => <main>{children}</main> }))
const access = vi.hoisted(() => ({ loading: false, denied: [] as string[], allowed: ((): boolean => true) as (permission: string) => boolean }))
vi.mock('@/components/pricing/use-access', () => ({ useAccess: () => access }))
vi.mock('@/hooks/use-categories', () => ({ useCategories: () => ({ categories: [] }) }))
vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => ({ currentClinic: { id: 'A' }, workspace: { onboarding_completed: true } }) }))
const crud = vi.hoisted(() => ({ items: [] as unknown[], update: vi.fn(async () => true) }))
vi.mock('@/hooks/use-swr-crud', () => ({
  useSwrCrud: () => ({ items: crud.items, response: { data: crud.items }, loading: false, refresh: vi.fn(), handleUpdate: crud.update }),
}))

const asset = (name: string, purchase_price_cents: number, depreciation_months: number, purchase_date: string | null) => ({
  id: name, name, clinic_id: 'A', purchase_price_cents, depreciation_months, purchase_date, category: null,
}) as unknown as Asset

const show = (locale?: 'en') => render(<RealTexts locale={locale}><AssetsPage /></RealTexts>)
const read = () => document.body.textContent?.replace(/\s+/g, ' ') ?? ''

beforeEach(() => {
  crud.update.mockClear()
  access.denied = []
  access.allowed = (permission) => !access.denied.includes(permission)
  // The first one was saved without the date of its purchase, and the second one already lasted its months
  crud.items = [asset('Sillón', 12_000_000, 60, null), asset('Compresor', 1_200_000, 12, '2020-02-01')]
})
afterEach(() => { vi.unstubAllGlobals() })

it('says what the list is for and how much to set aside, without words of an accountant', () => {
  show()
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Aparatos y mobiliario')
  expect(read()).toContain('Lo que te costaron$132,000.002 aparatos y muebles')
  expect(read()).toContain('Lo que convendría apartar al mes$3,000.00Para comprar otro cuando se acaben')
  expect(read()).toContain('¿Para qué sirve esto?El precio de cada aparato se reparte entre los meses que va a durar.')
  expect(read()).toContain('uno que costó $1,000.00 y va a durar 36 meses suma $27.78 al mes.')
  expect(read()).toContain('Sigue sumando $1,000.00 al mes para que juntes lo del siguiente.')
  expect(read()).not.toMatch(/depreciaci|activos?\b|vida útil/i)
})

it('explains itself in a clinic that has nothing yet', () => {
  crud.items = []
  show()
  expect(read()).toContain('Todavía no agregas ningún aparato')
  expect(read()).toContain('¿Para qué sirve esto?')
})

it('changes how long one lasts and puts it back', async () => {
  const { rerender } = show()
  const change = async (months: string) => {
    fireEvent.keyDown(screen.getByRole('button', { name: 'Acciones: Sillón' }), { key: 'Enter' })
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Editar' }))
    const window = within(await screen.findByRole('dialog', { name: 'Editar aparato o mueble' }))
    fireEvent.change(window.getByLabelText(/^¿Cuántos meses te va a durar/), { target: { value: months } })
    fireEvent.click(window.getByRole('button', { name: 'Actualizar' }))
  }
  await change('120')
  await waitFor(() => expect(crud.update).toHaveBeenLastCalledWith('Sillón', { depreciation_months: 120, clinic_id: 'A' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  crud.items = [asset('Sillón', 12_000_000, 120, null)]
  rerender(<RealTexts><AssetsPage /></RealTexts>)
  await change('60')
  await waitFor(() => expect(crud.update).toHaveBeenLastCalledWith('Sillón', { depreciation_months: 60, clinic_id: 'A' }))
})

it('shows no amount to who cannot see the list', () => {
  access.denied = ['assets.view']
  show()
  expect(read()).not.toContain('$')
})

it('keeps the names of the columns and the notice on a phone', () => {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(max-width: 767px)', media: query, addEventListener: vi.fn(), removeEventListener: vi.fn(),
  }))
  show()
  expect(read()).toContain('Desgaste al mes')
  expect(read()).toContain('Lo que costó')
  expect(read()).toContain('Si ya no lo tienes, elimínalo.')
})

it('reads the same in English', () => {
  show('en')
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Equipment and furniture')
  expect(read()).toContain('What would be good to set aside per month$3,000.00')
})
