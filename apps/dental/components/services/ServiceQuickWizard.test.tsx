import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import messages from '@/messages/es.json'
import { ServiceQuickWizard } from './ServiceQuickWizard'

// The texts are part of what is checked, so the real ones are used
vi.unmock('next-intl')

type Reply = { status?: number; body?: unknown; after?: Promise<unknown> }
type Sent = { method: string; url: string; body?: unknown }

const OWNER = { workspaceRole: 'owner', clinicRole: 'admin', permissions: {} }
const COSTS = { per_minute_cents: 424, monthly_fixed_cents: 3585050, effective_minutes_per_month: 8448 }
const SUPPLIES = [
  { id: 'anesthesia', name: 'Anestesia local', price_cents: 115000, portions: 50, cost_per_portion_cents: 2300 },
  { id: 'gloves', name: 'Guantes', price_cents: 18990, portions: 100, cost_per_portion_cents: 190 },
]

const onDone = vi.fn()
const onCancel = vi.fn()
const requests: Sent[] = []
let api: Record<string, Reply>

function setup() {
  render(
    <NextIntlClientProvider locale="es" messages={messages as unknown as AbstractIntlMessages}>
      <ServiceQuickWizard onDone={onDone} onCancel={onCancel} />
    </NextIntlClientProvider>
  )
}

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })

describe('ServiceQuickWizard', () => {
  beforeEach(() => {
    requests.length = 0
    onDone.mockReset()
    onCancel.mockReset()
    api = {
      'GET /api/permissions/my': { body: OWNER },
      'GET /api/time/cost-per-minute': { body: { data: COSTS } },
      'GET /api/supplies': { body: { data: SUPPLIES } },
    }
    vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
      const method = init.method ?? 'GET'
      requests.push({ method, url, body: init.body ? JSON.parse(String(init.body)) : undefined })
      const { status = 200, body = {}, after } = api[`${method} ${url.split('?')[0]}`] ?? { status: 404 }
      await after
      return new Response(JSON.stringify(body), { status })
    })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('waits for the costs of the clinic before showing anything else', async () => {
    let arrive = () => {}
    api['GET /api/time/cost-per-minute'].after = new Promise<void>((resolve) => { arrive = resolve })
    setup()

    expect(await screen.findByText('Leyendo los costos de tu clínica...')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Siguiente' })).toBeNull()

    arrive()
    expect(await screen.findByRole('button', { name: 'Siguiente' })).toBeTruthy()
  })

  it('offers to read the costs again when it failed', async () => {
    api['GET /api/time/cost-per-minute'] = { status: 500 }
    setup()
    expect(await screen.findByText(/No se pudieron leer los costos/)).toBeTruthy()

    api['GET /api/time/cost-per-minute'] = { body: { data: COSTS } }
    press('Intentar de nuevo')
    expect(await screen.findByRole('button', { name: 'Siguiente' })).toBeTruthy()
  })

  it('asks for the working hours only when they are missing, and goes on with the service', async () => {
    api['GET /api/time/cost-per-minute'] = { body: { data: { ...COSTS, per_minute_cents: 0, effective_minutes_per_month: 0 } } }
    api['POST /api/settings/time'] = { body: { data: {} } }
    setup()

    await screen.findByText(/falta tu horario de trabajo/)
    type('Días de Trabajo por Mes', '22')
    type('Horas por Día', '7.5')
    press('Guardar')
    expect(await screen.findByText('El mínimo es 50%')).toBeTruthy()

    type('Porcentaje de Productividad', '80')
    api['GET /api/time/cost-per-minute'] = { body: { data: COSTS } }
    press('Guardar')
    expect(await screen.findByRole('button', { name: 'Siguiente' })).toBeTruthy()
    expect(requests.find(({ method }) => method === 'POST')?.body).toEqual({ work_days: 22, hours_per_day: 7.5, real_pct: 80 })
  })

  it('stores the price and the markup that it shows', async () => {
    api['POST /api/services'] = { status: 201, body: { data: { id: 'new-service', name: 'Pulpotomía' } } }
    setup()

    await screen.findByRole('button', { name: 'Siguiente' })
    fireEvent.change(screen.getByPlaceholderText('Ej: Limpieza dental'), { target: { value: 'Pulpotomía' } })
    press('Siguiente')
    fireEvent.change(screen.getAllByRole('spinbutton')[0], { target: { value: '2' } })
    press('Siguiente')

    // 30 x 4.24 = 127.20 and 2 x 23.00 = 46.00, 173.20 x 1.6 = 277.12, to the nearest 50 pesos
    expect(screen.getByText('$127.20')).toBeTruthy()
    expect(screen.getByText('$46.00')).toBeTruthy()
    expect(screen.getByText('$300.00')).toBeTruthy()
    press('Crear')

    await waitFor(() => expect(onDone).toHaveBeenCalledWith({ value: 'new-service', label: 'Pulpotomía' }))
    expect(requests.find(({ method }) => method === 'POST')?.body).toEqual({
      name: 'Pulpotomía',
      est_minutes: 30,
      margin_pct: 60,
      original_price_cents: 30000,
      supplies: [{ supply_id: 'anesthesia', qty: 2 }],
    })
  })

  it('says when the fixed costs are missing', async () => {
    api['GET /api/time/cost-per-minute'] = { body: { data: { ...COSTS, per_minute_cents: 0, monthly_fixed_cents: 0 } } }
    setup()
    expect(await screen.findByText(/Faltan los costos fijos de la clínica/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Abrir Costos fijos' })).toBeTruthy()
    press('Cancelar')
    expect(onCancel).toHaveBeenCalledOnce()
  })

  it('does not offer to fill in costs to somebody who cannot', async () => {
    api['GET /api/permissions/my'] = { body: { workspaceRole: 'admin', permissions: { 'services.create': true } } }
    api['GET /api/time/cost-per-minute'] = { status: 403 }
    api['GET /api/services'] = { body: [] }
    setup()
    expect(await screen.findByText(/No se puede calcular el precio/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Guardar' })).toBeNull()
    press('Cerrar')
    await waitFor(() => expect(onCancel).toHaveBeenCalledOnce())
  })
})
