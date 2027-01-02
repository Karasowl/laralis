// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

type Row = Record<string, any>

const CLINIC = 'clinic-a'
let tables: Record<string, Row[]> = {}
let failing: string | null = null
let signedIn = true
let allowed = true
let setsPrices = true
const calls: string[] = []
const upsert = vi.fn()
const patch = vi.fn()
const remove = vi.fn()

const read = (table: string) => {
  if (failing === table) throw new Error('Convex is down')
  return tables[table] ?? []
}

vi.mock('next/headers', () => ({ cookies: () => ({ get: () => undefined }) }))
vi.mock('next-intl/server', () => ({
  getTranslations: async () =>
    Object.assign((key: string, values?: Row) => (values ? `${key} ${JSON.stringify(values)}` : key), {
      has: (key: string) => /^[a-z_.]+$/i.test(key) && key.includes('.'),
    }),
}))
vi.mock('@/lib/clinic', () => ({
  // The cookie says CLINIC
  resolveClinicContext: async ({ requestedClinicId }: Row) =>
    signedIn
      ? { clinicId: requestedClinicId || CLINIC, userId: 'u' }
      : { error: { status: 401, message: 'Unauthorized' } },
}))
vi.mock('@/lib/permissions', () => ({
  forbiddenIfMissingPermission: async (_user: string, _clinic: string, permission: string) =>
    allowed && (setsPrices || permission !== 'services.set_prices') ? null : Response.json({ error: 'Forbidden' }, { status: 403 }),
}))
vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: {} }))
vi.mock('@/lib/data-backend', () => ({
  shouldCompareConvexData: () => false,
  shouldReturnConvexData: () => true,
  shouldUseConvexOnlyWritePath: () => true,
  shouldWriteConvexData: () => true,
}))
vi.mock('@/lib/convex/server', () => ({
  listConvexDocumentsByClinic: async (table: string, clinicId: string) =>
    read(table).filter((row) => row.clinic_id === clinicId),
  listConvexTable: async (table: string) => read(table),
  getConvexDocumentByLegacyId: async (table: string, id: string) => read(table).find((row) => row.id === id) ?? null,
  upsertConvexDocumentByLegacyId: async (...args: unknown[]) => void (calls.push(`upsert ${args[0]}`), upsert(...args)),
  patchConvexDocumentByLegacyId: async (...args: unknown[]) => void (calls.push(`patch ${args[0]}`), patch(...args)),
  deleteConvexDocumentByLegacyId: async (...args: unknown[]) => void (calls.push(`delete ${args[0]}`), remove(...args)),
}))

import { GET, POST } from './route'
import { DELETE, PUT } from './[id]/route'
import { GET as GET_COST } from './[id]/cost/route'
import { POST as SAVE_LINE } from './[id]/supplies/route'

const request = (method: string, body?: unknown, query = '') =>
  new NextRequest(`http://localhost/api/services${query}`, { method, body: body === undefined ? undefined : JSON.stringify(body) })
const create = (body: object) => POST(request('POST', { name: 'Corona', est_minutes: 60, ...body }))
const update = (body: object, id = 'resina') => PUT(request('PUT', body), { params: { id } })
const saved = () => patch.mock.calls.find(([table]) => table === 'services')?.[2] as Row

beforeEach(() => {
  failing = null
  signedIn = true
  allowed = true
  setsPrices = true
  calls.length = 0
  for (const mock of [upsert, patch, remove]) mock.mockClear()
  tables = {
    services: [
      {
        id: 'resina', clinic_id: CLINIC, name: 'Resina simple', category: 'Restaurativa', est_minutes: 60,
        description: 'Una cara', margin_pct: 80, original_price_cents: 89950, price_cents: 80955,
        discount_type: 'percentage', discount_value: 10, discount_reason: 'Verano',
      },
      { id: 'limpieza', clinic_id: CLINIC, name: 'Limpieza dental', est_minutes: 45, original_price_cents: 65000, price_cents: 65000 },
      { id: 'ajena', clinic_id: 'clinic-b', name: 'Otra', est_minutes: 30, price_cents: 100 },
    ],
    supplies: [
      { id: 'guantes', clinic_id: CLINIC, price_cents: 19000, portions: 100 },
      { id: 'anestesia', clinic_id: CLINIC, price_cents: 115000, portions: 50 },
      { id: 'algodon', clinic_id: CLINIC, price_cents: 1122, portions: 50 },
      { id: 'alcohol', clinic_id: CLINIC, price_cents: 1625, portions: 1 },
      { id: 'ajeno', clinic_id: 'clinic-b', price_cents: 100, portions: 1 },
    ],
    service_supplies: [
      { id: 'r1', service_id: 'resina', supply_id: 'guantes', qty: 2 },
      { id: 'r2', service_id: 'resina', supply_id: 'anestesia', qty: 1 },
      { id: 'r3', service_id: 'resina', supply_id: 'algodon', qty: 10 },
      { id: 'r4', service_id: 'limpieza', supply_id: 'guantes', qty: 1 },
    ],
    settings_time: [{ id: 't', clinic_id: CLINIC, work_days: 6, working_days_per_month: 22, hours_per_day: 8, real_pct: 0.8 }],
    fixed_costs: [{ id: 'f', clinic_id: CLINIC, amount_cents: 3375050 }],
    assets: [{ id: 'a', clinic_id: CLINIC, purchase_price_cents: 9600000, depreciation_months: 60 }],
  }
})

describe('PUT /api/services/[id]', () => {
  it('archives and reactivates only the service, keeping its recipe, prices and past treatments', async () => {
    setsPrices = false
    tables.treatments = [{ id: 't1', service_id: 'resina', clinic_id: CLINIC, price_cents: 42000 }]
    for (const is_active of [false, true]) {
      patch.mockClear()
      const response = await update({ is_active })
      expect(response.status).toBe(200)
      expect(saved()).toEqual({ is_active, updated_at: expect.any(String) })
      tables.services[0] = (await response.json()).data
      expect(tables.services[0]).toMatchObject({ is_active, price_cents: 80955, discount_value: 10 })
    }
    expect(calls).toEqual(['patch services', 'patch services'])
  })

  it('lets an archived service join and leave a family without changing its state', async () => {
    tables.services[0].is_active = false
    setsPrices = false
    const response = await update({ family_name: '  Resinas    este\u0301ticas ' })
    expect(saved()).toEqual({ family_name: 'Resinas estéticas', updated_at: expect.any(String) })
    tables.services[0] = (await response.json()).data
    expect(tables.services[0].is_active).toBe(false)
    patch.mockClear()
    await update({ family_name: '   ' })
    expect(saved()).toEqual({ family_name: null, updated_at: expect.any(String) })
  })

  it('rejects invalid, unauthorized and cross-clinic changes', async () => {
    expect((await update({ is_active: 'false' })).status).toBe(400)
    expect((await update({ family_name: 'a'.repeat(101) })).status).toBe(400)
    expect((await update({ family_name: 'Resinas', is_active: false }, 'ajena')).status).toBe(404)
    allowed = false
    expect((await update({ family_name: 'Resinas', is_active: false })).status).toBe(403)
    expect(calls).toEqual([])
  })

  it('skips a bulk discount on a service archived after the list was opened', async () => {
    tables.services[1].is_active = false
    await update({ discount_type: 'percentage', discount_value: 5, discount_is_general: true }, 'limpieza')
    expect(calls).toEqual([])
  })

  it('keeps the discount, the price and the recipe when they are not sent', async () => {
    const response = await update({ name: 'Resina de una cara' })
    expect(response.status).toBe(200)
    expect(Object.keys(saved()).sort()).toEqual(['name', 'updated_at'])
    expect(calls).toEqual(['patch services'])
    expect((await response.json()).data).toMatchObject({ price_cents: 80955, discount_type: 'percentage', name: 'Resina de una cara' })
  })

  it('applies the stored discount to a new price', async () => {
    await update({ original_price_cents: 100000 })
    expect(saved()).toMatchObject({ original_price_cents: 100000, price_cents: 90000, final_price_with_discount_cents: 90000 })
    expect(saved()).not.toHaveProperty('discount_type')
  })

  it('takes the discount off only when asked', async () => {
    await update({ discount_type: 'none', discount_value: 0, discount_reason: null })
    expect(saved()).toMatchObject({ original_price_cents: 89950, price_cents: 89950, discount_type: 'none', discount_reason: null })
  })

  it('takes a fixed discount in pesos from the price before the discount', async () => {
    await update({ discount_type: 'fixed', discount_value: 150 })
    expect(saved()).toMatchObject({ price_cents: 74950, original_price_cents: 89950, discount_value: 150 })
  })

  it('does not touch with the discount for all the one that somebody put by hand', async () => {
    const general = { discount_type: 'percentage', discount_value: 5, discount_reason: null, discount_is_general: true }
    const response = await update(general)
    expect(response.status).toBe(200)
    expect((await response.json()).data).toMatchObject({ price_cents: 80955, discount_value: 10, discount_reason: 'Verano' })
    expect(calls).toEqual([])

    await update(general, 'limpieza')
    expect(saved()).toMatchObject({ price_cents: 61750, original_price_cents: 65000, discount_value: 5, discount_is_general: true })
  })

  it('remembers which discounts came from the one for all, until somebody puts another by hand', async () => {
    Object.assign(tables.services[0], { discount_is_general: true })
    await update({ discount_type: 'percentage', discount_value: 15, discount_is_general: true })
    expect(saved()).toMatchObject({ price_cents: 76458, discount_is_general: true })
    patch.mockClear()
    await update({ original_price_cents: 100000 })
    expect(saved()).not.toHaveProperty('discount_is_general')
    patch.mockClear()
    await update({ discount_value: 20 })
    expect(saved()).toMatchObject({ discount_value: 20, discount_is_general: false })
    patch.mockClear()
    await update({ discount_type: 'none' })
    expect(saved()).toMatchObject({ discount_type: 'none', discount_is_general: false })
  })

  it('starts from the price patients pay when its original is out of date', async () => {
    Object.assign(tables.services[1], { price_cents: 70000 })
    await update({ discount_type: 'percentage', discount_value: 10 }, 'limpieza')
    expect(saved()).toMatchObject({ original_price_cents: 70000, price_cents: 63000 })
  })

  it('never works the price out from the costs', async () => {
    await update({ base_price_cents: 5000, margin_pct: 0 })
    expect(saved()).toMatchObject({ margin_pct: 0 })
    expect(saved()).not.toHaveProperty('price_cents')
  })

  it('changes only the recipe lines that are different, and removes at the end', async () => {
    const supplies = [{ supply_id: 'guantes', qty: 3 }, { supply_id: 'algodon', qty: 10 }, { supply_id: 'alcohol', qty: 0.04 }]
    expect((await update({ supplies })).status).toBe(200)
    expect(patch).toHaveBeenCalledWith('service_supplies', 'r1', expect.objectContaining({ qty: 3 }))
    expect(upsert.mock.calls.map(([, , row]) => row)).toEqual([
      expect.objectContaining({ service_id: 'resina', supply_id: 'alcohol', qty: 0.04, clinic_id: CLINIC }),
    ])
    expect(remove.mock.calls).toEqual([['service_supplies', 'r2']])
    expect(calls.indexOf('delete service_supplies')).toBeGreaterThan(calls.indexOf('upsert service_supplies'))
  })

  it('adds up a supply that comes twice and joins its stored lines', async () => {
    tables.service_supplies.push({ id: 'r5', service_id: 'resina', supply_id: 'guantes', qty: 1 })
    await update({ supplies: [{ supply_id: 'guantes', qty: 0.1 }, { supply_id: 'guantes', quantity: 0.2 }] })
    expect(patch).toHaveBeenCalledWith('service_supplies', 'r1', expect.objectContaining({ qty: 0.3 }))
    expect(remove.mock.calls.map(([, id]) => id).sort()).toEqual(['r2', 'r3', 'r5'])
  })

  it('does not touch anything when a recipe line is not valid', async () => {
    for (const line of [{ supply_id: 'guantes', qty: 0 }, { supply_id: 'guantes' }, { supply_id: '', qty: 1 }, { supply_id: 'ajeno', qty: 1 }]) {
      expect((await update({ name: 'Nueva', supplies: [line] })).status).toBe(400)
    }
    expect(calls).toEqual([])
  })

  describe('when somebody else changed the recipe while the window was open', () => {
    const opened = [{ supply_id: 'guantes', qty: 2 }, { supply_id: 'anestesia', qty: 1 }, { supply_id: 'algodon', qty: 10 }]
    const threeGloves = [{ supply_id: 'guantes', qty: 3 }, opened[1], opened[2]]

    it('saves nothing, so what the other person added is not lost', async () => {
      tables.service_supplies.push({ id: 'r5', service_id: 'resina', supply_id: 'alcohol', qty: 1 })
      const response = await update({ name: 'Resina compuesta', supplies: threeGloves, recipe_before: opened })
      expect(response.status).toBe(409)
      expect(await response.json()).toEqual({ error: 'recipe_changed', message: 'services.errors.recipe_changed' })
      expect(calls).toEqual([])
    })

    it('saves when the recipe is still the one that was opened, in any order', async () => {
      expect((await update({ supplies: threeGloves, recipe_before: [...opened].reverse() })).status).toBe(200)
      expect(patch).toHaveBeenCalledWith('service_supplies', 'r1', expect.objectContaining({ qty: 3 }))
      expect(saved()).not.toHaveProperty('recipe_before')
    })

    it('accepts again the same recipe when the answer of the first time got lost', async () => {
      tables.service_supplies[0].qty = 3
      expect((await update({ supplies: threeGloves, recipe_before: opened })).status).toBe(200)
      expect(calls).toEqual(['patch services'])
    })
  })

  it('does not accept the name of another service', async () => {
    const response = await update({ name: ' limpieza DENTAL ' })
    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({ error: 'duplicate_service_name', message: 'services.errors.duplicate_name' })
    expect((await update({ name: 'RESINA simple' })).status).toBe(200)
  })

  it('explains what is wrong with a key that the app can translate', async () => {
    const problems: Array<[object, string]> = [
      [{ name: '  ' }, 'services.errors.name'],
      [{ est_minutes: 0 }, 'services.errors.minutes'],
      [{ est_minutes: 'abc' }, 'services.errors.minutes'],
      [{ margin_pct: 1000 }, 'services.errors.margin'],
      [{ original_price_cents: -1 }, 'services.errors.price'],
      [{ original_price_cents: 3e9 }, 'services.errors.price'],
      [{ discount_value: 101 }, 'services.errors.discount_percentage'],
      [{ discount_type: 'gratis' }, 'services.errors.discount'],
      [{ target_price: true }, 'services.errors.price'],
      [{ target_price: [7] }, 'services.errors.price'],
      [{ name: 'a'.repeat(201) }, 'services.errors.name_long'],
      [{ description: 'a'.repeat(5001) }, 'services.errors.description_long'],
      [{ discount_reason: 'a'.repeat(501) }, 'services.errors.reason_long'],
    ]
    for (const [body, message] of problems) {
      const response = await update(body)
      expect(response.status).toBe(400)
      expect((await response.json()).message).toBe(message)
    }
    expect(calls).toEqual([])
  })

  describe('with $150 off', () => {
    beforeEach(() => {
      Object.assign(tables.services[0], { original_price_cents: 120000, price_cents: 105000, discount_type: 'fixed', discount_value: 150 })
    })

    it('does not accept a price below that discount, which would charge nothing', async () => {
      const response = await update({ original_price_cents: 10000 })
      expect(response.status).toBe(400)
      expect((await response.json()).message).toBe('services.errors.discount_over_price')
      expect((await update({ discount_value: 1200.01 })).status).toBe(400)
      expect(calls).toEqual([])
      expect((await update({ original_price_cents: 15000 })).status).toBe(200)
      expect(saved()).toMatchObject({ original_price_cents: 15000, price_cents: 0 })
    })

    it('still edits a service that was stored like that', async () => {
      Object.assign(tables.services[0], { original_price_cents: 10000, price_cents: 0 })
      expect((await update({ name: 'Extracción simple' })).status).toBe(200)
      expect((await update({ name: 'Extracción', original_price_cents: 10000, discount_type: 'fixed', discount_value: 150 })).status).toBe(200)
      expect((await update({ original_price_cents: 12000 })).status).toBe(400)
    })

    it('leaves the discount for all as it is, because its window says how many end up free', async () => {
      expect((await update({ discount_type: 'fixed', discount_value: 700, discount_is_general: true }, 'limpieza')).status).toBe(200)
      expect(saved()).toMatchObject({ original_price_cents: 65000, price_cents: 0 })
    })
  })

  it('does not reach the services of another clinic', async () => {
    expect((await update({ name: 'X' }, 'ajena')).status).toBe(404)
    expect((await update({ name: 'X' }, 'nadie')).status).toBe(404)
    expect(calls).toEqual([])
  })
})

describe('POST /api/services', () => {
  it('saves the normalized family independently from the category and starts active', async () => {
    const response = await create({ family_name: '  Resinas   estéticas ', category: 'Restaurativa' })
    expect(response.status).toBe(201)
    expect((await response.json()).data).toMatchObject({
      family_name: 'Resinas estéticas', category: 'Restaurativa', is_active: true,
    })
  })

  it('does not create a service whose discount in pesos is bigger than its price', async () => {
    const response = await create({ original_price_cents: 10000, discount_type: 'fixed', discount_value: 150 })
    expect(response.status).toBe(400)
    expect((await response.json()).message).toBe('services.errors.discount_over_price')
    expect(calls).toEqual([])
  })

  it('saves the price before the discount, the markup and a recipe with decimals', async () => {
    const response = await create({
      original_price_cents: 89950, margin_pct: 80, discount_type: 'percentage', discount_value: 10,
      supplies: [{ supply_id: 'alcohol', qty: 0.04 }],
    })
    expect(response.status).toBe(201)
    expect((await response.json()).data).toMatchObject({ original_price_cents: 89950, price_cents: 80955, margin_pct: 80, category: 'otros' })
    expect(upsert).toHaveBeenCalledWith('service_supplies', expect.any(String), expect.objectContaining({ supply_id: 'alcohol', qty: 0.04 }))
    // A service never appears before its recipe
    expect(calls).toEqual(['upsert service_supplies', 'upsert services'])
  })

  it('is born active, because the public booking page refuses the services that are not', async () => {
    await create({})
    expect(upsert).toHaveBeenCalledWith('services', expect.any(String), expect.objectContaining({ is_active: true }))
  })

  it('keeps accepting a target price in pesos, and the cost with its markup', async () => {
    expect((await (await create({ target_price: 2500 })).json()).data.price_cents).toBe(250000)
    // 100.00 x 1.3 = 130.00, to the nearest 50 pesos like the form
    expect((await (await create({ target_price: 0, base_price_cents: 10000, margin_pct: 30 })).json()).data.price_cents).toBe(15000)
    expect((await (await create({ base_price_cents: 50000 })).json()).data).toMatchObject({ price_cents: 70000, margin_pct: 40 })
  })

  it('does not accept a service without its minutes, because it would have no cost and no price', async () => {
    for (const est_minutes of [undefined, null, '']) {
      const response = await create({ est_minutes })
      expect(response.status).toBe(400)
      expect((await response.json()).message).toBe('services.errors.minutes')
    }
    expect(calls).toEqual([])
  })

  it('does not create it twice when the answer of the first time got lost', async () => {
    const id = '0f8fad5b-d9cb-469f-a165-70867728950e'
    // The first try only reached half of its recipe
    tables.service_supplies.push({ id: 'half', service_id: id, supply_id: 'alcohol', qty: 0.04 })
    const body = { id, supplies: [{ supply_id: 'alcohol', qty: 0.04 }, { supply_id: 'guantes', qty: 1 }] }
    expect((await (await create(body)).json()).data.id).toBe(id)
    expect(calls).toEqual(['upsert service_supplies', 'upsert services'])
    expect(upsert).toHaveBeenCalledWith('service_supplies', expect.any(String), expect.objectContaining({ service_id: id, supply_id: 'guantes' }))

    calls.length = 0
    tables.services.push({ id, clinic_id: CLINIC, name: 'Corona', est_minutes: 60 })
    const response = await create(body)
    expect(response.status).toBe(200)
    expect((await response.json()).data).toMatchObject({ id, name: 'Corona' })
    expect(calls).toEqual([])
  })

  it('writes the same recipe twice, not two recipes, when both tries arrive together', async () => {
    const body = { id: '0f8fad5b-d9cb-469f-a165-70867728950e', supplies: [{ supply_id: 'alcohol', qty: 1 }, { supply_id: 'guantes', qty: 1 }] }
    await Promise.all([create(body), create(body)])
    const lines = upsert.mock.calls.filter(([table]) => table === 'service_supplies').map(([, id]) => id)
    expect([lines.length, new Set(lines).size]).toEqual([4, 2])
  })

  it('does not accept a repeated name', async () => {
    expect((await create({ name: 'resina SIMPLE' })).status).toBe(409)
    expect(calls).toEqual([])
  })
})

describe('DELETE /api/services/[id]', () => {
  const destroy = (id = 'resina', query = '') => DELETE(request('DELETE', undefined, query), { params: { id } })

  it('removes the service and then its recipe', async () => {
    expect((await destroy()).status).toBe(200)
    expect(calls).toEqual(['delete services', 'delete service_supplies', 'delete service_supplies', 'delete service_supplies'])
  })

  it('counts the clinic of the request more than the cookie, which another tab may have moved', async () => {
    expect((await destroy('ajena')).status).toBe(404)
    expect((await destroy('ajena', '?clinicId=clinic-b')).status).toBe(200)
    expect((await destroy('resina', '?clinicId=clinic-b')).status).toBe(404)
    expect(calls).toEqual(['delete services'])
  })

  it('counts every treatment that uses it', async () => {
    tables.patients = ['Ana', 'Luis', 'Eva', 'Raúl', 'Sol'].map((name) => ({ id: name, clinic_id: CLINIC, first_name: name, last_name: 'Paz' }))
    tables.treatments = Array.from({ length: 12 }, (_, i) => ({
      id: `t${i}`, clinic_id: CLINIC, service_id: 'resina', patient_id: tables.patients[i % 5].id,
    }))
    const response = await destroy()
    expect(response.status).toBe(409)
    expect((await response.json()).message).toBe(
      'services.errors.in_use {"count":12} services.errors.in_use_patients_more {"names":"Ana Paz, Luis Paz, Eva Paz","count":2}'
    )
    expect(calls).toEqual([])
  })

  it('stays when somebody asked for an appointment and nobody answered yet', async () => {
    tables.public_bookings = [
      { id: 'b1', clinic_id: CLINIC, service_id: 'resina', status: 'pending' },
      { id: 'b2', clinic_id: CLINIC, service_id: 'limpieza', status: 'rejected' },
    ]
    expect((await destroy()).status).toBe(409)
    expect((await destroy('limpieza')).status).toBe(200)
  })

  it('deletes nothing when it cannot check who uses it', async () => {
    failing = 'treatments'
    expect((await destroy()).status).toBe(500)
    expect(calls).toEqual([])
  })
})

describe('POST /api/services/[id]/supplies', () => {
  const saveLine = (body: object) => SAVE_LINE(request('POST', body), { params: { id: 'resina' } })

  it('accepts part of a portion', async () => {
    expect((await saveLine({ supply_id: 'alcohol', qty: 0.04 })).status).toBe(201)
    expect(upsert).toHaveBeenCalledWith('service_supplies', expect.any(String), expect.objectContaining({ supply_id: 'alcohol', qty: 0.04 }))
  })

  it('does not take supplies of another clinic', async () => {
    const response = await saveLine({ supply_id: 'ajeno', qty: 1 })
    expect(response.status).toBe(400)
    expect((await response.json()).message).toBe('services.errors.supply_missing')
    expect(calls).toEqual([])
  })
})

describe('GET /api/services', () => {
  it('works out the cost of each service with the figures of the other screens', async () => {
    const services: Row[] = await (await GET(request('GET'))).json()
    expect(services.map((service) => service.name)).toEqual(['Limpieza dental', 'Resina simple'])
    // 35,350.50 pesos / 8,448 minutes = 4.18, and 380 + 2,300 + 224.4 cents of supplies
    expect(services[1]).toMatchObject({ fixed_cost_cents: 25080, variable_cost_cents: 2904, total_cost_cents: 27984, price_cents: 80955 })
    expect(services[1].service_supplies).toHaveLength(3)

    const { data } = await (await GET_COST(request('GET'), { params: { id: 'resina' } })).json()
    expect(data).toMatchObject({ fixed_cost_cents: 25080, variable_cost_cents: 2904, total_cost_cents: 27984 })
  })
})

describe('somebody who cannot set prices', () => {
  const created = () => upsert.mock.calls.find(([table]) => table === 'services')?.[2] as Row
  const refusal = { error: 'price_permission', message: 'price_permission' }

  beforeEach(() => {
    setsPrices = false
  })

  it('edits the rest of the service, and its price stays although the cost changes', async () => {
    const response = await update({
      name: 'Resina de una cara', category: 'Estética', est_minutes: 90, description: null, supplies: [{ supply_id: 'guantes', qty: 4 }],
    })
    expect(response.status).toBe(200)
    expect(Object.keys(saved()).sort()).toEqual(['category', 'description', 'est_minutes', 'name', 'updated_at'])
    expect((await response.json()).data).toMatchObject({ price_cents: 80955, margin_pct: 80, discount_value: 10 })
  })

  it.each([
    ['the price', { original_price_cents: 1000 }],
    ['the price in pesos', { target_price: 1200 }],
    ['the markup', { margin_pct: 5 }],
    ['the discount', { discount_value: 50 }],
    ['the type of discount', { discount_type: 'fixed' }],
    ['the reason of the discount', { discount_reason: 'Navidad' }],
    ['the discount by taking it off', { discount_type: 'none' }],
  ])('does not move %s, and nothing else of that request is saved', async (_what, body) => {
    const response = await update({ name: 'Otra', supplies: [], ...body })
    expect(response.status).toBe(403)
    expect(await response.json()).toEqual(refusal)
    expect(calls).toEqual([])
  })

  it('does not put a discount on a service that had none', async () => {
    expect((await update({ discount_type: 'percentage', discount_value: 100 }, 'limpieza')).status).toBe(403)
    expect((await update({ price_cents: 1 }, 'limpieza')).status).toBe(403)
    expect(calls).toEqual([])
  })

  it('can send back the price that was already there', async () => {
    const same = { original_price_cents: 89950, margin_pct: 80, discount_type: 'percentage', discount_value: 10, discount_reason: 'Verano' }
    expect((await update({ name: 'Resina de una cara', ...same })).status).toBe(200)
    expect((await update({ name: 'Limpieza', price_cents: 65000, discount_type: 'none', discount_value: 0 }, 'limpieza')).status).toBe(200)
  })

  it('does not take a service out of the discount for all by sending back the same one', async () => {
    Object.assign(tables.services[0], { discount_is_general: true })
    const response = await update({ discount_type: 'percentage', discount_value: 10, discount_reason: 'Verano' })
    expect(response.status).toBe(403)
    expect(await response.json()).toEqual(refusal)
    expect(calls).toEqual([])
  })

  it('creates a service with the price that its cost proposes', async () => {
    // 60 minutes at $4.18 and two pairs of gloves at $1.90: $254.60, that with 40% goes to $350
    const response = await create({ supplies: [{ supply_id: 'guantes', qty: 2 }] })
    expect(response.status).toBe(201)
    expect(created()).toMatchObject({ original_price_cents: 35000, price_cents: 35000, margin_pct: 40, discount_type: 'none' })
  })

  it.each([
    ['a price', { original_price_cents: 100 }],
    ['a cost', { base_price_cents: 100 }],
    ['a markup', { margin_pct: 0 }],
    ['a discount', { discount_type: 'percentage', discount_value: 90 }],
  ])('does not create it with %s of their own', async (_what, body) => {
    const response = await create(body)
    expect(response.status).toBe(403)
    expect(await response.json()).toEqual(refusal)
    expect(calls).toEqual([])
  })

  it('does not create a free service when the costs of the clinic are missing', async () => {
    tables.settings_time = []
    const response = await create({})
    expect(response.status).toBe(400)
    expect((await response.json()).message).toBe('services.errors.price_unknown')
    expect(calls).toEqual([])
  })
})

it('proposes the price of a new service that comes without one', async () => {
  await create({})
  expect(upsert.mock.calls.find(([table]) => table === 'services')?.[2]).toMatchObject({ price_cents: 35000, margin_pct: 40 })
})

it('says in the language of the person that the session ended', async () => {
  signedIn = false
  const resina = { params: { id: 'resina' } }
  const answers = [
    await GET(request('GET')),
    await create({}),
    await update({ name: 'Otra' }),
    await DELETE(request('DELETE'), resina),
    await GET_COST(request('GET'), resina),
    await SAVE_LINE(request('POST', { supply_id: 'guantes', qty: 1 }), resina),
  ]
  for (const answer of answers) {
    expect([answer.status, (await answer.json()).error]).toEqual([401, 'sessionError'])
  }
})

it('explains in the language of the person that something broke inside', async () => {
  const resina = { params: { id: 'resina' } }
  failing = 'services'
  const answers = [
    await GET(request('GET')),
    await create({}),
    await update({ name: 'Otra' }),
    await DELETE(request('DELETE'), resina),
    await GET_COST(request('GET'), resina),
    await SAVE_LINE(request('POST', { supply_id: 'guantes', qty: 1 }), resina),
  ]
  for (const answer of answers) {
    expect([answer.status, (await answer.json()).message]).toEqual([500, 'unexpected'])
  }
})

it('says in the language of the person that the role cannot do it', async () => {
  allowed = false
  const resina = { params: { id: 'resina' } }
  const answers = [
    await GET(request('GET')),
    await create({}),
    await update({ name: 'Otra' }),
    await DELETE(request('DELETE'), resina),
    await GET_COST(request('GET'), resina),
    await SAVE_LINE(request('POST', { supply_id: 'guantes', qty: 1 }), resina),
  ]
  for (const answer of answers) {
    expect([answer.status, (await answer.json()).message]).toEqual([403, 'description'])
  }
  expect(calls).toEqual([])
})
