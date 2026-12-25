import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { SUPPLIES, api, fillBasics, press, requests, role, setup, type, withFakeClinic, writeSupply } from './wizard-test-tools'

// The texts are part of what is checked, so the real ones are used
vi.unmock('next-intl')

describe('RecipeStep', () => {
  withFakeClinic()

  it('takes fractions of a portion and points at the quantity that is empty or zero', async () => {
    setup()
    await fillBasics()
    type('Porciones que usas de Anestesia lidocaína', '0.25')
    type('Porciones que usas de Guantes', '2')
    type('Porciones que usas de Guantes', '')
    // The wrong one is out of sight
    type('Insumos del Servicio', 'anestesia LIDOCAINA')
    expect(screen.queryByLabelText('Porciones que usas de Guantes')).toBeNull()

    press('Siguiente')
    expect(await screen.findByText(/Escribe una cantidad mayor que cero/)).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByLabelText('Porciones que usas de Guantes'))
    expect(screen.queryByRole('button', { name: 'Crear' })).toBeNull()

    type('Porciones que usas de Guantes', '0')
    press('Siguiente')
    expect(screen.getByText(/Escribe una cantidad mayor que cero/)).toBeTruthy()

    press('Quitar Guantes de este servicio')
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
    expect(screen.getAllByLabelText('Porciones que usas de Guantes')).toHaveLength(2)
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
    expect(await screen.findByLabelText('Porciones que usas de Guantes')).toBeTruthy()
  })

  it('asks before deleting a supply of the clinic, and says why it could not', async () => {
    api['DELETE /api/supplies/gloves'] = { status: 409, body: { message: 'No se puede eliminar porque lo usa el servicio Limpieza.' } }
    setup()
    await fillBasics()
    type('Porciones que usas de Guantes', '2')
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
    await waitFor(() => expect(screen.queryByLabelText('Porciones que usas de Guantes')).toBeNull())
    expect(screen.getByText('$0.00')).toBeTruthy()
  })

  it('does not offer to create or delete supplies to a role that cannot', async () => {
    role.can = (permission) => !permission.startsWith('supplies.')
    setup()
    await fillBasics()
    expect(screen.queryByRole('button', { name: /^Eliminar/ })).toBeNull()
    expect(screen.queryByText('Crear insumo rápido')).toBeNull()
  })

  it('creates a supply and puts it in the recipe', async () => {
    api['POST /api/supplies'] = { status: 201, body: { data: { id: 'ejector', name: 'Eyector', price_cents: 123450, portions: 100 } } }
    setup()
    await fillBasics()
    writeSupply()
    press('Agregar')

    expect(await screen.findByText('«Eyector» se agregó a este servicio.')).toBeTruthy()
    expect(requests.find(({ method }) => method === 'POST')?.body).toEqual({
      name: 'Eyector',
      category: 'insumo',
      presentation: 'Paquete',
      price_pesos: 1234.5,
      portions: 100,
    })
    expect((screen.getByLabelText('Porciones que usas de Eyector') as HTMLInputElement).value).toBe('1')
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
    type('¿Para cuántas porciones alcanza?', '40')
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
    expect((screen.getByLabelText('Porciones que usas de Anestesia lidocaína') as HTMLInputElement).value).toBe('1')
    expect(screen.getByText('$23.00')).toBeTruthy()
  })

  it('uses the new supply when it was stored but its answer got lost', async () => {
    api['POST /api/supplies'] = { offline: true }
    setup()
    await fillBasics()
    writeSupply()
    press('Agregar')
    expect(await screen.findByText(/No hay conexión/)).toBeTruthy()

    api['POST /api/supplies'] = { status: 409, body: { message: 'Ya existe un insumo con ese nombre' } }
    api['GET /api/supplies'] = { body: { data: [...SUPPLIES, { id: 'ejector', name: 'Eyector', price_cents: 123450, portions: 100 }] } }
    press('Agregar')
    expect(await screen.findByText(/ya estaba en tus insumos/)).toBeTruthy()
    expect((screen.getByLabelText('Porciones que usas de Eyector') as HTMLInputElement).value).toBe('1')
    expect(screen.getByText('$12.35')).toBeTruthy()
  })

  it('does not go on without a supply that was written but not added', async () => {
    setup()
    await fillBasics()
    writeSupply()
    press('Siguiente')
    expect(await screen.findByText(/Este insumo todavía no está en el servicio/)).toBeTruthy()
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

  it('says why a supply could not be added, also after the reminder', async () => {
    api['POST /api/supplies'] = { offline: true }
    setup()
    await fillBasics()
    writeSupply()
    press('Siguiente')
    expect(await screen.findByText(/Este insumo todavía no está en el servicio/)).toBeTruthy()
    press('Agregar')
    expect(await screen.findByText(/No hay conexión/)).toBeTruthy()

    // What went wrong is no longer true of what is written now
    writeSupply({ name: 'Eyector desechable' })
    expect(screen.queryByText(/No hay conexión/)).toBeNull()
    expect(screen.getByText(/Este insumo todavía no está en el servicio/)).toBeTruthy()
  })

  it('keeps the place of the keyboard when a button goes away with what it did', async () => {
    api['GET /api/supplies'] = { status: 500 }
    api['DELETE /api/supplies/anesthesia'] = { status: 404 }
    const pressWithKeyboard = (name: string) => {
      const button = screen.getByRole('button', { name })
      button.focus()
      fireEvent.click(button)
    }
    /** What the keyboard is on, which is where the next Tab starts from */
    const place = () => document.activeElement as HTMLElement
    setup()
    await fillBasics()
    await screen.findByText('No se pudieron cargar los insumos')
    api['GET /api/supplies'] = { body: { data: SUPPLIES } }
    pressWithKeyboard('Intentar de nuevo')
    const gloves = await screen.findByLabelText('Porciones que usas de Guantes')
    expect(place().contains(gloves)).toBe(true)
    expect(place().contains(screen.getByLabelText('Insumos del Servicio'))).toBe(false)

    type('Porciones que usas de Guantes', '2')
    pressWithKeyboard('Quitar Guantes de este servicio')
    expect(place()).toBe(gloves.closest('li'))

    pressWithKeyboard('Eliminar Anestesia lidocaína de los insumos de la clínica')
    pressWithKeyboard('Eliminar')
    await waitFor(() => expect(screen.queryByLabelText('Porciones que usas de Anestesia lidocaína')).toBeNull())
    expect(place()).toBe(gloves.closest('li'))
  })
})
