import type { ReactNode } from 'react'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { RealTexts } from '@/tests/helpers/real-texts'
import TimeSettingsPage from './page'

// The whole screen with the texts and the answers that a clinic gets
vi.unmock('next-intl')
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/time', useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/components/layouts/AppLayout', () => ({ AppLayout: ({ children }: { children: ReactNode }) => <main>{children}</main> }))
const access = vi.hoisted(() => ({ loading: false, denied: [] as string[], allowed: ((): boolean => true) as (permission: string) => boolean }))
vi.mock('@/components/pricing/use-access', () => ({ useAccess: () => access }))
vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => ({ currentClinic: { id: 'A' }, clinics: [], loading: false }) }))
vi.mock('@/hooks/use-categories', () => ({ useCategories: () => ({ categories: [] }) }))
vi.mock('@/app/assets/use-setup-step', () => ({ useSetupStep: () => () => false }))

const week = (...days: string[]) => Object.fromEntries(
  ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'].map((day) => [day, days.includes(day)])
)
/** 22 days of 8 hours, 80% of them with patients: 140.8 hours. $42,240 a month is $5 a minute. */
const CLINIC = {
  '/api/settings/time': { data: { work_days: 22, hours_per_day: 8, real_pct: 80 } as Record<string, unknown> | null },
  '/api/fixed-costs': { data: [{ id: 'rent', concept: 'Local', category: 'rent', amount_cents: 4_000_000 }] },
  '/api/assets/summary': { data: { monthly_depreciation_cents: 224_000 } },
}
let answers: Record<string, unknown>
const saved = vi.fn()

beforeEach(() => {
  access.denied = []
  access.allowed = (permission) => !access.denied.includes(permission)
  answers = structuredClone(CLINIC)
  saved.mockClear()
  vi.stubGlobal('fetch', vi.fn(async (address: string, init?: RequestInit) => {
    const path = String(address).split('?')[0]
    if (init?.method === 'POST') {
      const changes = JSON.parse(String(init.body))
      saved(changes)
      const row = { ...(answers['/api/settings/time'] as typeof CLINIC['/api/settings/time']).data, ...changes }
      answers['/api/settings/time'] = { data: row }
      return new Response(JSON.stringify({ data: row }))
    }
    if (answers[path] === 'forbidden') return new Response(JSON.stringify({ error: 'Forbidden' }), { status: 403 })
    return new Response(JSON.stringify(answers[path] ?? { data: [] }))
  }))
})
afterEach(() => { vi.unstubAllGlobals() })

const read = () => document.body.textContent?.replace(/\s+/g, ' ') ?? ''
async function show(locale?: 'en') {
  render(<RealTexts locale={locale}><TimeSettingsPage /></RealTexts>)
  await screen.findByText(locale ? 'What it costs you to be open' : 'Lo que te cuesta tener abierto')
}

it('answers first how much each minute costs, with where it comes from', async () => {
  await show()
  expect(read()).toContain('Con tu horario y tus costos fijos sabes cuánto te cuesta cada minuto de sillón.')
  expect(read()).toContain('Cada minuto con pacientes$5.00Cada hora con pacientes$300.00')
  expect(read()).toContain('Repartimos $42,240.00 de costos fijos entre las 140.8 horas al mes que atiendes. No incluye materiales.')
  expect(read().indexOf('Lo que te cuesta tener abierto')).toBeLessThan(read().indexOf('Días laborales'))
  expect(read()).toContain('Tiempo con pacientes80%unas 6.4 horas de las 8 que abres al día')
  expect(read()).not.toMatch(/minutos\/|productiv|programad|depreciaci|activos/i)
})

it('shows a dash and the way to complete it when there are no fixed costs', async () => {
  answers['/api/fixed-costs'] = { data: [] }
  answers['/api/assets/summary'] = { data: { monthly_depreciation_cents: 0 } }
  await show()
  expect(read()).toContain('Faltan tus costos fijos, por eso no podemos calcular cuánto te cuesta cada minuto.')
  expect(screen.getByRole('link', { name: 'Agregar costos fijos' }).getAttribute('href')).toBe('/fixed-costs')
  expect(read()).toContain('Cada minuto con pacientes-')
  expect(read()).not.toContain('$0.00')
})

it('asks for the schedule in a new clinic, and the button opens the window that saves it', async () => {
  answers['/api/settings/time'] = { data: null }
  await show()
  expect(read()).toContain('Dinos cuántos días y horas abres para calcular cuánto te cuesta cada minuto.')
  expect(read()).not.toContain('$0.00')

  fireEvent.click(screen.getByRole('button', { name: 'Poner mi horario' }))
  const window = within(await screen.findByRole('dialog'))
  const write = (label: RegExp, value: string) => fireEvent.change(window.getByLabelText(label), { target: { value } })
  write(/^Días laborales al mes/, '22')
  write(/^Horas que abres al día/, '8')
  write(/^¿Qué parte del día pasas atendiendo/, '80')
  window.getByText('Quita los ratos sin paciente, la limpieza y el papeleo. Si abres 8 horas y atiendes 6, escribe 75.')
  await act(async () => { fireEvent.click(window.getByRole('button', { name: 'Guardar' })) })
  expect(saved).toHaveBeenCalledWith(expect.objectContaining({ work_days: 22, hours_per_day: 8, real_pct: 80 }))
  expect(await screen.findByText('$5.00')).not.toBeNull()
  expect(screen.queryByRole('button', { name: 'Poner mi horario' })).toBeNull()
})

it('goes back to the cost of before when the change is undone', async () => {
  await show()
  const change = async (percent: string) => {
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar mi horario' }))
    const window = within(await screen.findByRole('dialog'))
    fireEvent.change(window.getByLabelText(/^¿Qué parte del día/), { target: { value: percent } })
    await act(async () => { fireEvent.click(window.getByRole('button', { name: 'Guardar' })) })
  }
  await change('40')
  expect(await screen.findByText('$10.00')).not.toBeNull()
  await change('80')
  expect(await screen.findByText('$5.00')).not.toBeNull()
  expect(saved.mock.calls.map(([changes]) => changes.real_pct)).toEqual([40, 80])
})

it('explains both numbers of days when the marked ones are not the written ones', async () => {
  answers['/api/settings/time'] = { data: {
    ...CLINIC['/api/settings/time'].data,
    working_days_config: { manual: week('monday', 'wednesday', 'friday'), detected: null, useHistorical: false },
  } }
  await show()
  expect(read()).toContain('Marcaste días que suman unos 13 al mes y escribiste 22. El costo por minuto usa 22 y el punto de equilibrio usa los que marcaste. Corrige el que no sea.')
})

it('says why there is no cost to who cannot see the money', async () => {
  access.denied = ['fixed_costs.view', 'settings.edit']
  answers['/api/fixed-costs'] = 'forbidden'
  await show()
  expect(read()).toContain('Tu rol no puede ver los costos fijos ni los aparatos')
  expect(read()).not.toMatch(/\$\d/)
  expect(screen.queryByRole('link', { name: 'Agregar costos fijos' })).toBeNull()
})

it('reads the same in English', async () => {
  await show('en')
  expect(read()).toContain('We spread $42,240.00 of fixed costs over the 140.8 hours a month you spend with patients.')
})
