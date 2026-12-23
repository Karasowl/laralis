// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

type Row = Record<string, any>
const db = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, any>[]> }))
const table = (name: string) => (db.tables[name] ??= [])
const json = (value: unknown) => JSON.parse(JSON.stringify(value))

vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: {} }))
vi.mock('next-intl/server', () => ({ getTranslations: async () => (key: string) => key }))
vi.mock('@/lib/middleware/with-permission', () => ({
  withPermission: (_permission: string, handler: any) => (request: NextRequest) =>
    handler(request, { clinicId: 'a', userId: 'u', workspaceId: 'w' }),
}))
vi.mock('@/lib/data-backend', () => ({
  shouldReturnConvexData: () => true,
  shouldUseConvexOnlyWritePath: () => true,
  shouldWriteConvexData: () => true,
}))
vi.mock('@/lib/convex/server', () => ({
  getConvexDocumentByLegacyId: async (name: string, id: string) => table(name).find((row) => row.id === id) ?? null,
  listConvexDocumentsByClinic: async (name: string, clinicId: string) => table(name).filter((row) => row.clinic_id === clinicId),
  listConvexTable: async (name: string) => table(name),
  upsertConvexDocumentByLegacyId: async (name: string, id: string, row: Row) => {
    const found = table(name).find((item) => item.id === id)
    if (found) Object.assign(found, json(row))
    else table(name).push(json({ id, ...row }))
  },
  patchConvexDocumentByLegacyId: async (name: string, id: string, patch: Row) => {
    Object.assign(table(name).find((row) => row.id === id)!, json(patch))
  },
  deleteConvexDocumentByLegacyId: async (name: string, id: string) => {
    db.tables[name] = table(name).filter((row) => row.id !== id)
  },
}))

import { GET, POST } from './route'
import { DELETE, PUT } from './[id]/route'

const url = 'http://localhost/api/expenses'
const send = async (handler: any, method: string, path = '', body?: Row) => {
  const response = await handler(new NextRequest(url + path, { method, body: body && JSON.stringify(body) }))
  const payload = await response.json()
  return { status: response.status, data: payload.data, error: payload.error }
}
const list = (query = '') => send(GET, 'GET', query)
const create = (body: Row) => send(POST, 'POST', '', { expense_date: '2026-12-10', category: 'Otros', amount_cents: 10000, ...body })
const update = (id: string, body: Row) => send(PUT, 'PUT', `/${id}`, body)
const remove = (id: string) => send(DELETE, 'DELETE', `/${id}`)
const row = (name: string, id: string) => table(name).find((item) => item.id === id)!

beforeEach(() => {
  db.tables = {
    categories: ['Otros', 'Insumos', 'Equipos'].map((name, index) => ({
      id: `00000000-0000-4000-8000-00000000000${index}`, entity_type: 'expense', name: name.toLowerCase(), display_name: name, is_system: true,
    })),
  }
})

describe('expense routes', () => {
  it('creates, lists, edits and deletes an expense of the clinic', async () => {
    const created = await create({ description: 'Papelería', amount_pesos: 1234.5 })
    expect(created).toMatchObject({ status: 201, data: { clinic_id: 'a', amount_cents: 123450, category: 'Otros' } })
    expect((await list()).data).toHaveLength(1)

    expect(await update(created.data.id, { vendor: 'Office' })).toMatchObject({ status: 200, data: { vendor: 'Office', amount_cents: 123450 } })
    expect((await remove(created.data.id)).status).toBe(200)
    expect(table('expenses')).toHaveLength(0)
  })

  it('does not touch an expense of another clinic', async () => {
    table('expenses').push({ id: 'x', clinic_id: 'b', amount_cents: 1 })
    expect((await update('x', { vendor: 'Office' })).status).toBe(404)
    expect((await remove('x')).status).toBe(404)
    expect(table('expenses')).toHaveLength(1)
  })
})
