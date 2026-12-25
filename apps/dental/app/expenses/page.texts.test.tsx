import type { ReactNode } from 'react'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { SWRConfig } from 'swr'
import { beforeEach, expect, it, vi } from 'vitest'
import { expenseTotals } from '@/app/api/expenses/expense-totals'
import { RealTexts } from '@/tests/helpers/real-texts'

// The whole screen with the texts and the answers that a clinic gets
vi.unmock('next-intl')
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(window.location.search) }))
vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => ({ currentClinic: { id: 'norte' } }) }))
vi.mock('@/hooks/use-current-clinic', () => ({ useCurrentClinic: () => ({ currentClinic: { id: 'norte' } }) }))
const denied = vi.hoisted(() => ({ current: [] as string[] }))
vi.mock('@/hooks/use-permissions', () => ({
  usePermissions: () => ({ can: (permission: string) => !denied.current.includes(permission), loading: false, error: null }),
}))
vi.mock('@/components/layouts/AppLayout', () => ({ AppLayout: ({ children }: { children: ReactNode }) => <main>{children}</main> }))
vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
const phone = vi.hoisted(() => ({ current: false }))
vi.stubGlobal('matchMedia', (query: string) => ({
  matches: phone.current && query === '(max-width: 767px)', addEventListener() {}, removeEventListener() {},
}))

import ExpensesPage from './page'

const row = (id: string, expense_date: string, category: string, amount_cents: number, more = {}) => ({
  id, clinic_id: 'norte', expense_date, category, description: id, amount_cents, is_recurring: false, ...more,
})
const NO_ALERTS = { budget_alerts: [], low_stock: [], low_stock_count: 0, price_changes: [], price_changes_count: 0, summary: { total_alerts: 0 } }
let rows: ReturnType<typeof row>[]
let plan: Record<string, unknown>
let alerts: Record<string, unknown>

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn()
  denied.current = []
  phone.current = false
  rows = [
    row('Local', '2025-11-03', 'Otros', 500000),
    row('Recibo de luz', '2026-02-10', 'Servicios', 300000, { is_recurring: true, recurrence_interval: 'monthly', recurrence_day: 10 }),
    row('Guantes', '2026-01-05', 'Insumos', 200000),
  ]
  plan = { configured: true, planned: 1000000, actual: 700000, variance: -300000, variance_percentage: -30 }
  alerts = NO_ALERTS
  vi.stubGlobal('fetch', vi.fn(async (address: string) => {
    const url = new URL(address, 'http://localhost')
    const category = url.searchParams.get('category')
    const shown = rows.filter((expense) => !category || expense.category === category)
    const answers: Record<string, unknown> = {
      '/api/expenses': shown,
      '/api/expenses/stats': { ...expenseTotals(shown), vs_fixed_costs: plan },
      '/api/expenses/alerts': alerts,
      '/api/categories': [],
    }
    return Response.json({ data: answers[url.pathname] ?? [] })
  }))
})

const read = () => document.body.textContent?.replace(/\s+/g, ' ') ?? ''
async function open(locale?: 'en') {
  render(<RealTexts locale={locale}><ExpensesPage /></RealTexts>, {
    wrapper: ({ children }) => (
      <SWRConfig value={{ provider: () => new Map(), keepPreviousData: true, shouldRetryOnError: false }}>{children}</SWRConfig>
    ),
  })
  await act(() => new Promise((resolve) => setTimeout(resolve, 30)))
}

it('says where the money goes before the list, from the newest month to the oldest', async () => {
  await open()
  const text = read()
  expect(text).toContain('Luz, agua e internet$3,000.0030% de lo que gastaste, 1 movimiento')
  const inOrder = ['Filtros', 'En qué se te va el dinero', 'Cuánto gastaste cada mes', 'febrero de 2026', 'enero de 2026', 'noviembre de 2025', 'Historial de gastos', 'Hoy no hay nada que atender.']
  const places = inOrder.map((part) => text.indexOf(part))
  expect(places).not.toContain(-1)
  expect(places).toEqual([...places].sort((a, b) => a - b))
  expect(text).toContain('Se repiten solos1Gastos que Laralis vuelve a registrar por ti en su fecha')
  expect(text).toContain('Lo planeado es la suma de tus Costos fijos de cada mes.')
  expect(text).not.toMatch(/presupuesto|variaci|activos/i)
})

it('says that the plan is of the whole clinic while something is searched, and stops saying it', async () => {
  const NOTICE = 'De toda la clínica, no solo de lo que filtraste.'
  await open()
  const box = screen.getByPlaceholderText('Buscar por concepto, proveedor o categoría')
  const search = async (value: string) => {
    fireEvent.change(box, { target: { value } })
    await act(() => new Promise((resolve) => setTimeout(resolve, 400)))
  }
  expect(read()).not.toContain(NOTICE)
  await search('guantes')
  await waitFor(() => expect(read()).toContain(NOTICE))
  expect(read()).toContain('100% de lo que gastaste, 1 movimiento')
  expect(read()).toContain('$3,000.00 menos')
  await search('')
  await waitFor(() => expect(read()).not.toContain(NOTICE))
})

it('leads each alert to where it is fixed, without inventing who set the minimum', async () => {
  alerts = {
    ...NO_ALERTS,
    low_stock: [
      { id: 'g', name: 'Guantes', stock_quantity: 8, min_stock_alert: 10, is_default_minimum: true },
      { id: 'r', name: 'Resina', stock_quantity: 0, min_stock_alert: 20, is_default_minimum: false },
    ],
    low_stock_count: 2,
    budget_alerts: [{ message: 'x', severity: 'high', details: { planned: 1000000, actual: 1200000, variance: 200000, percentage: 20 } }],
    summary: { total_alerts: 3 },
  }
  await open()
  expect(read()).toContain('Quedan 8. Avisamos con 10 o menos porque no le has puesto otro mínimo.')
  expect(read()).toContain('Se acabó. Tu mínimo es 20.')
  expect(read()).toContain('Lo planeado: $10,000.00Lo que gastaste: $12,000.00')
  expect(screen.getByRole('link', { name: 'Ver en Insumos' }).getAttribute('href')).toBe('/supplies')
  expect(read()).not.toMatch(/stock bajo|\d altas?\b/i)
})

it('does not send to a list who cannot open it', async () => {
  denied.current = ['supplies.view', 'fixed_costs.view']
  plan = { configured: false, planned: 0, actual: 0, variance: 0, variance_percentage: null }
  alerts = { ...NO_ALERTS, low_stock: [{ id: 'g', name: 'Guantes', stock_quantity: 8, min_stock_alert: 10 }], low_stock_count: 1, summary: { total_alerts: 1 } }
  await open()
  expect(read()).toContain('Aún no hay nada planeado')
  expect(screen.queryByRole('link', { name: 'Ver en Insumos' })).toBeNull()
  expect(screen.queryByRole('link', { name: 'Agregar costos fijos' })).toBeNull()
})

it('shows no empty charts in a clinic without expenses', async () => {
  rows = []
  plan = { configured: false, planned: 0, actual: 0, variance: 0, variance_percentage: null }
  await open()
  expect(read()).toContain('Aún no hay gastos')
  expect(read()).toContain('Registra tus costos fijos, como renta y sueldos, para comparar. Agregar costos fijos')
  expect(read()).not.toContain('En qué se te va el dinero')
})

it('asks in everyday words when an expense is recorded', async () => {
  await open()
  fireEvent.click(screen.getByRole('button', { name: 'Registrar gasto' }))
  const window = within(await screen.findByRole('dialog'))
  window.getByText('Para comparar con lo planeado')
  window.getByLabelText('Se compara con')
  window.getByText('Si lo dejas en Otros, usamos la categoría de arriba.')
  window.getByLabelText('Depende de los tratamientos, como materiales o laboratorio')
  fireEvent.click(window.getByLabelText('Agregar esta compra a Aparatos y mobiliario'))
  window.getByLabelText(/^¿Cuántos años te va a durar\?/)
  expect(document.body.textContent).not.toMatch(/ROI|gasto variable|financiero/i)
})

it('says the same on a phone', async () => {
  phone.current = true
  await open()
  expect(read()).toContain('$3,000.00 menosGastaste $7,000.00 de $10,000.00 planeados.')
  expect(read()).toContain('Se repite solo')
})

it('reads the same in English', async () => {
  await open('en')
  expect(read()).toContain('Where your money goes')
  expect(read()).toContain('$3,000.00 less')
})
