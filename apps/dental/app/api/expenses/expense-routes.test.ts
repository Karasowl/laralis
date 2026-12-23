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

describe('recurring expenses', () => {
  const monthly = { is_recurring: true, recurrence_interval: 'monthly', recurrence_day: 15, expense_date: '2026-08-15' }
  /** What the screen sends when only the description changes */
  const form = { ...monthly, category: 'Otros', amount_pesos: 100, description: 'Renta nueva' }

  /** Monthly expense of August 15 that already created September to December */
  const generatedUntilDecember = async () => {
    const { data } = await create(monthly)
    row('expenses', data.id).next_recurrence_date = '2027-01-15'
    for (const month of ['09', '10', '11', '12']) {
      table('expenses').push({ id: month, clinic_id: 'a', parent_expense_id: data.id, expense_date: `2026-${month}-15`, is_recurring: false })
    }
    return data.id as string
  }

  it('starts one period after the expense, on the last day of a short month', async () => {
    const first = async (expense_date: string, recurrence_interval: string, recurrence_day?: number) =>
      (await create({ is_recurring: true, expense_date, recurrence_interval, recurrence_day })).data.next_recurrence_date

    expect(await first('2026-01-31', 'monthly', 31)).toBe('2026-02-28')
    expect(await first('2026-01-30', 'monthly', 30)).toBe('2026-02-28')
    expect(await first('2026-08-31', 'monthly')).toBe('2026-09-30')
    expect(await first('2026-03-15', 'monthly', 5)).toBe('2026-04-05')
    expect(await first('2024-02-29', 'yearly', 29)).toBe('2025-02-28')
    expect(await first('2026-12-25', 'weekly', 7)).toBe('2027-01-01')
    expect((await create({ expense_date: '2026-12-25' })).data.next_recurrence_date).toBeNull()
  })

  it('keeps the next date when the edit does not change the repetition', async () => {
    const id = await generatedUntilDecember()
    expect((await update(id, form)).data).toMatchObject({ description: 'Renta nueva', next_recurrence_date: '2027-01-15' })
    expect((await update(id, { vendor: 'Office' })).data.next_recurrence_date).toBe('2027-01-15')
  })

  it('continues after the last created month when the day or the frequency changes', async () => {
    const id = await generatedUntilDecember()
    expect((await update(id, { ...form, recurrence_day: 5 })).data.next_recurrence_date).toBe('2027-01-05')
    expect((await update(id, { ...form, recurrence_interval: 'weekly' })).data.next_recurrence_date).toBe('2026-12-22')
  })

  it('does not bring back a month that the person deleted', async () => {
    const id = await generatedUntilDecember()
    await remove('12')
    expect((await update(id, { ...form, recurrence_day: 20 })).data.next_recurrence_date).toBe('2027-01-20')
  })

  it('follows the corrected date while nothing was created yet', async () => {
    const { data } = await create(monthly)
    expect((await update(data.id, { ...form, expense_date: '2026-07-10', recurrence_day: 10 })).data.next_recurrence_date).toBe('2026-08-10')
  })

  it('stops when the repetition is cancelled and continues where it was when it comes back', async () => {
    const id = await generatedUntilDecember()
    const cancelled = await update(id, { ...form, is_recurring: false, recurrence_interval: undefined, recurrence_day: undefined })
    expect(cancelled.data).toMatchObject({ is_recurring: false, next_recurrence_date: null })
    expect((await update(id, form)).data.next_recurrence_date).toBe('2027-01-15')
  })
})

describe('records linked to an expense', () => {
  const uuid = (n: number) => `11111111-1111-4111-8111-00000000000${n}`
  beforeEach(() => {
    db.tables.supplies = [
      { id: 'mine', clinic_id: 'a', name: 'Guantes', portions: 10, stock_quantity: 5 },
      { id: 'theirs', clinic_id: 'b', name: 'Guantes', portions: 10, stock_quantity: 5 },
    ]
    db.tables.fixed_costs = [{ id: uuid(1), clinic_id: 'a' }, { id: uuid(2), clinic_id: 'b' }]
    db.tables.marketing_campaigns = [{ id: uuid(3), clinic_id: 'a' }, { id: uuid(4), clinic_id: 'b' }]
    db.tables.categories.push(
      { id: uuid(5), clinic_id: 'b', entity_type: 'expense', name: 'fletes', display_name: 'Fletes' }
    )
  })

  it('accepts the ones of the clinic', async () => {
    expect((await create({ related_supply_id: 'mine', quantity: 1, related_fixed_cost_id: uuid(1), campaign_id: uuid(3) })).status).toBe(201)
  })

  it.each([
    ['supply', { related_supply_id: 'theirs', quantity: 1 }],
    ['fixed cost', { related_fixed_cost_id: uuid(2) }],
    ['campaign', { campaign_id: uuid(4) }],
    ['parent expense', { parent_expense_id: uuid(6) }],
  ])('refuses a %s of another clinic and does not change it', async (_name, link) => {
    table('expenses').push({ id: uuid(6), clinic_id: 'b' })
    expect((await create({ category: 'Otros', ...link })).status).toBe(400)

    const { data } = await create({ vendor: 'Office' })
    expect((await update(data.id, link)).status).toBe(400)
    expect(row('supplies', 'theirs').stock_quantity).toBe(5)
    expect(table('expenses').filter((item) => item.clinic_id === 'a')).toHaveLength(1)
  })

  it('still edits an expense whose supply was deleted later', async () => {
    const { data } = await create({ related_supply_id: 'mine', quantity: 1 })
    db.tables.supplies = []
    expect((await update(data.id, { related_supply_id: 'mine', quantity: 1, vendor: 'Office' })).status).toBe(200)
  })

  it('never moves the stock of another clinic, not even for an old expense', async () => {
    table('expenses').push({ id: 'old', clinic_id: 'a', amount_cents: 100, expense_date: '2026-01-01', related_supply_id: 'theirs', quantity: 1, auto_processed: true })
    expect((await update('old', { quantity: 3 })).status).toBe(200)
    expect((await remove('old')).status).toBe(200)
    expect(row('supplies', 'theirs').stock_quantity).toBe(5)
  })
})
