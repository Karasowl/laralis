// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

type Row = Record<string, any>
let tables: Record<string, Row[]> = {}
let allowed: (permission: string) => boolean = () => true
let signedIn = true
let locale = 'es'
/** How many changes still reach Convex before the signal drops */
let changesLeft = Infinity

const rowOf = (table: string, id: string) => (tables[table] ?? []).find((row) => row.id === id)

vi.mock('next/headers', () => ({ cookies: () => ({ get: () => undefined }) }))
// The names of the categories in English, and the key of any other text with the name that it mentions
const ENGLISH: Record<string, string> = {
  'supplies.categories.laboratorio': 'Laboratory', 'fixedCosts.categories.rent': 'Rent', 'assets.categories.furniture': 'Furniture',
}
vi.mock('next-intl/server', () => ({
  getLocale: async () => locale,
  getTranslations: async (scope?: string) =>
    Object.assign(
      (key: string, values?: { name: string }) =>
        ENGLISH[key] ?? `${scope}.${key}${locale === 'en' && values ? ` ${values.name}` : ''}`,
      { has: (key: string) => key in ENGLISH }
    ),
}))
vi.mock('@/lib/clinic', () => ({
  // The person of these tests belongs to both clinics, like an owner
  resolveClinicContext: async ({ requestedClinicId }: { requestedClinicId?: string | null }) =>
    signedIn
      ? { clinicId: requestedClinicId || 'a', userId: 'u' }
      : { error: { status: 401, message: 'Unauthorized' } },
}))
vi.mock('@/lib/supabase/server', () => ({
  createClient: () => ({ auth: { getUser: async () => ({ data: { user: signedIn ? { id: 'u' } : null }, error: null }) } }),
}))
vi.mock('@/lib/permissions', () => ({
  forbiddenIfMissingPermission: async (_user: string, _clinic: string, permission: string) =>
    allowed(permission) ? null : Response.json({ error: 'Forbidden' }, { status: 403 }),
}))
vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: {}, isUsingServiceRole: true }))
vi.mock('@/lib/data-backend', () => ({
  shouldReturnConvexData: () => true,
  shouldUseConvexOnlyWritePath: () => true,
  shouldWriteConvexData: () => true,
}))
vi.mock('@/lib/convex/server', () => ({
  listConvexTable: async (table: string) => structuredClone(tables[table] ?? []),
  listConvexDocumentsByClinic: async (table: string, clinicId: string) =>
    structuredClone((tables[table] ?? []).filter((row) => row.clinic_id === clinicId)),
  getConvexDocumentByLegacyId: async (table: string, id: string) => structuredClone(rowOf(table, id) ?? null),
  upsertConvexDocumentByLegacyId: async (table: string, _id: string, row: Row) => {
    tables[table] = [...(tables[table] ?? []), row]
  },
  patchConvexDocumentByLegacyId: async (table: string, id: string, changes: Row) => {
    if (changesLeft-- <= 0) throw new Error('fetch failed')
    Object.assign(rowOf(table, id) ?? {}, changes)
  },
}))

import { GET, POST } from './route'
import { DELETE, PUT } from './[id]/route'

const url = (path: string) => `http://localhost/api/categories${path}`
const send = (method: string, path: string, body?: unknown) =>
  new NextRequest(url(path), { method, body: body === undefined ? undefined : JSON.stringify(body) })
const names = async (query: string) => {
  const { data } = await (await GET(send('GET', `?${query}`))).json()
  return data.map((row: Row) => row.display_name || row.name)
}
const create = (type: string, name: string, clinicId = 'a') => POST(send('POST', `?type=${type}&clinicId=${clinicId}`, { name }))
const rename = (id: string, name: string, query = 'type=supplies') => PUT(send('PUT', `/${id}?${query}`, { name }), { params: { id } })
const remove = (id: string, query = 'type=supplies') => DELETE(send('DELETE', `/${id}?${query}`), { params: { id } })

const system = (id: string, entity_type: string, name: string, display_name: string): Row => ({
  id, entity_type, name, display_name, clinic_id: null, is_system: true, is_active: true, display_order: 1,
})
const own = (id: string, clinic_id: string, display_name: string, more: Row = {}): Row => ({
  id, clinic_id, entity_type: 'supply', name: id, display_name, is_system: false, is_active: true, display_order: 999, ...more,
})

beforeEach(() => {
  allowed = () => true
  signedIn = true
  locale = 'es'
  changesLeft = Infinity
  tables = {
    categories: [
      system('sys-insumo', 'supply', 'insumo', 'Insumo Médico'),
      system('sys-lab', 'supply', 'laboratorio', 'Laboratorio'),
      system('sys-rent', 'fixed_cost', 'rent', 'Alquiler'),
      system('sys-marketing', 'expense', 'marketing', 'Marketing'),
      own('orto', 'a', 'Ortodoncia'),
      own('other', 'b', 'De otra clínica'),
    ],
    supplies: [
      { id: 's1', clinic_id: 'a', category: 'Ortodoncia' },
      { id: 's2', clinic_id: 'a', category: 'laboratorio' },
      { id: 's3', clinic_id: 'b', category: 'Ortodoncia' },
    ],
  }
})

describe('categories of another clinic', () => {
  it('cannot be renamed', async () => {
    expect((await rename('other', 'Cambiada')).status).toBe(404)
    expect(rowOf('categories', 'other')).toMatchObject({ display_name: 'De otra clínica' })
  })

  it('cannot be deleted', async () => {
    expect((await remove('other')).status).toBe(404)
    expect(rowOf('categories', 'other')).toMatchObject({ is_active: true })
  })

  it('are created where the screen says and not where the cookie points', async () => {
    await create('supplies', 'Nueva', 'b')
    expect(tables.categories.at(-1)).toMatchObject({ clinic_id: 'b', display_name: 'Nueva' })
  })

  it('never show up, not even when they are marked as system ones', async () => {
    tables.categories.push(own('foreign-system', 'b', 'Ajena', { is_system: true }))
    expect(await names('type=supplies')).toEqual(['Insumo Médico', 'Laboratorio', 'Ortodoncia'])
  })
})

describe('permission of a category', () => {
  it('is the one of its own type, whatever the address says', async () => {
    allowed = (permission) => permission === 'services.edit'
    for (const answer of [await rename('orto', 'Otra', 'type=services'), await remove('orto', 'type=services')]) {
      expect([answer.status, (await answer.json()).error]).toEqual([403, 'permissions.denied.description'])
    }
    expect(rowOf('categories', 'orto')).toMatchObject({ display_name: 'Ortodoncia', is_active: true })
  })

  it('for fixed costs is the one of the fixed costs', async () => {
    allowed = (permission) => permission.startsWith('fixed_costs.')
    expect((await GET(send('GET', '?type=fixed_costs'))).status).toBe(200)
    expect((await create('fixed_costs', 'Vigilancia')).status).toBe(200)
  })
})

describe('type of a category', () => {
  it('lists only the ones of fixed costs for fixed costs', async () => {
    expect(await names('type=fixed_costs')).toEqual(['Alquiler'])
  })

  it('creates the category in the list it was asked from', async () => {
    await create('fixed_costs', 'Vigilancia')
    expect(tables.categories.at(-1)).toMatchObject({ entity_type: 'fixed_cost', display_name: 'Vigilancia' })
    expect((await create('something', 'Rara')).status).toBe(400)
  })

  it('keeps a renamed expense category among the expenses', async () => {
    delete rowOf('categories', 'sys-marketing')!.entity_type
    await rename('sys-marketing', 'Publicidad', 'type=expenses')
    expect(tables.categories.at(-1)).toMatchObject({ entity_type: 'expense', display_name: 'Publicidad' })
  })
})

describe('name of a category', () => {
  it('changes on the screen and in the supplies of the clinic', async () => {
    const response = await rename('orto', '  Ortodoncia fija ')
    expect(response.status).toBe(200)
    expect(await names('type=supplies')).toContain('Ortodoncia fija')
    expect(tables.supplies.map((row) => row.category)).toEqual(['Ortodoncia fija', 'laboratorio', 'Ortodoncia'])
  })

  it('changes on the screen when the category has an empty type id', async () => {
    Object.assign(rowOf('categories', 'orto')!, { category_type_id: null })
    await rename('orto', 'Brackets')
    expect(await names('type=supplies')).toEqual(['Insumo Médico', 'Laboratorio', 'Brackets'])
  })

  it('replaces a category of Laralis only for this clinic', async () => {
    await rename('sys-lab', 'Laboratorio externo')
    expect(await names('type=supplies')).toEqual(['Insumo Médico', 'Laboratorio externo', 'Ortodoncia'])
    expect(await names('type=supplies&clinicId=b')).toContain('Laboratorio')
    expect(rowOf('supplies', 's2')).toMatchObject({ category: 'Laboratorio externo' })
  })

  it('cannot repeat one that is already in the list', async () => {
    for (const name of ['Ortodoncia', ' ortodoncia', 'insumo medico']) {
      const response = await create('supplies', name)
      expect(response.status).toBe(409)
      expect(await response.json()).toMatchObject({ error: 'categories.errors.duplicate' })
    }
    expect((await rename('orto', 'Laboratorio')).status).toBe(409)
    expect((await create('fixed_costs', 'Laboratorio')).status).toBe(200)
  })

  it('cannot repeat, in another language, one that comes with Laralis', async () => {
    locale = 'en'
    for (const name of ['laboratory', 'Laboratorio']) {
      const response = await create('supplies', name)
      expect(response.status).toBe(409)
      expect(await response.json()).toMatchObject({ error: 'categories.errors.duplicate Laboratory' })
    }
    expect((await rename('orto', 'Laboratory')).status).toBe(409)
    tables.categories.push(system('furniture', 'asset', 'furniture', 'Mobiliario'))
    expect(await (await create('assets', 'Furniture')).json()).toMatchObject({ error: 'categories.errors.duplicate Furniture' })
    expect((await rename('sys-lab', 'Laboratory')).status).toBe(200)
    // In Spanish nobody reads this name, so it is free
    locale = 'es'
    expect((await create('fixed_costs', 'Renta')).status).toBe(200)
  })

  it('can change only its capital letters', async () => {
    expect((await rename('orto', 'ORTODONCIA')).status).toBe(200)
  })

  it('cannot be blank', async () => {
    const response = await create('supplies', '    ')
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({ error: 'categories.errors.name' })
    expect((await rename('orto', '   ')).status).toBe(400)
  })

  it('cannot be longer than a hundred letters', async () => {
    const response = await rename('orto', 'a'.repeat(101))
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({ error: 'categories.errors.name_long' })
    expect((await rename('orto', 'a'.repeat(100))).status).toBe(200)
  })
})

describe('a deleted category', () => {
  it('leaves the list and its supplies go to the general one', async () => {
    expect((await remove('orto')).status).toBe(200)
    expect(await names('type=supplies')).toEqual(['Insumo Médico', 'Laboratorio'])
    expect(tables.supplies.map((row) => row.category)).toEqual(['otros', 'laboratorio', 'Ortodoncia'])
  })

  it('gives back the one of Laralis that it replaced', async () => {
    await rename('sys-lab', 'Laboratorio externo')
    await remove(tables.categories.at(-1)!.id)
    expect(await names('type=supplies')).toEqual(['Insumo Médico', 'Laboratorio', 'Ortodoncia'])
  })
})

describe.each([['assets', 'asset'], ['fixed_costs', 'fixed_cost']])('a category of %s', (table, entity_type) => {
  const stored = () => tables[table].map((row) => row.category)

  beforeEach(() => {
    tables.categories.push(own('mine', 'a', 'Moviliario', { entity_type }), system('general', entity_type, 'otros', 'Otros'))
    // The same name in the other list is another category
    tables.assets = tables.fixed_costs = []
    tables[table] = [['a', 'Moviliario'], ['a', 'mine'], ['a', 'Otros'], ['b', 'Moviliario']].map(([clinic_id, category], index) => ({
      id: `r${index}`, clinic_id, category, amount_cents: 100,
    }))
    tables.supplies = [{ id: 's1', clinic_id: 'a', category: 'Moviliario' }]
  })

  it('that is renamed takes with it what is in it, and nothing else', async () => {
    expect((await rename('mine', 'Mobiliario', `type=${table}`)).status).toBe(200)
    expect(stored()).toEqual(['Mobiliario', 'Mobiliario', 'Otros', 'Moviliario'])
    expect(tables[table].map((row) => row.amount_cents)).toEqual([100, 100, 100, 100])
    expect(tables.supplies[0].category).toBe('Moviliario')
  })

  it('that is deleted leaves what was in it in the general one, with the name that its form saves', async () => {
    expect((await remove('mine', `type=${table}`)).status).toBe(200)
    expect(stored()).toEqual(['Otros', 'Otros', 'Otros', 'Moviliario'])
    expect(await names(`type=${table}`)).not.toContain('Moviliario')
  })

  it('cannot be changed by somebody who only sees them', async () => {
    allowed = (permission) => permission === `${table}.view`
    const answers = [await rename('mine', 'Mobiliario', `type=${table}`), await remove('mine', `type=${table}`)]
    expect(answers.map(({ status }) => status)).toEqual([403, 403])
    expect(stored()).toEqual(['Moviliario', 'mine', 'Otros', 'Moviliario'])
  })
})

describe('two categories with the same key, from before repeated names were refused', () => {
  const stored = () => tables.supplies.map((row) => row.category)

  beforeEach(() => {
    tables.categories.push(own('own-insumo', 'a', 'Insumo', { name: 'insumo' }), own('own-lab', 'a', 'Laboratorio', { name: 'laboratorio' }))
    tables.supplies = ['insumo', 'Insumo', 'laboratorio', 'Laboratorio'].map((category, index) => ({ id: `s${index}`, clinic_id: 'a', category }))
  })

  it('moves only the supplies of the one that is deleted', async () => {
    await remove('own-insumo')
    expect(stored()).toEqual(['insumo', 'otros', 'laboratorio', 'Laboratorio'])
    await remove('own-lab')
    expect(stored()).toEqual(['insumo', 'otros', 'laboratorio', 'Laboratorio'])
  })

  it('moves only the supplies of the one that is renamed', async () => {
    await rename('own-insumo', 'Desechables')
    expect(stored()).toEqual(['insumo', 'Desechables', 'laboratorio', 'Laboratorio'])
  })

  it('does not mind a subcategory with the same name', async () => {
    tables.categories.push(own('sub', 'a', 'Ortodoncia', { parent_id: 'sys-lab' }))
    tables.supplies = [{ id: 's1', clinic_id: 'a', category: 'Ortodoncia' }]
    await rename('orto', 'Brackets')
    expect(stored()).toEqual(['Brackets'])
  })
})

describe('when the signal drops in the middle', () => {
  const stored = () => tables.supplies.map((row) => row.category)

  beforeEach(() => {
    tables.supplies = ['s1', 's2', 's3'].map((id) => ({ id, clinic_id: 'a', category: 'Ortodoncia' }))
    changesLeft = 1
  })

  it('renaming again changes the supplies that were left behind', async () => {
    expect((await rename('orto', 'Brackets')).status).toBe(500)
    expect(await names('type=supplies')).toContain('Ortodoncia')
    changesLeft = Infinity
    expect((await rename('orto', 'Brackets')).status).toBe(200)
    expect(stored()).toEqual(['Brackets', 'Brackets', 'Brackets'])
  })

  it('a category stays in the list until all its supplies have moved, so it can be deleted again', async () => {
    expect((await remove('orto')).status).toBe(500)
    expect(await names('type=supplies')).toContain('Ortodoncia')
    changesLeft = Infinity
    expect((await remove('orto')).status).toBe(200)
    expect(stored()).toEqual(['otros', 'otros', 'otros'])
    expect(await names('type=supplies')).not.toContain('Ortodoncia')
  })
})

it('says in the language of the person that the session ended', async () => {
  signedIn = false
  const answers = [await GET(send('GET', '?type=supplies')), await create('supplies', 'Resinas'), await rename('orto', 'Otra'), await remove('orto')]
  for (const answer of answers) {
    expect([answer.status, (await answer.json()).error]).toEqual([401, 'auth.errors.sessionError'])
  }
})

it('explains in the language of the person that something broke inside', async () => {
  tables = null as never
  const answers = [await GET(send('GET', '?type=supplies')), await create('supplies', 'Resinas'), await rename('orto', 'Otra'), await remove('orto')]
  for (const answer of answers) {
    expect([answer.status, (await answer.json()).error]).toEqual([500, 'supplies.errors.unexpected'])
  }
})

it('says in the language of the person that the role cannot do it', async () => {
  allowed = () => false
  const answers = [await GET(send('GET', '?type=supplies')), await create('supplies', 'Resinas'), await rename('orto', 'Otra'), await remove('orto')]
  for (const answer of answers) {
    expect([answer.status, (await answer.json()).error]).toEqual([403, 'permissions.denied.description'])
  }
})
