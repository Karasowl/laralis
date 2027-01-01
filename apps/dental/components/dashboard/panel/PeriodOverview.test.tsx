import { cloneElement, type ReactElement } from 'react'
import { act, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl'
import { ANA, CENTRO, LUIS, NORTE, app, call, type Row } from '@/tests/helpers/in-memory-app'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DELETE as deleteExpense } from '@/app/api/expenses/[id]/route'
import { POST as createExpense } from '@/app/api/expenses/route'
import { expireAnswers } from '@/lib/api/browser'
import { refreshScreen } from '@/lib/api/browser-cache'
import type { Permission } from '@/lib/permissions/types'
import spanish from '@/messages/es.json'
import spanishReports from '@/messages/reports.es.json'
import { OverviewTab } from './OverviewTab'
import { panelAccess } from './use-panel-access'

vi.unmock('next-intl')
vi.mock('@/lib/supabase', () => ({ isSupabaseConfigured: () => false }))
vi.mock('recharts', async (original) => ({
  ...(await original<typeof import('recharts')>()),
  ResponsiveContainer: ({ children }: { children: ReactElement }) => cloneElement(children, { width: 400, height: 220 }),
}))

// The routes that fill the summary, the same ones of the app
const ROUTES: Record<string, () => Promise<{ GET: Parameters<typeof call>[0] }>> = {
  '/api/fixed-costs': () => import('@/app/api/fixed-costs/route'),
  '/api/assets/summary': () => import('@/app/api/assets/summary/route'),
  '/api/settings/time': () => import('@/app/api/settings/time/route'),
  '/api/equilibrium/variable-cost': () => import('@/app/api/equilibrium/variable-cost/route'),
  '/api/reports/revenue': () => import('@/app/api/reports/revenue/route'),
  '/api/reports/summary': () => import('@/app/api/reports/summary/route'),
  '/api/dashboard/expenses': () => import('@/app/api/dashboard/expenses/route'),
  '/api/dashboard/patients': () => import('@/app/api/dashboard/patients/route'),
  '/api/dashboard/treatments': () => import('@/app/api/dashboard/treatments/route'),
  '/api/dashboard/supplies': () => import('@/app/api/dashboard/supplies/route'),
  '/api/dashboard/activities': () => import('@/app/api/dashboard/activities/route'),
  '/api/dashboard/charts/revenue': () => import('@/app/api/dashboard/charts/revenue/route'),
  '/api/dashboard/charts/categories': () => import('@/app/api/dashboard/charts/categories/route'),
  '/api/analytics/profit-analysis': () => import('@/app/api/analytics/profit-analysis/route'),
  '/api/analytics/planned-vs-actual': () => import('@/app/api/analytics/planned-vs-actual/route'),
  '/api/analytics/service-roi': () => import('@/app/api/analytics/service-roi/route'),
  '/api/services': () => import('@/app/api/services/route'),
}

const messages = { ...spanish, reports: { ...spanish.reports, ...spanishReports.reports } }
const december = { from: '2026-12-01', to: '2026-12-31' }

/** One person who came once: a treatment of $1,000 with $200 of supplies. */
const visit = (id: string, treatment_date: string, extra: Row = {}): Row => ({
  id, clinic_id: CENTRO, patient_id: `patient-${id}`, service_id: 'limpieza', treatment_date, status: 'completed',
  price_cents: 100_000, amount_paid_cents: 100_000, is_paid: true,
  minutes: 60, variable_cost_cents: 20_000, fixed_per_minute_cents: 500, ...extra,
})
const month = (prefix: string, count: number) =>
  Array.from({ length: count }, (_, index) => visit(`${prefix}-${index + 1}`, `${prefix}-${String(index + 1).padStart(2, '0')}`))

const CLINIC = {
  services: [{ id: 'limpieza', clinic_id: CENTRO, name: 'Limpieza', est_minutes: 60, price_cents: 100_000, is_active: true }],
  fixed_costs: [{ id: 'local', clinic_id: CENTRO, category: 'rent', concept: 'Local', amount_cents: 600_000 }],
  settings_time: [{ id: 'hours', clinic_id: CENTRO, work_days: 20, hours_per_day: 8, real_pct: 0.75 }],
}

/** What the clinic of the test has, with one patient for each treatment. */
async function clinicWith({ treatments = [], ...tables }: Record<string, Row[]>) {
  app.reset({
    ...CLINIC,
    ...tables,
    treatments,
    patients: treatments.map(({ patient_id }) => ({ id: patient_id, clinic_id: CENTRO, first_name: 'Paciente' })),
  })
  await app.signIn(ANA, CENTRO)
}

const problems: string[] = []

/** The summary of a period, for somebody who may do everything except what is denied. */
const openSummary = (range = december, denied: Permission[] = [], clinicId = CENTRO) => {
  render(
    <NextIntlClientProvider
      locale="es"
      timeZone="America/Mexico_City"
      messages={messages as unknown as AbstractIntlMessages}
      onError={(error) => problems.push(error.message)}
    >
      <OverviewTab
        clinicId={clinicId}
        range={range}
        comparison={null}
        granularity="week"
        onGranularityChange={() => undefined}
        access={panelAccess((permission) => !denied.includes(permission))}
      />
    </NextIntlClientProvider>
  )
}

const heading = (name: string | RegExp) => screen.findByText(name, undefined, { timeout: 5000 })
const text = () => document.body.textContent ?? ''
const settled = async () => {
  await heading('¿Lo que hiciste alcanza para cubrir tus costos?')
  await heading('Gastos fijos contra lo planeado')
  await waitFor(() => expect(document.querySelector('.animate-pulse')).toBeNull(), { timeout: 5000 })
}

beforeEach(() => {
  // The same clinic id has different records in each case.
  expireAnswers()
  refreshScreen()
  problems.length = 0
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-16T18:00:00Z') })
  vi.stubGlobal('fetch', vi.fn(async (address: string) => {
    const load = ROUTES[address.split('?')[0]]
    if (!load) throw new Error(`Nobody expected ${address}`)
    const { status, body } = await call((await load()).GET, address)
    return new Response(JSON.stringify(body), { status })
  }))
})
afterEach(() => { vi.useRealTimers() })

/** What the app does after somebody saves something. */
const afterSaving = () => act(async () => {
  expireAnswers()
  refreshScreen()
})

describe('the summary of the panel, with its real routes', () => {
  it('says how the month goes with the records that a clinic already had', async () => {
    const booked = visit('booked', '2026-12-28', { status: 'pending', is_paid: false, amount_paid_cents: 0 })
    await clinicWith({
      treatments: [...month('2026-11', 12), ...month('2026-12', 12), booked],
      expenses: [{ id: 'rent', clinic_id: CENTRO, category: 'rent', expense_date: '2026-12-02', amount_cents: 400_000 }],
    })
    openSummary()
    await settled()

    // Only the ones that were done, and the booked one apart
    expect(text()).toContain('Tratamientos hechos121 más agendado o sin cerrar')
    // The goal is the only one that says if the month goes well or badly
    expect(text()).not.toMatch(/Vas bien encaminado|Requiere atención/)
    // Each amount of the fixed costs says what it counts, because they are not the same
    expect(text()).toMatch(/Costos fijos configurados.*solo hasta hoy-\$3,096\.77/)
    expect(text()).toMatch(/Lo planeado del mes completosin el desgaste de tus aparatos\$6,000\.00/)
    expect(text()).toContain('todavía no anotas $2,000.00')
    expect(problems).toEqual([])
  })

  it('tracks collections for a saved profit goal without claiming that profit was realized', async () => {
    await clinicWith({
      treatments: month('2026-12', 12),
      settings_time: [{ ...CLINIC.settings_time[0], monthly_profit_goal_cents: 200_000 }],
    })
    openSummary()
    await settled()
    expect(text()).toContain('Para ganar $2,000.00 después de costos, necesitas cobrar unos $10,000.00.')
    expect(text()).toContain('$12,000.00 / $10,000.00')
    expect(text()).toContain('Cobro previsto alcanzado')
    expect(text()).not.toContain('¡Meta alcanzada!')
    expect(problems).toEqual([])
  })

  it('answers once, in money, whether a finished month was enough', async () => {
    await clinicWith({ treatments: month('2026-10', 12) })
    openSummary({ from: '2026-10-01', to: '2026-10-31' })
    await settled()

    expect(text()).toContain('Sí alcanza. Pagando todo lo que configuraste, sobran $3,600.00.')
    expect(text()).toContain('Visitas por día')
    expect(text()).not.toMatch(/Visitas que necesitas|encaminado|Meta Mensual/)
    expect(problems).toEqual([])
  })

  it('tells a clinic without anything configured what is missing', async () => {
    await clinicWith({ services: [], fixed_costs: [], settings_time: [] })
    await app.signIn(ANA, NORTE)
    openSummary(december, [], NORTE)
    await settled()

    expect(text()).toContain('Visitas que necesitas por díaSin datosRegistra tus costos fijos para calcularlo')
    expect(text()).toContain('Se calcula cuando haya tratamientos hechos en estas fechas.')
    expect(text()).not.toMatch(/NaN|Infinity|undefined/)
    expect(problems).toEqual([])
  })

  it('offers no way into the screens that a person may not open', async () => {
    await clinicWith({
      treatments: month('2026-09', 12),
      workspace_users: [{
        id: 'luis-with-ana', workspace_id: 'workspace-ana', user_id: LUIS, role: 'viewer', is_active: true,
        custom_permissions: { financial_reports_u2e_view: true, expenses_u2e_view: false, treatments_u2e_view: false },
      }],
    })
    await app.signIn(LUIS, CENTRO)
    openSummary({ from: '2026-09-01', to: '2026-09-30' }, [
      'expenses.view', 'treatments.view', 'fixed_costs.view', 'patients.view', 'supplies.view',
    ])
    await settled()

    expect(text()).toContain('¿Falta registrar algún pago?')
    const links = screen.queryAllByRole('link').map((link) => link.getAttribute('href'))
    expect(links.filter((href) => /^\/(expenses|treatments)/.test(href ?? ''))).toEqual([])
    // How many visits are needed comes from the costs, which this person may not see
    expect(text()).not.toContain('Visitas que necesitas')
    expect(problems).toEqual([])
  })

  it('goes back to the same numbers when an expense is written and then deleted', async () => {
    await clinicWith({
      treatments: month('2026-11', 12),
      categories: [{ id: 'other', entity_type: 'expense', name: 'otros', display_name: 'Otros', is_system: true, is_active: true }],
    })
    openSummary({ from: '2026-11-01', to: '2026-11-30' })
    await settled()
    const before = text()
    expect(before).toContain('Ganancia real$12,000.00')

    const body = { expense_date: '2026-11-10', category: 'Otros', amount_cents: 250_000 }
    const { data: saved } = (await call(createExpense, '/api/expenses', { method: 'POST', body })).body
    await afterSaving()
    await waitFor(() => expect(text()).toContain('Ganancia real$9,500.00'))

    await call(deleteExpense, `/api/expenses/${saved.id}`, { method: 'DELETE', id: saved.id })
    await afterSaving()
    await waitFor(() => expect(text()).toBe(before))
  })
})
