import type * as React from 'react'
import { createPortal } from 'react-dom'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import messages from '@/messages/es.json'
import { ServiceQuickWizard } from './ServiceQuickWizard'

// The texts are part of what is checked, so the real ones are used
vi.unmock('next-intl')

type Reply = { status?: number; body?: unknown; after?: Promise<unknown>; offline?: boolean }
type Sent = { method: string; url: string; body?: unknown }

const OWNER = { workspaceRole: 'owner', clinicRole: 'admin', permissions: {} }
// The cost of one minute is 4.24
const SERVICES = [{ id: 'cleaning', name: 'Limpieza dental', est_minutes: 45, fixed_cost_cents: 19080 }]
const SUPPLIES = [
  { id: 'anesthesia', name: 'Anestesia lidocaína', price_cents: 115000, portions: 50 },
  { id: 'gloves', name: 'Guantes', price_cents: 18990, portions: 100 },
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

/** Chooses an option of a selector with the keyboard */
async function choose(label: string, option: string) {
  fireEvent.keyDown(screen.getByRole('combobox', { name: label }), { key: 'Enter' })
  fireEvent.keyDown(await screen.findByRole('option', { name: option }), { key: 'Enter' })
  await waitFor(() => expect(screen.queryByRole('option')).toBeNull())
}

/** A clinic where no service has a cost, so the schedule and the monthly costs are read */
const noCostYet = (changes: Record<string, Reply>) =>
  Object.assign(api, {
    'GET /api/services': { body: [] },
    'GET /api/settings/time': { body: { data: { work_days: 22, hours_per_day: 8, real_pct: 80 } } },
    'GET /api/fixed-costs': { body: { data: [{ amount_cents: 3585050 }] } },
    'GET /api/assets/summary': { body: { data: { monthly_depreciation_cents: 0 } } },
    ...changes,
  })

/** Fills in the first step and leaves the wizard in the recipe */
async function fillBasics({ name = 'Pulpotomía', minutes = '30', markup = '60' } = {}) {
  await screen.findByRole('button', { name: 'Siguiente' })
  type('Nombre del Servicio', name)
  type('Duración (minutos)', minutes)
  type('Recargo sobre costo (%)', markup)
  press('Siguiente')
  await screen.findByRole('button', { name: 'Atrás' })
}

describe('ServiceQuickWizard', () => {
  // The test browser does not scroll. A current Chrome answers with a promise
  beforeAll(() => {
    Element.prototype.scrollIntoView = vi.fn(async () => {})
  })
  beforeEach(() => {
    document.cookie = 'clinicId=clinic-1; path=/'
    requests.length = 0
    onDone.mockReset()
    onCancel.mockReset()
    api = {
      'GET /api/permissions/my': { body: OWNER },
      'GET /api/services': { body: SERVICES },
      'GET /api/supplies': { body: { data: SUPPLIES } },
    }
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

  it('waits for the costs of the clinic before showing anything else', async () => {
    let arrive = () => {}
    api['GET /api/services'].after = new Promise<void>((resolve) => { arrive = resolve })
    setup()

    expect(await screen.findByText('Leyendo los costos de tu clínica...')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Siguiente' })).toBeNull()

    arrive()
    expect(await screen.findByRole('button', { name: 'Siguiente' })).toBeTruthy()
  })

  it('offers to read the costs again when it failed', async () => {
    api['GET /api/services'] = { status: 500 }
    setup()
    expect(await screen.findByText(/No se pudieron leer los costos/)).toBeTruthy()

    api['GET /api/services'] = { body: SERVICES }
    press('Intentar de nuevo')
    expect(await screen.findByRole('button', { name: 'Siguiente' })).toBeTruthy()
  })

  it('asks for the working hours only when they are missing, and goes on with the service', async () => {
    noCostYet({ 'GET /api/settings/time': { body: { data: null } }, 'POST /api/settings/time': { body: { data: {} } } })
    setup()

    await screen.findByText(/falta tu horario de trabajo/)
    type('Días de Trabajo por Mes', '22')
    type('Horas por Día', '7.5')
    press('Guardar')
    expect(await screen.findByText('El mínimo es 50%')).toBeTruthy()

    type('Porcentaje de Productividad', '80')
    api['GET /api/services'] = { body: SERVICES }
    press('Guardar')
    expect(await screen.findByRole('button', { name: 'Siguiente' })).toBeTruthy()
    expect(requests.find(({ method }) => method === 'POST')?.body).toEqual({ work_days: 22, hours_per_day: 7.5, real_pct: 80 })
  })

  it('keeps the numbers as they are typed and explains the wrong ones', async () => {
    setup()
    await screen.findByRole('button', { name: 'Siguiente' })
    const minutes = screen.getByLabelText('Duración (minutos)') as HTMLInputElement

    type('Duración (minutos)', '')
    expect(minutes.value).toBe('')
    press('Siguiente')
    expect(await screen.findByText('Escribe el nombre del servicio')).toBeTruthy()
    expect(screen.getByText('Escribe la duración en minutos completos, entre 1 y 1440')).toBeTruthy()
    expect(minutes.getAttribute('aria-invalid')).toBe('true')

    type('Duración (minutos)', '45')
    await waitFor(() => expect(minutes.getAttribute('aria-invalid')).toBe('false'))
    expect(minutes.value).toBe('45')
  })

  it('takes the focus, because the dialog leaves it in the form behind', async () => {
    setup()
    const name = await screen.findByLabelText('Nombre del Servicio')
    expect(document.activeElement).not.toBe(document.body)
    expect(document.activeElement?.contains(name)).toBe(true)
  })

  it('opens each step at its first field, because the dialog keeps the scroll of the last one', async () => {
    const scrollIntoView = vi.mocked(Element.prototype.scrollIntoView)
    const startsAt = (label: string) => {
      const shown = scrollIntoView.mock.contexts.at(-1) as Element | undefined
      return shown?.nextElementSibling?.contains(screen.getByLabelText(label))
    }
    scrollIntoView.mockClear()
    setup()

    await fillBasics()
    expect(startsAt('Insumos del Servicio')).toBe(true)
    press('Atrás')
    expect(startsAt('Nombre del Servicio')).toBe(true)
  })

  it('leaves a number when the wheel of the mouse turns over it, because the browser would change it', async () => {
    setup()
    await fillBasics()
    const quantity = screen.getByLabelText('Cantidad de Guantes')
    quantity.focus()
    fireEvent.wheel(quantity)
    expect(document.activeElement).not.toBe(quantity)

    press('Atrás')
    const minutes = screen.getByLabelText('Duración (minutos)')
    minutes.focus()
    fireEvent.wheel(minutes)
    expect(document.activeElement).not.toBe(minutes)
  })

  it('does not submit the form of the treatment around it, and keeps what was typed when going back', async () => {
    const submitTreatment = vi.fn((event: React.FormEvent) => event.preventDefault())
    render(
      <form onSubmit={submitTreatment}>
        <NextIntlClientProvider locale="es" messages={messages as unknown as AbstractIntlMessages}>
          {createPortal(<ServiceQuickWizard onDone={onDone} onCancel={onCancel} />, document.body)}
        </NextIntlClientProvider>
      </form>
    )
    await fillBasics({ name: 'Corona', minutes: '75', markup: '33.5' })
    expect(submitTreatment).not.toHaveBeenCalled()

    press('Atrás')
    const typed = (label: string) => (screen.getByLabelText(label) as HTMLInputElement).value
    expect([typed('Nombre del Servicio'), typed('Duración (minutos)'), typed('Recargo sobre costo (%)')]).toEqual(['Corona', '75', '33.5'])
  })

  it('stores the price and the markup that it shows', async () => {
    api['POST /api/services'] = { status: 201, body: { data: { id: 'new-service', name: 'Pulpotomía' } } }
    setup()

    await fillBasics()
    type('Cantidad de Anestesia lidocaína', '2')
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

  it('rounds to what the person chooses and stores that price', async () => {
    api['POST /api/services'] = { status: 201, body: { data: { id: 'new-service', name: 'Pulpotomía' } } }
    setup()
    await fillBasics()
    press('Siguiente')

    // 30 x 4.24 = 127.20, x 1.6 = 203.52
    expect(await screen.findByText('$200.00')).toBeTruthy()
    await choose('Redondear a', '$1.00')
    expect(screen.getByText('$204.00')).toBeTruthy()
    press('Crear')
    await waitFor(() => expect(onDone).toHaveBeenCalled())
    expect(requests.find(({ method }) => method === 'POST')?.body).toMatchObject({ original_price_cents: 20400 })
  })

  it('does not create a service for free and warns when the price is below the cost', async () => {
    setup()
    // 3 x 4.24 = 12.72 rounds down to nothing
    await fillBasics({ minutes: '3', markup: '10' })
    press('Siguiente')
    expect(await screen.findByText(/El precio queda en \$0\.00/)).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Crear' }) as HTMLButtonElement).disabled).toBe(true)

    // 12.72 x 1.1 = 13.99 rounds down to 10.00
    await choose('Redondear a', '$10.00')
    expect(screen.getByText(/por debajo del costo, que es \$12\.72/)).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Crear' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('goes back to the name when another service has it, and keeps the rest', async () => {
    api['POST /api/services'] = { status: 409, body: { error: 'duplicate_service_name', message: 'Ya existe' } }
    setup()
    await fillBasics({ name: 'Limpieza dental', minutes: '45' })
    type('Cantidad de Guantes', '2')
    press('Siguiente')
    press('Crear')

    expect(await screen.findByText('Ya existe un servicio con ese nombre. Usa un nombre diferente')).toBeTruthy()
    expect((screen.getByLabelText('Duración (minutos)') as HTMLInputElement).value).toBe('45')
    press('Siguiente')
    await waitFor(() => expect(screen.getByLabelText('Nombre del Servicio')).toBeTruthy())
    expect(screen.getByText('Ya existe un servicio con ese nombre. Usa un nombre diferente')).toBeTruthy()

    type('Nombre del Servicio', 'Limpieza profunda')
    expect(screen.queryByText(/Ya existe un servicio/)).toBeNull()
    press('Siguiente')
    expect(((await screen.findByLabelText('Cantidad de Guantes')) as HTMLInputElement).value).toBe('2')
  })

  it.each([
    [{ status: 400, body: { error: 'Validation failed', message: 'Escribe un precio más bajo' } }, 'Escribe un precio más bajo'],
    [{ status: 403, body: { error: 'Forbidden', message: 'You do not have permission: services.create' } }, /Tu cuenta no tiene permiso/],
    [{ status: 500, body: { error: 'Internal server error' } }, 'Error al guardar el servicio'],
    [{ offline: true }, /No hay conexión/],
  ])('explains why the service was not created and lets the person try again %#', async (reply, text) => {
    api['POST /api/services'] = reply
    setup()
    await fillBasics()
    press('Siguiente')
    press('Crear')

    expect(await screen.findByText(text)).toBeTruthy()
    expect(screen.queryByText(/Forbidden|permission:|Internal/)).toBeNull()
    api['POST /api/services'] = { status: 201, body: { data: { id: 'new-service', name: 'Pulpotomía' } } }
    press('Crear')
    await waitFor(() => expect(onDone).toHaveBeenCalledOnce())
  })

  it('creates one service however many times it is pressed', async () => {
    api['POST /api/services'] = { status: 201, body: { data: { id: 'new-service', name: 'Pulpotomía' } } }
    setup()
    await fillBasics()
    press('Siguiente')
    const create = screen.getByRole('button', { name: 'Crear' })
    for (let times = 0; times < 3; times++) fireEvent.click(create)
    await waitFor(() => expect(onDone).toHaveBeenCalledOnce())
    fireEvent.click(create)
    expect(requests.filter(({ method }) => method === 'POST')).toHaveLength(1)
  })

  it('tells a role that cannot create services before it fills anything in', async () => {
    api['GET /api/permissions/my'] = { body: { workspaceRole: 'viewer', clinicRole: 'assistant', permissions: { 'services.view': true } } }
    setup()
    expect(await screen.findByText(/Tu cuenta no puede crear servicios/)).toBeTruthy()
    press('Cerrar')
    expect(onCancel).toHaveBeenCalledOnce()
  })

  it('takes fractions of a portion and points at the quantity that is empty or zero', async () => {
    setup()
    await fillBasics()
    type('Cantidad de Anestesia lidocaína', '0.25')
    type('Cantidad de Guantes', '2')
    type('Cantidad de Guantes', '')
    // The wrong one is out of sight
    type('Insumos del Servicio', 'anestesia LIDOCAINA')
    expect(screen.queryByLabelText('Cantidad de Guantes')).toBeNull()

    press('Siguiente')
    expect(await screen.findByText(/Escribe una cantidad mayor que cero/)).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByLabelText('Cantidad de Guantes'))
    expect(screen.queryByRole('button', { name: 'Crear' })).toBeNull()

    type('Cantidad de Guantes', '0')
    press('Siguiente')
    expect(screen.getByText(/Escribe una cantidad mayor que cero/)).toBeTruthy()

    press('Quitar Guantes de la receta')
    expect(screen.queryByText(/Escribe una cantidad mayor que cero/)).toBeNull()
    expect(screen.getByText('$5.75')).toBeTruthy()
    press('Siguiente')
    expect(await screen.findByRole('button', { name: 'Crear' })).toBeTruthy()
  })

  it('lists every supply of the clinic, also the ones that share a name', async () => {
    api['GET /api/supplies'] = { body: { data: [...SUPPLIES, { ...SUPPLIES[1], id: 'other-gloves', price_cents: 25000 }] } }
    setup()
    await fillBasics()
    expect(requests.find(({ url }) => url.startsWith('/api/supplies'))?.url).toBe('/api/supplies')
    expect(screen.getAllByLabelText('Cantidad de Guantes')).toHaveLength(2)
    expect(screen.getByText('Costo por porción: $2.50')).toBeTruthy()
  })

  it('offers to load the supplies again when it failed', async () => {
    api['GET /api/supplies'] = { status: 500, body: { message: 'Convex exploded' } }
    setup()
    await fillBasics()
    expect(await screen.findByText('No se pudieron cargar los insumos')).toBeTruthy()
    expect(screen.queryByText(/exploded/)).toBeNull()

    api['GET /api/supplies'] = { body: { data: SUPPLIES } }
    press('Intentar de nuevo')
    expect(await screen.findByLabelText('Cantidad de Guantes')).toBeTruthy()
  })

  it('asks before deleting a supply of the clinic, and says why it could not', async () => {
    api['DELETE /api/supplies/gloves'] = { status: 409, body: { message: 'No se puede eliminar porque lo usa el servicio Limpieza.' } }
    setup()
    await fillBasics()
    type('Cantidad de Guantes', '2')
    press('Eliminar Guantes de los insumos de la clínica')
    expect(screen.getByText(/Se eliminará «Guantes»/)).toBeTruthy()
    press('Cancelar')
    expect(screen.queryByText(/Se eliminará/)).toBeNull()
    expect(requests.some(({ method }) => method === 'DELETE')).toBe(false)

    press('Eliminar Guantes de los insumos de la clínica')
    press('Eliminar')
    expect(await screen.findByText('No se puede eliminar porque lo usa el servicio Limpieza.')).toBeTruthy()
    expect(screen.getByText('$3.80')).toBeTruthy()

    api['DELETE /api/supplies/gloves'] = { body: { data: null } }
    press('Eliminar')
    await waitFor(() => expect(screen.queryByLabelText('Cantidad de Guantes')).toBeNull())
    expect(screen.getByText('$0.00')).toBeTruthy()
  })

  it('does not offer to create or delete supplies to a role that cannot', async () => {
    api['GET /api/permissions/my'] = { body: { workspaceRole: 'admin', permissions: { 'services.create': true } } }
    setup()
    await fillBasics()
    expect(screen.queryByRole('button', { name: /^Eliminar/ })).toBeNull()
    expect(screen.queryByText('Crear insumo rápido')).toBeNull()
  })

  /** Fills in a supply that is not in the catalog */
  const writeSupply = ({ name = 'Eyector', price = '1234.50', portions = '100' } = {}) => {
    type('Nombre del Insumo', name)
    type('Precio por Presentación', price)
    type('Porciones por presentación', portions)
  }

  it('creates a supply and puts it in the recipe', async () => {
    api['POST /api/supplies'] = { status: 201, body: { data: { id: 'ejector', name: 'Eyector', price_cents: 123450, portions: 100 } } }
    setup()
    await fillBasics()
    writeSupply()
    press('Agregar')

    expect(await screen.findByText('«Eyector» se agregó a la receta.')).toBeTruthy()
    expect(requests.find(({ method }) => method === 'POST')?.body).toEqual({
      name: 'Eyector',
      category: 'insumo',
      presentation: 'Paquete',
      price_pesos: 1234.5,
      portions: 100,
    })
    expect((screen.getByLabelText('Cantidad de Eyector') as HTMLInputElement).value).toBe('1')
    expect(screen.getByText('$12.35')).toBeTruthy()
    // Ready for the next one
    expect((screen.getByLabelText('Nombre del Insumo') as HTMLInputElement).value).toBe('')
    expect((screen.getByLabelText('Precio por Presentación') as HTMLInputElement).value).toBe('')
  })

  it('explains what is wrong in a new supply and keeps it when it could not be saved', async () => {
    setup()
    await fillBasics()
    press('Agregar')
    expect(await screen.findByText('Escribe el nombre del insumo')).toBeTruthy()
    expect(screen.getByText(/Escribe cuánto cuesta/)).toBeTruthy()
    expect(screen.getByText(/Escribe cuántas porciones trae/)).toBeTruthy()

    writeSupply({ portions: '0' })
    press('Agregar')
    await waitFor(() => expect(screen.queryByText('Escribe el nombre del insumo')).toBeNull())
    expect(screen.getByText(/Escribe cuántas porciones trae/)).toBeTruthy()
    expect(requests.some(({ method }) => method === 'POST')).toBe(false)

    api['POST /api/supplies'] = { status: 500, body: { error: 'Convex exploded' } }
    type('Porciones por presentación', '40')
    press('Agregar')
    expect(await screen.findByText('Error al guardar el insumo')).toBeTruthy()
    expect((screen.getByLabelText('Nombre del Insumo') as HTMLInputElement).value).toBe('Eyector')
  })

  it('uses the supply of the clinic when a new one has the same name', async () => {
    setup()
    await fillBasics()
    writeSupply({ name: ' anestesia  LIDOCAINA', price: '900', portions: '10' })
    press('Agregar')

    expect(await screen.findByText(/ya estaba en tus insumos/)).toBeTruthy()
    expect(requests.some(({ method }) => method === 'POST')).toBe(false)
    expect((screen.getByLabelText('Cantidad de Anestesia lidocaína') as HTMLInputElement).value).toBe('1')
    expect(screen.getByText('$23.00')).toBeTruthy()
  })

  it('does not go on without a supply that was written but not added', async () => {
    setup()
    await fillBasics()
    writeSupply()
    press('Siguiente')
    expect(await screen.findByText(/Este insumo todavía no está en la receta/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Crear' })).toBeNull()

    // Going back does not lose it either
    press('Atrás')
    press('Siguiente')
    expect(((await screen.findByLabelText('Nombre del Insumo')) as HTMLInputElement).value).toBe('Eyector')

    writeSupply({ name: '', price: '', portions: '' })
    await waitFor(() => expect(screen.queryByText(/Este insumo todavía no está/)).toBeNull())
    press('Siguiente')
    expect(await screen.findByRole('button', { name: 'Crear' })).toBeTruthy()
  })

  it('says when the fixed costs are missing', async () => {
    noCostYet({
      'GET /api/fixed-costs': { body: { data: [] } },
      'GET /api/assets/summary': { body: { data: { monthly_depreciation_cents: 0 } } },
    })
    setup()
    expect(await screen.findByText(/Faltan los costos fijos de la clínica/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Abrir Costos fijos' })).toBeTruthy()
    press('Cancelar')
    expect(onCancel).toHaveBeenCalledOnce()
  })

  it('does not offer to fill in costs to somebody who cannot', async () => {
    api['GET /api/permissions/my'] = { body: { workspaceRole: 'admin', permissions: { 'services.create': true } } }
    const hidden = { status: 403, body: { error: 'Forbidden' } }
    noCostYet({ 'GET /api/fixed-costs': hidden, 'GET /api/assets/summary': hidden })
    setup()
    expect(await screen.findByText(/No se puede calcular el precio/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Guardar' })).toBeNull()
    press('Cerrar')
    await waitFor(() => expect(onCancel).toHaveBeenCalledOnce())
  })
})
