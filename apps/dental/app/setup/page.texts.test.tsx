import type { ReactNode } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { RealTexts } from '@/tests/helpers/real-texts'
import SetupPage from './page'

// The whole screen with the texts that a clinic gets
vi.unmock('next-intl')
const state = vi.hoisted(() => ({ missing: [] as string[] }))
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))
vi.mock('@/components/layouts/AppLayout', () => ({ AppLayout: ({ children }: { children: ReactNode }) => <main>{children}</main> }))
vi.mock('@/contexts/workspace-context', () => {
  const workspace = {
    workspace: { id: 'w', onboarding_completed: false }, currentClinic: { id: 'north' }, loading: false,
    refreshWorkspaces: async () => {}, setWorkspace: () => {},
  }
  return { useWorkspace: () => workspace }
})
vi.mock('@/lib/requirements', () => ({
  evaluateRequirements: async () => ({ missing: [...state.missing], unknown: [] }),
}))

beforeEach(() => {
  state.missing = []
  vi.clearAllMocks()
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}')))
})

const read = () => document.body.textContent?.replace(/\s+/g, ' ') ?? ''
const button = (name: string | RegExp) => screen.getByRole('button', { name })
async function show(done: number, locale?: 'en') {
  render(<RealTexts locale={locale}><SetupPage /></RealTexts>)
  await screen.findByText(locale ? `${done} of 5 steps done` : `${done} de 5 pasos listos`)
}

it('tells a new clinic what each step asks for, and why', async () => {
  state.missing = ['cost_per_min', 'supplies', 'service_recipe']
  await show(2)

  // The screen counts the steps first and then moves to the one that is missing
  await waitFor(() => expect(read()).toContain('Dinos cuántos días y horas abres. Con eso repartimos tus costos fijos y sabes cuánto te cuesta cada minuto de sillón.'))
  expect(read()).toContain('Sin esto no podemos calcular tus precios.')
  expect(read()).not.toContain('Ir al Panel')
  fireEvent.click(button('Poner mi horario'))
  expect(router.push).toHaveBeenCalledWith('/time?from=setup&clinicId=north')

  fireEvent.click(button(/Costos fijos/))
  expect(button('Agregar mis costos fijos')).toBeTruthy()
  expect(read()).not.toMatch(/activos|depreciación|recetas|facturar|tarif/i)
})

it('says that everything is ready and only offers the way to the Panel', async () => {
  await show(5)

  expect(screen.getByRole('heading', { name: 'Ya está todo' })).toBeTruthy()
  // The names of the steps and the check stay, and nothing asks to fill in something else
  expect(screen.getAllByRole('button').map((one) => one.textContent)).toEqual([
    'Verificar estado', expect.stringContaining('Aparatos y mobiliario'), expect.stringContaining('Costos fijos'),
    expect.stringContaining('Tu horario'), expect.stringContaining('Insumos'),
    expect.stringContaining('Insumos de cada servicio'), 'Ir al Panel',
  ])
  fireEvent.click(button('Ir al Panel'))
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/'))
})

it('opens a ready step to change it, and goes back to the way out', async () => {
  await show(5)

  fireEvent.click(button(/Tu horario/))
  expect(button('Poner mi horario')).toBeTruthy()
  expect(button('Ir al Panel')).toBeTruthy()
  expect(screen.queryByText('Ya está todo')).toBeNull()

  fireEvent.click(button('Verificar estado'))
  expect(await screen.findByText('Ya está todo')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Poner mi horario' })).toBeNull()
})

it('asks again for what stopped being ready', async () => {
  await show(5)
  state.missing = ['fixed_costs']
  fireEvent.click(button('Verificar estado'))

  expect(await screen.findByRole('button', { name: 'Agregar mis costos fijos' })).toBeTruthy()
  expect(screen.queryByText('Ya está todo')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Ir al Panel' })).toBeNull()
})

it('says the same in English', async () => {
  await show(5, 'en')
  expect(read()).toContain('Everything is ready')
  fireEvent.click(button(/Supplies of each service/))
  expect(button('Choose supplies')).toBeTruthy()
  expect(button('Go to the Dashboard')).toBeTruthy()
})
