import type * as React from 'react'
import { createPortal } from 'react-dom'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { toast } from 'sonner'
import { describe, expect, it, vi } from 'vitest'
import {
  SERVICES, Wizard, api, fillBasics, onCancel, onDone, press, requests, role, setup, type, withFakeClinic, writeSupply,
} from './wizard-test-tools'

// The texts are part of what is checked, so the real ones are used
vi.unmock('next-intl')
vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => ({ currentClinic: { id: 'clinic-1' } }) }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

/** Chooses an option of a selector with the keyboard */
async function choose(label: string, option: string) {
  fireEvent.keyDown(screen.getByRole('combobox', { name: label }), { key: 'Enter' })
  fireEvent.keyDown(await screen.findByRole('option', { name: option }), { key: 'Enter' })
  await waitFor(() => expect(screen.queryByRole('option')).toBeNull())
}

const price = () => screen.getByLabelText('Precio') as HTMLInputElement
const created = () => requests.find(({ method }) => method === 'POST')?.body

/** A clinic where no service has a cost, so the schedule and the monthly costs are read */
const noCostYet = (changes: typeof api) =>
  Object.assign(api, {
    'GET /api/services': { body: [] },
    'GET /api/settings/time': { body: { data: { work_days: 22, hours_per_day: 8, real_pct: 80 } } },
    'GET /api/fixed-costs': { body: { data: [{ amount_cents: 3585050 }] } },
    'GET /api/assets/summary': { body: { data: { monthly_depreciation_cents: 0 } } },
    ...changes,
  })

describe('ServiceQuickWizard', () => {
  withFakeClinic()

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
    noCostYet({ 'GET /api/settings/time': { body: { data: null } }, 'POST /api/settings/time': { offline: true } })
    setup()

    await screen.findByText(/falta tu horario de trabajo/)
    type('Días de Trabajo por Mes', '22')
    type('Horas por Día', '7.5')
    press('Guardar')
    expect(await screen.findByText('El mínimo es 10%')).toBeTruthy()

    type('Porcentaje de Productividad', '40')
    expect(screen.getByText(/lo usual va de 50% a 95%/)).toBeTruthy()
    type('Porcentaje de Productividad', '70')
    expect(screen.queryByText(/lo usual va de 50% a 95%/)).toBeNull()
    press('Guardar')
    expect(await screen.findByText(/No hay conexión/)).toBeTruthy()
    type('Porcentaje de Productividad', '80')
    expect(screen.queryByText(/No hay conexión/)).toBeNull()

    Object.assign(api, { 'GET /api/services': { body: SERVICES }, 'POST /api/settings/time': { body: { data: {} } } })
    press('Guardar')
    expect(await screen.findByRole('button', { name: 'Siguiente' })).toBeTruthy()
    expect(requests.filter(({ method }) => method === 'POST').pop()?.body).toMatchObject({ work_days: 22, hours_per_day: 7.5, real_pct: 80 })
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
        {createPortal(<Wizard />, document.body)}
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
    expect(price().value).toBe('300.00')
    press('Crear')

    await waitFor(() => expect(onDone).toHaveBeenCalledWith({ value: 'new-service', label: 'Pulpotomía' }))
    expect(created()).toEqual({
      id: expect.any(String),
      clinic_id: 'clinic-1',
      name: 'Pulpotomía',
      est_minutes: 30,
      margin_pct: 60,
      original_price_cents: 30000,
      supplies: [{ supply_id: 'anesthesia', qty: 2 }],
    })
  })

  it('proposes 40% over the cost at the nearest 50 pesos, the same as the form of the services', async () => {
    setup()
    await screen.findByRole('button', { name: 'Siguiente' })
    expect((screen.getByLabelText('Recargo sobre costo (%)') as HTMLInputElement).value).toBe('40')
    // 118 x 4.24 = 500.32, x 1.4 = 700.45
    await fillBasics({ minutes: '118', markup: '40' })
    press('Siguiente')
    expect(price().value).toBe('700.00')
  })

  it('charges the price that the person types, until another markup or rounding is chosen', async () => {
    api['POST /api/services'] = { status: 201, body: { data: { id: 'new-service', name: 'Pulpotomía' } } }
    setup()
    await fillBasics()
    press('Siguiente')
    type('Precio', '249.90')

    // Looking at the recipe does not lose it, another markup does
    press('Atrás')
    press('Siguiente')
    expect(price().value).toBe('249.90')
    press('Atrás')
    press('Atrás')
    await fillBasics({ markup: '40' })
    press('Siguiente')
    // 127.20 x 1.4 = 178.08
    expect(price().value).toBe('200.00')

    type('Precio', '249.90')
    await choose('Redondear a', '$10.00')
    expect(price().value).toBe('180.00')
    type('Precio', '249.90')
    expect(screen.getByText('96.5')).toBeTruthy()
    fireEvent.submit(price().closest('form') as HTMLFormElement)
    await waitFor(() => expect(onDone).toHaveBeenCalledOnce())
    expect(created()).toMatchObject({ original_price_cents: 24990, margin_pct: 96.46 })
  })

  it('shows the proposed price to somebody who cannot set prices, and leaves it to the API', async () => {
    role.can = (permission) => permission !== 'services.set_prices'
    api['POST /api/services'] = { status: 201, body: { data: { id: 'new-service', name: 'Pulpotomía' } } }
    setup()
    await screen.findByRole('button', { name: 'Siguiente' })
    type('Nombre del Servicio', 'Pulpotomía')
    expect(screen.queryByLabelText('Recargo sobre costo (%)')).toBeNull()
    press('Siguiente')
    await screen.findByRole('button', { name: 'Atrás' })
    press('Siguiente')

    // 30 x 4.24 = 127.20, x 1.4 = 178.08
    expect(price().value).toBe('200.00')
    expect(price().readOnly).toBe(true)
    expect(screen.getByText(/Tu cuenta no puede cambiar precios ni descuentos/)).toBeTruthy()
    expect(screen.queryByLabelText('Redondear a')).toBeNull()
    press('Crear')
    await waitFor(() => expect(onDone).toHaveBeenCalledOnce())
    expect(created()).toEqual({ id: expect.any(String), clinic_id: 'clinic-1', name: 'Pulpotomía', est_minutes: 30, supplies: [] })
  })

  it('rounds to what the person chooses and stores that price', async () => {
    api['POST /api/services'] = { status: 201, body: { data: { id: 'new-service', name: 'Pulpotomía' } } }
    setup()
    await fillBasics()
    press('Siguiente')

    // 30 x 4.24 = 127.20, x 1.6 = 203.52
    expect(price().value).toBe('200.00')
    await choose('Redondear a', '$1.00')
    expect(price().value).toBe('204.00')
    press('Crear')
    await waitFor(() => expect(onDone).toHaveBeenCalled())
    expect(created()).toMatchObject({ original_price_cents: 20400 })
  })

  it('never proposes to sell at a loss, although the nearest multiple is below the cost', async () => {
    setup()
    // 3 x 4.24 = 12.72, x 1.1 = 13.99
    await fillBasics({ minutes: '3', markup: '10' })
    press('Siguiente')
    await waitFor(() => expect(price().value).toBe('50.00'))
    await choose('Redondear a', '$10.00')
    expect(price().value).toBe('20.00')
    expect(screen.queryByText(/por debajo del costo/)).toBeNull()
  })

  it('does not create a service for free and warns when the price that was written is below the cost', async () => {
    setup()
    await fillBasics({ minutes: '3' })
    press('Siguiente')
    await waitFor(() => expect(price()).toBeTruthy())
    fireEvent.change(price(), { target: { value: '0' } })
    expect(screen.getByText(/El precio queda en \$0\.00/)).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Crear' }) as HTMLButtonElement).disabled).toBe(true)

    fireEvent.change(price(), { target: { value: '10' } })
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

  it('tells the server that it is the same service when the answer got lost and it is created again', async () => {
    api['POST /api/services'] = { offline: true }
    setup()
    await fillBasics()
    press('Siguiente')
    press('Crear')
    expect(await screen.findByText(/No hay conexión/)).toBeTruthy()

    // Looking at the recipe in between changes nothing
    press('Atrás')
    press('Siguiente')
    api['POST /api/services'] = { body: { data: { id: 'stored', name: 'Pulpotomía' } } }
    press('Crear')
    await waitFor(() => expect(onDone).toHaveBeenCalledWith({ value: 'stored', label: 'Pulpotomía' }))
    const [first, second] = requests.filter(({ method }) => method === 'POST').map(({ body }) => (body as { id: string }).id)
    expect(first).toMatch(/^[0-9a-f-]{36}$/)
    expect(second).toBe(first)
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

  it.each([
    ['success', { status: 201, body: { data: { id: 'new-service', name: 'Pulpotomía' } } }, '«Pulpotomía» se creó en tu lista de servicios. El tratamiento se quedó como estaba. Para elegirlo, vuelve a entrar a Tratamientos.'],
    ['error', { offline: true }, '«Pulpotomía» no se creó. No hay conexión. Revisa tu internet e inténtalo de nuevo.'],
  ] as const)('leaves the treatment as it is when the answer arrives after closing the wizard, and says how it ended: %s', async (kind, reply, text) => {
    let arrive = () => {}
    api['POST /api/services'] = { ...reply, after: new Promise<void>((resolve) => { arrive = resolve }) }
    const { unmount } = render(<Wizard />)
    await fillBasics()
    press('Siguiente')
    press('Crear')
    // Nothing can be corrected any more in what is already on its way
    expect((screen.getByRole('button', { name: 'Atrás' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('combobox', { name: 'Redondear a' }) as HTMLButtonElement).disabled).toBe(true)
    expect(price().readOnly).toBe(true)

    unmount()
    arrive()
    await waitFor(() => expect(toast[kind]).toHaveBeenCalledWith(text))
    expect(onDone).not.toHaveBeenCalled()
  })

  it('shows each step before the second tap of a double tap can answer it', async () => {
    api['POST /api/services'] = { status: 201, body: { data: { id: 'new-service', name: 'Pulpotomía' } } }
    const tap = (name: string) => fireEvent.click(screen.getByRole('button', { name }), { detail: 1 })
    const passOneSecond = () => void vi.setSystemTime(Date.now() + 1000)
    setup()
    await fillBasics()
    tap('Siguiente')
    expect(screen.queryByRole('button', { name: 'Crear' })).toBeNull()

    passOneSecond()
    tap('Siguiente')
    tap('Crear')
    expect(price().value).toBe('200.00')
    expect(requests.some(({ method }) => method === 'POST')).toBe(false)

    passOneSecond()
    tap('Crear')
    await waitFor(() => expect(onDone).toHaveBeenCalledOnce())
    vi.useRealTimers()
  })

  it('reads and stores everything in the clinic on the screen when another tab changed the current one', async () => {
    const stored = (data: object) => ({ body: { data } })
    noCostYet({
      'GET /api/settings/time': { body: { data: null } },
      'POST /api/settings/time': stored({}),
      'POST /api/supplies': stored({ id: 'ejector', name: 'Eyector', price_cents: 123450, portions: 100 }),
      'DELETE /api/supplies/gloves': stored({}),
      'POST /api/services': stored({ id: 'new-service', name: 'Pulpotomía' }),
    })
    document.cookie = 'clinicId=clinic-2; path=/'
    setup()

    await screen.findByText(/falta tu horario de trabajo/)
    type('Días de Trabajo por Mes', '22')
    type('Horas por Día', '8')
    type('Porcentaje de Productividad', '80')
    api['GET /api/services'] = { body: SERVICES }
    press('Guardar')
    await fillBasics()
    writeSupply()
    press('Agregar')
    await screen.findByText('«Eyector» se agregó a la receta.')
    press('Eliminar Guantes de los insumos de la clínica')
    press('Eliminar')
    await waitFor(() => expect(screen.queryByLabelText('Cantidad de Guantes')).toBeNull())
    press('Siguiente')
    press('Crear')
    await waitFor(() => expect(onDone).toHaveBeenCalled())

    expect(requests.map(({ method }) => method).filter((method) => method !== 'GET')).toEqual(['POST', 'POST', 'DELETE', 'POST'])
    for (const { method, url, body } of requests) {
      const { clinic_id } = (body ?? {}) as { clinic_id?: string }
      const inAddress = new URL(url, 'http://localhost').searchParams.get('clinicId')
      // The API reads it from the body when it stores something
      expect([method, url, method === 'POST' ? clinic_id : inAddress]).toEqual([method, url, 'clinic-1'])
    }
  })

  it('tells a role that cannot create services before it fills anything in', async () => {
    role.can = (permission) => permission === 'services.view'
    setup()
    expect(await screen.findByText(/Tu cuenta no puede crear servicios/)).toBeTruthy()
    press('Cerrar')
    expect(onCancel).toHaveBeenCalledOnce()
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
    role.can = (permission) => permission === 'services.create'
    const hidden = { status: 403, body: { error: 'Forbidden' } }
    noCostYet({ 'GET /api/fixed-costs': hidden, 'GET /api/assets/summary': hidden })
    setup()
    expect(await screen.findByText(/No se puede calcular el precio/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Guardar' })).toBeNull()
    press('Cerrar')
    await waitFor(() => expect(onCancel).toHaveBeenCalledOnce())
  })
})
