import { render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl'
import { ANA, CENTRO, NORTE, app, call, type Row } from '@/tests/helpers/in-memory-app'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GET as reportsSummary } from '@/app/api/reports/summary/route'
import { GET as services } from '@/app/api/services/route'
import spanish from '@/messages/es.json'
import spanishReports from '@/messages/reports.es.json'
import { PatientsCapacityTab } from './PatientsCapacityTab'

vi.unmock('next-intl')
const permissions = vi.hoisted(() => ({ denied: [] as string[] }))
vi.mock('@/hooks/use-permissions', () => ({
  useCanDo: (permission: string) => !permissions.denied.includes(permission),
}))

const ROUTES: Record<string, Parameters<typeof call>[0]> = {
  '/api/reports/summary': reportsSummary,
  '/api/services': services,
}
const messages = { ...spanish, reports: { ...spanish.reports, ...spanishReports.reports } }
const ALIKE_MONTHS = ['2025-05', '2025-06', '2025-07', '2025-08', '2025-09', '2025-10', '2025-11', '2025-12', '2026-01', '2026-02', '2026-03', '2026-04']
const may = { from: '2026-05-01', to: '2026-05-31' }

const openTab = (range = may, clinicId = CENTRO) => render(
  <NextIntlClientProvider locale="es" messages={messages as unknown as AbstractIntlMessages}>
    <PatientsCapacityTab clinicId={clinicId} range={range} canSeeServices />
  </NextIntlClientProvider>
)
const text = () => document.body.textContent ?? ''

/** One treatment of an hour. Without another patient, it is somebody who only came that day. */
const treatment = (treatment_date: string, service_id: string, extra: Row = {}): Row => {
  const id = `${service_id}-${treatment_date}`
  return {
    id, clinic_id: CENTRO, patient_id: `patient-${id}`, service_id, treatment_date, status: 'completed',
    price_cents: 100_000, amount_paid_cents: 100_000, is_paid: true, minutes: 60, ...extra,
  }
}
const days = (prefix: string, from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, index) => `${prefix}-${String(from + index).padStart(2, '0')}`)

async function clinicWith(treatments: Row[], tables: Record<string, Row[]> = {}) {
  app.reset({
    treatments,
    patients: treatments.map(({ patient_id }) => ({ id: patient_id, clinic_id: CENTRO, first_name: 'Paciente' })),
    services: ['limpieza', 'corona'].map((id) => ({ id, clinic_id: CENTRO, name: `Servicio ${id}`, est_minutes: 60, price_cents: 100_000 })),
    settings_time: [{ id: 'hours', clinic_id: CENTRO, work_days: 20, hours_per_day: 8, real_pct: 0.75 }],
    ...tables,
  })
  await app.signIn(ANA, CENTRO)
}

beforeEach(() => {
  permissions.denied = []
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 4, 20, 12))
  vi.stubGlobal('fetch', vi.fn(async (address: string) => {
    const { status, body } = await call(ROUTES[address.split('?')[0]], address)
    return new Response(JSON.stringify(body), { status })
  }))
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('PatientsCapacityTab', () => {
  it('counts until today, so the booked appointments are not patients yet', async () => {
    await clinicWith([])
    openTab()
    await waitFor(() => expect(fetch).toHaveBeenCalled())
    const asked = vi.mocked(fetch).mock.calls.map(([address]) => String(address))
    expect(asked).toContain(`/api/reports/summary?clinicId=${CENTRO}&from=2026-05-01&to=2026-05-20`)
  })

  it('says where the forecast comes from, with what the clinic was paid', async () => {
    await clinicWith([
      ...ALIKE_MONTHS.flatMap((month) => days(month, 1, 10).map((day) => treatment(day, 'limpieza'))),
      // Done and not paid yet: it is not money
      ...days('2026-04', 11, 20).map((day) => treatment(day, 'corona', { is_paid: false, amount_paid_cents: 0 })),
    ])
    openTab({ from: '2026-04-01', to: '2026-04-30' })

    expect(await screen.findByText('Si todo sigue como tus últimos meses')).toBeTruthy()
    expect(text()).toContain('Es el promedio de lo que cobraste en tus últimos meses completos.')
    expect(text()).toContain('Tus meses se parecen')
    expect(text()).toMatch(/Próximo mes\$10,000\.00Puede quedar entre/)
    expect(text()).not.toMatch(/confianza|tendencia|Más rentable/i)
  })

  it('warns about a service that is done less only when it used to be done often', async () => {
    const steady = days('2026-03', 1, 31).map((day) => treatment(day, 'limpieza'))
    await clinicWith([...steady, ...days('2026-03', 1, 12).map((day) => treatment(day, 'corona'))])
    openTab({ from: '2026-03-01', to: '2026-03-31' })

    expect(await screen.findByText('Servicios que se están haciendo menos')).toBeTruthy()
    expect(text()).toContain('Servicio coronaSe hizo 100% menos en la segunda mitad de estas fechas que en la primera.')
  })

  it('says how full the days are and how many treatments fit, without judging', async () => {
    const twice = days('2026-02', 1, 2).map((day) => treatment(day, 'limpieza', { patient_id: 'ana' }))
    await clinicWith(twice)
    openTab({ from: '2026-02-01', to: '2026-02-28' })

    expect(await screen.findByText('¿Qué tan llena está tu agenda?')).toBeTruthy()
    expect(text()).toMatch(/Te quedan \S+( \S+)? libres al día\. Caben \d+ tratamientos más\./)
    expect(text()).toMatch(/Pacientes con más de un tratamiento100%Pueden ser dos el mismo día/)
    expect(text()).not.toMatch(/no regresaron|Marketing|Excelente|Baja/i)
  })

  it('takes a clinic without hours to set them, unless the person may not', async () => {
    await clinicWith([])
    await app.signIn(ANA, NORTE)
    const { unmount } = openTab(may, NORTE)
    const link = await screen.findByRole('link', { name: 'Configurar mi horario' })
    expect(link.getAttribute('href')).toBe('/time')
    expect(text()).toContain('Todavía no se puede calcular. No hay meses completos con ingresos')
    unmount()

    permissions.denied = ['settings.view']
    openTab(may, NORTE)
    expect(await screen.findByText(/^Dinos cuántos días y horas abres/)).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Configurar mi horario' })).toBeNull()
  })
})
