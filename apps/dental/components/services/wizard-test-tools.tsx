import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl'
import { afterEach, beforeAll, beforeEach, vi } from 'vitest'
import messages from '@/messages/es.json'
import { ServiceQuickWizard } from './ServiceQuickWizard'

type Reply = { status?: number; body?: unknown; after?: Promise<unknown>; offline?: boolean }
type Sent = { method: string; url: string; body?: unknown }

vi.mock('@/hooks/use-permissions', () => ({
  usePermissions: () => ({ can: (permission: string) => role.can(permission), loading: false, error: null }),
}))

// The cost of one minute is 4.24
export const SERVICES = [{ id: 'cleaning', name: 'Limpieza dental', est_minutes: 45, fixed_cost_cents: 19080 }]
export const SUPPLIES = [
  { id: 'anesthesia', name: 'Anestesia lidocaína', price_cents: 115000, portions: 50 },
  { id: 'gloves', name: 'Guantes', price_cents: 18990, portions: 100 },
]

export const onDone = vi.fn()
export const onCancel = vi.fn()
/** What the wizard asked for in the test */
export const requests: Sent[] = []
/** What the person can do in the test */
export const role = { can: (_permission: string) => true }
/** What the server answers in the test */
export const api: Record<string, Reply> = {}

/** The wizard with the texts that people read */
export const Wizard = () => (
  <NextIntlClientProvider locale="es" messages={messages as unknown as AbstractIntlMessages}>
    <ServiceQuickWizard onDone={onDone} onCancel={onCancel} />
  </NextIntlClientProvider>
)

export const setup = () => void render(<Wizard />)
export const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
export const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })

/** Fills in the first step and leaves the wizard in the recipe */
export async function fillBasics({ name = 'Pulpotomía', minutes = '30', markup = '60' } = {}) {
  await screen.findByRole('button', { name: 'Siguiente' })
  type('Nombre del Servicio', name)
  type('Duración (minutos)', minutes)
  type('Ganancia sobre el costo (%)', markup)
  press('Siguiente')
  await screen.findByRole('button', { name: 'Atrás' })
}

/** Fills in a supply that is not in the catalog */
export function writeSupply({ name = 'Eyector', price = '1234.50', portions = '100' } = {}) {
  type('Nombre del Insumo', name)
  type('Precio por Presentación', price)
  type('¿Para cuántas porciones alcanza?', portions)
}

/** An owner in a clinic with one service and two supplies */
export function withFakeClinic() {
  // The test browser does not scroll. A current Chrome answers with a promise
  beforeAll(() => {
    Element.prototype.scrollIntoView = vi.fn(async () => {})
  })
  beforeEach(() => {
    document.cookie = 'clinicId=clinic-1; path=/'
    requests.length = 0
    onDone.mockReset()
    onCancel.mockReset()
    role.can = () => true
    for (const answer of Object.keys(api)) delete api[answer]
    Object.assign(api, {
      'GET /api/services': { body: SERVICES },
      'GET /api/supplies': { body: { data: SUPPLIES } },
    })
    vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
      const method = init.method ?? 'GET'
      requests.push({ method, url, body: init.body ? JSON.parse(String(init.body)) : undefined })
      const { status = 200, body = {}, after, offline } = api[`${method} ${url.split('?')[0]}`] ?? { status: 404 }
      await after
      if (offline) throw new TypeError('Failed to fetch')
      return new Response(JSON.stringify(body), { status })
    })
  })
  afterEach(() => vi.unstubAllGlobals())
}
