// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

type Row = Record<string, any>
let tables: Record<string, Row[]> = {}
let allowed: (permission: string) => boolean = () => true

const rowOf = (table: string, id: string) => (tables[table] ?? []).find((row) => row.id === id)

vi.mock('next/headers', () => ({ cookies: () => ({ get: () => undefined }) }))
vi.mock('next-intl/server', () => ({ getTranslations: async () => (key: string) => key }))
vi.mock('@/lib/clinic', () => ({
  // The person of these tests belongs to both clinics, like an owner
  resolveClinicContext: async ({ requestedClinicId }: { requestedClinicId?: string | null }) => ({
    clinicId: requestedClinicId || 'a',
    userId: 'u',
  }),
}))
vi.mock('@/lib/supabase/server', () => ({
  createClient: () => ({ auth: { getUser: async () => ({ data: { user: { id: 'u' } }, error: null }) } }),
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
  listConvexTable: async (table: string) => tables[table] ?? [],
  listConvexDocumentsByClinic: async (table: string, clinicId: string) =>
    (tables[table] ?? []).filter((row) => row.clinic_id === clinicId),
  getConvexDocumentByLegacyId: async (table: string, id: string) => rowOf(table, id) ?? null,
  upsertConvexDocumentByLegacyId: async (table: string, _id: string, row: Row) => {
    tables[table] = [...(tables[table] ?? []), row]
  },
  patchConvexDocumentByLegacyId: async (table: string, id: string, changes: Row) => {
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
    expect((await rename('orto', 'Otra', 'type=services')).status).toBe(403)
    expect((await remove('orto', 'type=services')).status).toBe(403)
    expect(rowOf('categories', 'orto')).toMatchObject({ display_name: 'Ortodoncia', is_active: true })
  })
})
