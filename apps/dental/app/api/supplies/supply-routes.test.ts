// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

type Row = Record<string, any>
const { A, B } = vi.hoisted(() => ({ A: '00000000-0000-4000-8000-00000000000a', B: '00000000-0000-4000-8000-00000000000b' }))
const tables: Record<string, Row[]> = {}
const rowOf = (table: string, id: string) => (tables[table] ?? []).find((row) => row.id === id)

vi.mock('next/headers', () => ({ cookies: () => ({ get: () => undefined }) }))
vi.mock('next-intl/server', () => ({
  getTranslations: async (scope?: string) => (key: string, values?: Record<string, unknown>) =>
    [scope ? `${scope}.${key}` : key, values && JSON.stringify(values)].filter(Boolean).join(' '),
}))
vi.mock('@/lib/clinic', () => ({
  resolveClinicContext: async ({ requestedClinicId }: { requestedClinicId?: string | null }) => ({
    clinicId: requestedClinicId || A,
    userId: 'u',
  }),
}))
vi.mock('@/lib/permissions', () => ({ forbiddenIfMissingPermission: async () => null }))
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

import { DELETE } from './[id]/route'

const send = (method: string, path = '', body?: unknown) =>
  new NextRequest(`http://localhost/api/supplies${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body) })
const remove = (id: string) => DELETE(send('DELETE', `/${id}`), { params: { id } })

const gloves: Row = {
  id: 'gloves', clinic_id: A, name: 'Guantes de nitrilo', category: 'insumo', presentation: 'caja 100',
  price_cents: 18990, portions: 100, stock_quantity: 40, min_stock_alert: 5,
}
const saved = (id: string) => rowOf('supplies', id)

beforeEach(() => {
  tables.supplies = [
    structuredClone(gloves),
    { ...gloves, id: 'lidocaine', name: 'Anestesia lidocaína', price_cents: 115000, portions: 50 },
    { ...gloves, id: 'other', clinic_id: B },
  ]
  tables.services = []
  tables.service_supplies = []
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
    expect(saved('other')).toMatchObject({ name: 'Guantes de nitrilo' })
  })
})
