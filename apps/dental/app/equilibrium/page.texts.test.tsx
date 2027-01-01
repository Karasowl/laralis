import type { ReactNode } from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { RealTexts } from '@/tests/helpers/real-texts'
import EquilibriumPage from './page'

// The whole screen with the texts and the answers that a clinic gets
vi.unmock('next-intl')

const ACCESS = { breakEven: true, reports: true, settings: true, services: true, editGoal: true }
const state = vi.hoisted(() => ({
  clinic: { id: 'clinic', name: 'Centro' }, loading: false, failed: false, noClinics: false, access: {} as Record<string, boolean>,
}))
vi.mock('@/components/dashboard/panel/use-panel-access', () => ({ usePanelAccess: () => state }))
vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => ({ currentClinic: state.clinic }) }))
vi.mock('@/components/layouts/AppLayout', () => ({
  AppLayout: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}))

const weekdays = {
  monday: true, tuesday: true, wednesday: true, thursday: true, friday: true, saturday: false, sunday: false,
}
/** $48,800 a month of fixed costs, wear included. With 35% of materials it takes $75,076.92 to pay them. */
const CLINIC = {
  '/api/fixed-costs': { data: [{ amount_cents: 4_680_000 }] },
  '/api/assets/summary': { data: { monthly_depreciation_cents: 200_000 } },
  '/api/settings/time': {
    data: {
      work_days: 26, hours_per_day: 8, real_pct: 75, monthly_goal_cents: null as number | null,
      working_days_config: null as null | { useHistorical: boolean; manual: typeof weekdays; detected: null },
    } as Record<string, unknown> | null,
  },
  '/api/equilibrium/variable-cost': { data: { variableCostPercentage: 35, sampleSize: 40, period: { days: 90 } } },
  '/api/reports/revenue': { data: { total_cents: 6_000_000 } },
}
let answers: Record<string, unknown>
let visit = 0
const saved = vi.fn()

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-05-20T18:00:00Z'))
  // The answers are remembered for each clinic
  Object.assign(state, { access: { ...ACCESS }, clinic: { id: `clinic-${visit += 1}`, name: 'Centro' } })
  answers = structuredClone(CLINIC)
  saved.mockClear()
  vi.stubGlobal('fetch', vi.fn(async (address: string, init?: RequestInit) => {
    const path = address.split('?')[0]
    if (init?.method === 'PUT' || init?.method === 'POST') {
      saved(JSON.parse(String(init.body)))
      return new Response(JSON.stringify({ data: { ...CLINIC['/api/settings/time'].data, ...JSON.parse(String(init.body)) } }))
    }
    return new Response(JSON.stringify(answers[path] ?? { data: [] }))
  }))
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const open = async () => {
  const { container } = render(<RealTexts><EquilibriumPage /></RealTexts>)
  await screen.findByText('¿Cuánto necesitas cobrar para no perder?')
  return () => container.textContent?.replace(/\s+/g, ' ') ?? ''
}

it('a clinic with everything set reads where its number comes from, and the two parts add up', async () => {
  const read = await open()
  expect(read()).toContain('Lo que tienes que cobrar al mes para no perder dinero')
  expect(read()).toContain(
    'Para no perder, este mes necesitas cobrar $75,076.92. De ahí salen $48,800.00 de costos fijos y $26,276.92 de materiales, laboratorio y especialistas, según tus tratamientos de los últimos 90 días.'
  )
  expect(read()).toContain('Te faltan $15,076.92 para cubrir los costos de este mes.')
  expect(read()).toContain('De cada $100 que cobras, $35 se van en materiales, laboratorio y especialistas. Con los otros $65 pagas tus costos fijos, y lo que sobre es tu ganancia.')
  expect(read()).toContain('26 días laborales este mes, los que escribiste en Tiempo')
  // Nobody set a goal, so there is no extra to explain
  expect(read()).toContain('Todavía no pones una meta. El 100% cubre los costos previstos, sin ganancia adicional.')
  expect(screen.queryByText('Extra para imprevistos')).toBeNull()
  expect(screen.getByRole('link', { name: 'Ver mi lista' }).getAttribute('href')).toBe('/fixed-costs')
})

it('a goal and a week saved long ago stay as they were', async () => {
  answers['/api/settings/time'] = {
    data: { work_days: 26, monthly_goal_cents: 9_000_000, working_days_config: { useHistorical: false, manual: weekdays, detected: null } },
  }
  const read = await open()
  expect(read()).toContain('La pusiste tú')
  expect(read()).toContain('Tu meta del mes$90,000.00')
  expect(read()).toContain('Para tu meta te faltan $30,000.00')
  expect(read()).toContain('Lo que tu meta pide de más$14,923.08')
  // Monday to Friday of May 2026
  expect(read()).toContain('La meta repartida entre los 21 días que abres este mes')
  expect(read()).toContain('21 días laborales este mes, según los días de la semana que marcaste en Tiempo')
})

it('a clinic without schedule nor treatments is told what was assumed', async () => {
  answers['/api/settings/time'] = { data: null }
  answers['/api/equilibrium/variable-cost'] = { data: { variableCostPercentage: 0, sampleSize: 0 } }
  const read = await open()
  expect(read()).toContain('Todavía no hay tratamientos para medir tus materiales. Suponemos que se llevan $35 de cada $100.')
  expect(read()).toContain('Suponemos 20 días laborales al mes. Pon los tuyos en Tiempo')
  expect(screen.getByRole('link', { name: 'Pon los tuyos en Tiempo' }).getAttribute('href')).toBe('/time')
})

it('an empty clinic is sent to its fixed costs, without a goal at zero', async () => {
  Object.assign(answers, {
    '/api/fixed-costs': { data: [] },
    '/api/assets/summary': { data: { monthly_depreciation_cents: 0 } },
    '/api/settings/time': { data: null },
    '/api/equilibrium/variable-cost': { data: { variableCostPercentage: 0, sampleSize: 0 } },
    '/api/reports/revenue': { data: { total_cents: 0 } },
  })
  const read = await open()
  const links = screen.getAllByRole('link', { name: 'Agregar costos fijos' })
  expect(links.map((link) => link.getAttribute('href'))).toEqual(['/fixed-costs', '/fixed-costs'])
  expect(read()).not.toContain('Todavía no pones una meta')
})

it('treatments without supplies warn next to the number, with the way to fix it', async () => {
  answers['/api/equilibrium/variable-cost'] = { data: { variableCostPercentage: 0, sampleSize: 40, period: { days: 90 } } }
  const read = await open()
  expect(read()).toContain('Tus últimos 40 tratamientos no tienen insumos cargados. Si usaste material, este monto está más bajo de lo real.')
  expect(screen.getByRole('link', { name: 'Agregar insumos a mis servicios' }).getAttribute('href')).toBe('/services')
})

it('prices that do not even pay the materials lead to the services', async () => {
  answers['/api/equilibrium/variable-cost'] = { data: { variableCostPercentage: 100, sampleSize: 4, period: { days: 90 } } }
  const read = await open()
  expect(read()).toContain('se llevan todo lo que cobras, así que ningún monto alcanza')
  const links = screen.getAllByRole('link', { name: 'Revisar mis servicios' })
  expect(links.every((link) => link.getAttribute('href') === '/services')).toBe(true)
})

it('who may not see the income nor change the goal gets no buttons that fail', async () => {
  Object.assign(state.access, { reports: false, editGoal: false, services: false })
  answers['/api/equilibrium/variable-cost'] = { data: { variableCostPercentage: 0, sampleSize: 40 } }
  const read = await open()
  expect(read()).toContain('Tu clínica todavía no pone una meta. El 100% cubre los costos previstos, sin ganancia adicional.')
  expect(read()).not.toContain('¿Cómo vas este mes?')
  expect(read()).not.toContain('Cobrado este mes')
  expect(screen.queryByRole('button', { name: 'Poner mi meta' })).toBeNull()
  expect(screen.queryByRole('link', { name: 'Agregar insumos a mis servicios' })).toBeNull()
})

it('trying another goal saves nothing, and going back brings the real numbers', async () => {
  const read = await open()
  const before = read()
  fireEvent.change(document.getElementById('simulation-safetyMarginPercentage')!, { target: { value: '20' } })
  await act(async () => { fireEvent.click(screen.getByText('Ver qué pasaría')) })
  expect(read()).toContain('Estás viendo una prueba')
  expect(read()).toContain('Es solo una prueba, no se guarda.')
  expect(read()).toContain('Extra para imprevistos$15,015.38')
  expect(read()).not.toContain('Poner mi meta')
  await act(async () => { fireEvent.click(screen.getAllByText('Volver a mis números')[0]) })
  expect(read()).toBe(before)
  expect(saved).not.toHaveBeenCalled()
})

it('the goal can be set from here', async () => {
  const read = await open()
  fireEvent.click(screen.getByRole('button', { name: 'Poner mi meta' }))
  const field = await screen.findByLabelText('Mi meta')
  await waitFor(() => expect(screen.getByRole('button', { name: 'Guardar' })).toHaveProperty('disabled', false))
  fireEvent.change(field, { target: { value: '100000' } })
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Guardar' })) })
  await waitFor(() => expect(read()).toContain('La pusiste tú'))
  expect(read()).toContain('Para tu meta te faltan $40,000.00')
  expect(saved).toHaveBeenCalledWith(expect.objectContaining({ monthly_goal_cents: 10_000_000 }))
})

it('reads the same in English', async () => {
  const { container } = render(<RealTexts locale="en"><EquilibriumPage /></RealTexts>)
  await screen.findByText('How much do you need to collect to break even?')
  expect(container.textContent).toContain('You need $15,076.92 more to cover the costs of this month.')
  expect(container.textContent).toContain('You have not set a goal yet. At 100% you cover planned costs with no extra profit.')
})

it('saves the desired profit, with a separate monthly and daily collections preview', async () => {
  const read = await open()
  fireEvent.click(screen.getByRole('button', { name: 'Poner mi meta' }))
  const profit = await screen.findByRole('button', { name: 'Quiero ganar' })
  await waitFor(() => expect(profit).toHaveProperty('disabled', false))
  fireEvent.change(screen.getByLabelText('Mi meta'), { target: { value: '88000' } })
  fireEvent.click(profit)
  const field = screen.getByLabelText('Ganancia que quiero al mes')
  expect(field).toHaveProperty('value', '')
  fireEvent.change(field, { target: { value: '$16,200.00' } })
  expect(screen.getByRole('dialog').textContent).toContain('Necesitas cobrar unos $100,000.00 al mes.')
  expect(screen.getByRole('dialog').textContent).toContain('$3,846.16 por día')
  fireEvent.click(screen.getByText('Quiero cobrar'))
  expect(screen.getByLabelText('Mi meta')).toHaveProperty('value', '88000')
  fireEvent.click(profit)
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Guardar' })) })
  await waitFor(() => expect(read()).toContain('Para ganar $16,200.00 después de costos, necesitas cobrar unos $100,000.00.'))
  expect(read()).toContain('Para tu meta te faltan $40,000.00')
  expect(read()).toContain('$3,846.16')
  expect(saved).toHaveBeenCalledWith({ clinic_id: state.clinic.id, monthly_profit_goal_cents: 1_620_000 })
})
