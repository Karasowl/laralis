// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

type Row = Record<string, any>
const { A, B } = vi.hoisted(() => ({ A: '00000000-0000-4000-8000-00000000000a', B: '00000000-0000-4000-8000-00000000000b' }))
const tables: Record<string, Row[]> = {}
let signedIn = true
let allowed = true
const rowOf = (table: string, id: string) => (tables[table] ?? []).find((row) => row.id === id)

vi.mock('next/headers', () => ({ cookies: () => ({ get: () => undefined }) }))
vi.mock('next-intl/server', () => ({
  getTranslations: async (scope?: string) => (key: string, values?: Record<string, unknown>) =>
    [scope ? `${scope}.${key}` : key, values && JSON.stringify(values)].filter(Boolean).join(' '),
}))
vi.mock('@/lib/clinic', () => ({
  resolveClinicContext: async ({ requestedClinicId }: { requestedClinicId?: string | null }) =>
    signedIn
      ? { clinicId: requestedClinicId || A, userId: 'u' }
      : { error: { status: 401, message: 'Unauthorized' } },
}))
vi.mock('@/lib/permissions', () => ({
  forbiddenIfMissingPermission: async () => (allowed ? null : Response.json({ error: 'Forbidden' }, { status: 403 })),
}))
vi.mock('@/lib/notifications/product-push', () => ({ sendLowStockAlertPush: vi.fn() }))
vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: {} }))
vi.mock('@/lib/data-backend', () => ({
  shouldReturnConvexData: () => true,
  shouldUseConvexOnlyWritePath: () => true,
  shouldWriteConvexData: () => true,
}))
vi.mock('@/lib/convex/server', () => ({
  listConvexTable: async (table: string) => structuredClone(tables[table] ?? []),
  listConvexDocumentsByClinic: async (table: string, clinicId: string, limit = 10000) =>
    structuredClone((tables[table] ?? []).filter((row) => row.clinic_id === clinicId).slice(0, limit)),
  getConvexDocumentByLegacyId: async (table: string, id: string) => structuredClone(rowOf(table, id) ?? null),
  upsertConvexDocumentByLegacyId: async (table: string, _id: string, row: Row) => {
    tables[table] = [...(tables[table] ?? []), row]
  },
  patchConvexDocumentByLegacyId: async (table: string, id: string, changes: Row) => {
    Object.assign(rowOf(table, id) ?? {}, changes)
  },
  deleteConvexDocumentByLegacyId: async (table: string, id: string) => {
    tables[table] = tables[table].filter((row) => row.id !== id)
  },
}))

import { sendLowStockAlertPush } from '@/lib/notifications/product-push'
import { GET, POST } from './route'
import { DELETE, PUT } from './[id]/route'

const send = (method: string, path = '', body?: unknown) =>
  new NextRequest(`http://localhost/api/supplies${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body) })
const create = (changes: Row = {}) => POST(send('POST', '', { ...FORM, ...changes }))
const edit = (id: string, changes: Row = {}) => PUT(send('PUT', `/${id}`, { ...FORM, ...changes }), { params: { id } })
const remove = (id: string, query = '') => DELETE(send('DELETE', `/${id}${query}`), { params: { id } })
const list = async (query = '') => (await (await GET(send('GET', query))).json()).data as Row[]

const FORM: Row = { name: 'Eyector', category: 'insumo', presentation: 'Bolsa de 100', price_cents: 8500, portions: 100 }
const gloves: Row = {
  id: 'gloves', clinic_id: A, name: 'Guantes de nitrilo', category: 'insumo', presentation: 'caja 100',
  price_cents: 18990, portions: 100, stock_quantity: 40, min_stock_alert: 5,
}
const saved = (id: string) => rowOf('supplies', id)

beforeEach(() => {
  signedIn = true
  allowed = true
  tables.supplies = [
    structuredClone(gloves),
    { ...gloves, id: 'lidocaine', name: 'Anestesia lidocaína', price_cents: 115000, portions: 50 },
    { ...gloves, id: 'other', clinic_id: B },
  ]
  tables.services = []
  tables.service_supplies = []
  vi.mocked(sendLowStockAlertPush).mockReset()
})

describe('what a supply accepts', () => {
  it.each([
    [{ stock_quantity: 2.5 }, 'supplies.errors.stock'],
    [{ stock_quantity: 'muchos' }, 'supplies.errors.stock'],
    [{ stock_quantity: -1 }, 'supplies.errors.stock'],
    [{ min_stock_alert: 1.5 }, 'supplies.errors.stock'],
    [{ min_stock_alert: -3 }, 'supplies.errors.stock'],
    [{ name: '   ' }, 'supplies.errors.name'],
    [{ name: 'a'.repeat(201) }, 'supplies.errors.name_long'],
    [{ category: ' ' }, 'supplies.errors.category'],
    [{ presentation: ' ' }, 'supplies.errors.presentation'],
    [{ portions: 0 }, 'supplies.errors.portions'],
    [{ portions: 2.5 }, 'supplies.errors.portions_whole'],
    [{ price_cents: undefined, price_pesos: 'abc' }, 'supplies.errors.price'],
    [{ price_cents: undefined, price_pesos: 9e20 }, 'supplies.errors.price_high'],
    [{ price_cents: undefined, price_pesos: true }, 'supplies.errors.price'],
    [{ price_cents: undefined, price_pesos: [7] }, 'supplies.errors.price'],
  ])('rejects %j with a reason and saves nothing', async (changes, reason) => {
    for (const response of [await create(changes), await edit('gloves', { ...changes })]) {
      expect(response.status).toBe(400)
      expect(await response.json()).toMatchObject({ message: reason })
    }
    expect(tables.supplies).toHaveLength(3)
    expect(saved('gloves')).toEqual(gloves)
  })

  it.each([
    [{ name: undefined }, 'supplies.errors.name'],
    [{ portions: null }, 'supplies.errors.portions'],
    [{ price_cents: null }, 'supplies.errors.price'],
  ])('needs everything when it is new and keeps what an edit does not say: %j', async (changes, reason) => {
    const response = await create(changes)
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({ message: reason })

    const [field] = Object.keys(changes)
    expect((await edit('gloves', changes)).status).toBe(200)
    expect(saved('gloves')?.[field]).toBe(gloves[field])
  })

  it('keeps the correction that another device made while this one had the form open', async () => {
    const change = (changes: Row) => PUT(send('PUT', '/gloves', { clinic_id: A, ...changes }), { params: { id: 'gloves' } })
    expect((await change({ price_pesos: 250 })).status).toBe(200)
    expect((await (await change({ name: 'Guantes azules' })).json()).data).toMatchObject({ price_cents: 25000, cost_per_portion_cents: 250 })
    expect(saved('gloves')).toMatchObject({ ...gloves, name: 'Guantes azules', price_cents: 25000, updated_at: expect.any(String) })
  })

  it('stores clean texts and whole cents', async () => {
    const response = await create({ name: '  Eyector dental ', presentation: ' Bolsa ', price_cents: undefined, price_pesos: 189.9 })
    expect(response.status).toBe(201)
    expect(tables.supplies.at(-1)).toMatchObject({
      name: 'Eyector dental', presentation: 'Bolsa', price_cents: 18990, portions: 100, stock_quantity: 0, min_stock_alert: 10,
    })
  })

  it('keeps a minimum of zero and the stock that an edit does not mention', async () => {
    await edit('gloves', { name: 'Guantes', min_stock_alert: 0 })
    expect(saved('gloves')).toMatchObject({ name: 'Guantes', stock_quantity: 40, min_stock_alert: 0 })
    await edit('gloves', { name: 'Guantes', stock_quantity: null, min_stock_alert: '' })
    expect(saved('gloves')).toMatchObject({ stock_quantity: 40, min_stock_alert: 0 })
  })
})

describe('name of a supply', () => {
  it('cannot be repeated in the clinic', async () => {
    for (const name of ['Guantes de nitrilo', ' guantes  DE nitrilo ']) {
      const response = await create({ name })
      expect(response.status).toBe(409)
      expect(await response.json()).toMatchObject({ error: 'supplies.errors.duplicate' })
    }
    expect((await edit('lidocaine', { name: 'GUANTES DE NITRILO' })).status).toBe(409)
  })

  it('does not stop an edit when the repeated name came from before', async () => {
    tables.supplies.push({ ...gloves, id: 'twin' })
    expect((await edit('twin', { name: gloves.name, price_cents: 20000 })).status).toBe(200)
    expect(saved('twin')).toMatchObject({ price_cents: 20000 })
  })

  it('is found without accents and with the words in any place', async () => {
    const found = async (search: string) => (await list(`?search=${encodeURIComponent(search)}`)).map((row) => row.id)
    expect(await found('lidocaina')).toEqual(['lidocaine'])
    expect(await found('  GUANTES nitrilo ')).toEqual(['gloves'])
    expect(await found('guantes lidocaina')).toEqual([])
  })
})

describe('a save whose answer got lost', () => {
  const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'

  it('is recognized when the person saves again', async () => {
    expect((await create({ id })).status).toBe(201)
    const again = await create({ id })
    expect(again.status).toBe(200)
    expect((await again.json()).data).toMatchObject({ id, name: 'Eyector', cost_per_portion_cents: 85 })
    expect(tables.supplies.filter((row) => row.name === 'Eyector')).toHaveLength(1)
  })

  it('never writes over the supply of another clinic that has the id it receives', async () => {
    tables.supplies.push({ ...gloves, id, clinic_id: B })
    const response = await create({ id })
    expect(response.status).toBe(201)
    expect((await response.json()).data.id).not.toBe(id)
    expect(saved(id)).toMatchObject({ clinic_id: B, name: gloves.name })
  })

  it('does not take any text as an id', async () => {
    expect((await create({ id: 'guantes' })).status).toBe(201)
    expect(saved('guantes')).toBeUndefined()
  })
})

describe('cost per portion', () => {
  it('is the price between the portions, and zero when a stored supply has none', async () => {
    tables.supplies.push({ id: 'old', clinic_id: A, name: 'Viejo' }, { ...gloves, id: 'empty', name: 'Sin porciones', portions: 0 })
    const costs = Object.fromEntries((await list()).map((row) => [row.id, row.cost_per_portion_cents]))
    expect(costs).toEqual({ gloves: 190, lidocaine: 2300, old: 0, empty: 0 })
  })
})

describe('list of supplies', () => {
  it('is complete in a clinic with more than a thousand', async () => {
    tables.supplies = Array.from({ length: 1200 }, (_, index) => ({ ...gloves, id: `s${index}`, name: `Insumo ${index}` }))
    expect(await list()).toHaveLength(1200)
  })
})

describe('delete a supply', () => {
  const service = (id: string) => {
    tables.services.push({ id, clinic_id: A, name: `Servicio ${id}` })
    tables.service_supplies.push({ id: `row-${id}`, service_id: id, supply_id: 'gloves', qty: 1 })
  }

  it('says every service that uses it', async () => {
    for (const id of ['1', '2', '3', '4', '5', '6', '7']) service(id)
    tables.service_supplies.push({ id: 'again', service_id: '1', supply_id: 'gloves', qty: 2 })
    const response = await remove('gloves')
    expect(response.status).toBe(409)
    const { error, message } = await response.json()
    expect(error).toBe('supply_in_use')
    expect(message).toBe(
      'supplies.errors.in_use {"count":7,"names":"Servicio 1, Servicio 2, Servicio 3, Servicio 4, Servicio 5","rest":2}'
    )
    expect(saved('gloves')).toBeDefined()
  })

  it('works when only a service that no longer exists used it', async () => {
    tables.service_supplies.push({ id: 'orphan', service_id: 'gone', supply_id: 'gloves', qty: 1 })
    expect((await remove('gloves')).status).toBe(200)
    expect(saved('gloves')).toBeUndefined()
  })

  it('never touches the supply of another clinic', async () => {
    expect((await remove('other')).status).toBe(404)
    expect((await edit('other')).status).toBe(404)
    expect(saved('other')).toMatchObject({ name: 'Guantes de nitrilo' })
  })
})

describe('clinic of the request', () => {
  it('counts more than the cookie, which another tab may have moved to another clinic', async () => {
    expect((await edit('other', { clinic_id: B, price_cents: 20000 })).status).toBe(200)
    expect(saved('other')).toMatchObject({ clinic_id: B, price_cents: 20000 })
    expect((await remove('other', `?clinicId=${B}`)).status).toBe(200)
    expect(saved('other')).toBeUndefined()
    expect(saved('gloves')).toMatchObject({ price_cents: 18990 })
  })
})

describe('a stock that nobody counted', () => {
  it('is not a zero that somebody wrote', async () => {
    await create({ stock_quantity: '' })
    expect(tables.supplies.at(-1)).toMatchObject({ stock_quantity: 0 })
    expect(tables.supplies.at(-1)).not.toHaveProperty('stock_counted')
    await create({ name: 'Baberos', stock_quantity: 0 })
    expect(tables.supplies.at(-1)).toMatchObject({ stock_quantity: 0, stock_counted: true })
  })

  it('counts from the first edit that brings an amount', async () => {
    const { id } = (await (await create()).json()).data
    const change = (changes: Row) => PUT(send('PUT', `/${id}`, { clinic_id: A, ...changes }), { params: { id } })
    await change({ name: 'Eyector dental', min_stock_alert: 20 })
    expect(saved(id)).not.toHaveProperty('stock_counted')
    expect(sendLowStockAlertPush).not.toHaveBeenCalled()
    expect((await (await change({ stock_quantity: 0 })).json()).data).toMatchObject({ stock_quantity: 0, stock_counted: true })
    expect(saved(id)).toMatchObject({ stock_quantity: 0, stock_counted: true })
  })
})

describe('low stock notice', () => {
  const noticed = () => vi.mocked(sendLowStockAlertPush).mock.calls.map(([, clinicId, supply]) => [clinicId, supply.id, supply.stock_quantity])

  it('goes out when an edit changes the stock or its minimum', async () => {
    await edit('gloves', { name: gloves.name, stock_quantity: 3, min_stock_alert: 5 })
    await edit('gloves', { name: gloves.name, stock_quantity: 3, min_stock_alert: 8 })
    expect(noticed()).toEqual([[A, 'gloves', 3], [A, 'gloves', 3]])
  })

  it('stays quiet when an edit changes something else', async () => {
    await edit('gloves', { name: 'Guantes', price_cents: 20000, stock_quantity: 40, min_stock_alert: 5 })
    await edit('gloves', { name: 'Guantes', price_cents: 21000 })
    expect(noticed()).toEqual([])
  })

  it('goes out for a new supply only when its stock was counted', async () => {
    await create({ stock_quantity: 0, min_stock_alert: 10 })
    expect(noticed()).toEqual([])
    await create({ name: 'Baberos', stock_quantity: 1, min_stock_alert: 2 })
    expect(noticed()).toEqual([[A, expect.any(String), 1]])
  })

  it('never breaks the save', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.mocked(sendLowStockAlertPush).mockRejectedValue(new Error('offline'))
    expect((await edit('gloves', { name: gloves.name, stock_quantity: 1 })).status).toBe(200)
    expect(saved('gloves')).toMatchObject({ stock_quantity: 1 })
  })
})

it('says in the language of the person that the session ended', async () => {
  signedIn = false
  for (const answer of [await GET(send('GET')), await create(), await edit('gloves'), await remove('gloves')]) {
    expect([answer.status, (await answer.json()).error]).toEqual([401, 'auth.errors.sessionError'])
  }
})

it('says in the language of the person that the role cannot do it', async () => {
  allowed = false
  for (const answer of [await GET(send('GET')), await create(), await edit('gloves'), await remove('gloves')]) {
    expect([answer.status, (await answer.json()).message]).toEqual([403, 'permissions.denied.description'])
  }
  expect(tables.supplies).toHaveLength(3)
})
