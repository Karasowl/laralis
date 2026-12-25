// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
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

import { DELETE as DELETE_ASSET } from '@/app/api/assets/[id]/route'
import { calculateMonthlyDepreciation } from '@/lib/calc/depreciacion'
import { countsAgainstPlan } from '@/lib/calc/planned-vs-actual'
import { GET, POST } from './route'
import { DELETE, PUT } from './[id]/route'
import { POST as ARRIVED } from './[id]/arrival/route'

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
const confirmArrival = (id: string) => send(ARRIVED, 'POST', `/${id}/arrival`)
const row = (name: string, id: string) => table(name).find((item) => item.id === id)!

beforeEach(() => {
  db.tables = {
    categories: ['Otros', 'Insumos', 'Equipos'].map((name, index) => ({
      id: `00000000-0000-4000-8000-00000000000${index}`, entity_type: 'expense', name: name.toLowerCase(), display_name: name, is_system: true, is_active: true,
    })),
  }
})

afterEach(() => vi.useRealTimers())

describe('expense routes', () => {
  it('creates, lists, edits and deletes an expense of the clinic', async () => {
    const created = await create({ description: 'Papelería', amount_pesos: 1234.5 })
    expect(created).toMatchObject({ status: 201, data: { clinic_id: 'a', amount_cents: 123450, category: 'Otros' } })
    expect((await list()).data).toHaveLength(1)

    expect(await update(created.data.id, { vendor: 'Office' })).toMatchObject({ status: 200, data: { vendor: 'Office', amount_cents: 123450 } })
    expect((await remove(created.data.id)).status).toBe(200)
    expect(table('expenses')).toHaveLength(0)
  })

  it('answers with a text of the app what is wrong', async () => {
    expect(await create({ amount_cents: 0 })).toMatchObject({ status: 400, error: 'expenses.validation.amountPositive' })
    expect(await create({ expense_date: '0026-12-10' })).toMatchObject({ status: 400, error: 'expenses.validation.dateInvalid' })
    expect(await create({ quantity: -1 })).toMatchObject({ status: 400, error: 'expenses.validation.invalidData' })
    expect(await update('gone', { vendor: 'Office' })).toMatchObject({ status: 404, error: 'expenses.validation.expenseNotFound' })
    expect(await remove('gone')).toMatchObject({ status: 404, error: 'expenses.validation.expenseNotFound' })
    expect(table('expenses')).toHaveLength(0)
  })

  it('does not store again an expense whose answer got lost on the way', async () => {
    table('supplies').push({ id: 's', clinic_id: 'a', portions: 100, stock_quantity: 0 })
    const purchase = { id: '11111111-1111-4111-8111-111111111111', related_supply_id: 's', quantity: 1 }
    expect(await create(purchase)).toMatchObject({ status: 201, data: { id: purchase.id } })
    expect(await create(purchase)).toMatchObject({ status: 200, data: { id: purchase.id, amount_cents: 10000 } })
    expect(table('expenses')).toHaveLength(1)
    expect(row('supplies', 's').stock_quantity).toBe(100)
  })

  it('never writes over the expense of another clinic that has the id it receives', async () => {
    const foreign = { id: '22222222-2222-4222-8222-222222222222', clinic_id: 'b', amount_cents: 1 }
    table('expenses').push({ ...foreign })
    const created = await create({ id: foreign.id })
    expect(created).toMatchObject({ status: 201, data: { clinic_id: 'a' } })
    expect(created.data.id).not.toBe(foreign.id)
    expect(row('expenses', foreign.id)).toEqual(foreign)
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

  it('stops when the repetition is cancelled and continues on the next date when it comes back', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-24T18:00:00Z'), toFake: ['Date'] })
    const stop = { is_recurring: false, recurrence_interval: null, recurrence_day: null }
    const again = { is_recurring: true, recurrence_interval: 'monthly', recurrence_day: 15 }

    const id = await generatedUntilDecember()
    expect((await update(id, stop)).data).toMatchObject({ is_recurring: false, next_recurrence_date: null })
    expect((await update(id, again)).data.next_recurrence_date).toBe('2027-01-15')

    // Cancelled before it created a month: the ones of September to December were not paid
    const { data: paid } = await create({ ...monthly, amount_cents: 50000 })
    await update(paid.id, stop)
    expect((await update(paid.id, again)).data).toMatchObject({ next_recurrence_date: '2027-01-15', amount_cents: 50000 })
  })

  it('creates the past months of a new expense with a past date', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-24T18:00:00Z'), toFake: ['Date'] })
    expect((await create(monthly)).data.next_recurrence_date).toBe('2026-09-15')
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

describe('stock of the supply that an expense buys', () => {
  // A box of gloves has 10 portions, a syringe of resin has 20. The stock is counted in portions.
  beforeEach(() => {
    db.tables.supplies = [
      { id: 'gloves', clinic_id: 'a', portions: 10, stock_quantity: 5 },
      { id: 'resin', clinic_id: 'a', portions: 20, stock_quantity: 40 },
    ]
  })
  const stock = (id: string) => row('supplies', id).stock_quantity
  const buy = async (body: Row = {}) => (await create({ related_supply_id: 'gloves', quantity: 2, ...body })).data.id as string

  it('adds the portions and takes them back when the expense is deleted', async () => {
    const id = await buy()
    expect(row('expenses', id).auto_processed).toBe(true)
    expect(stock('gloves')).toBe(25)
    await remove(id)
    expect(stock('gloves')).toBe(5)
  })

  it('moves only the difference when part of the purchase was already used', async () => {
    const id = await buy()
    row('supplies', 'gloves').stock_quantity = 3 // 22 portions were used
    await update(id, { related_supply_id: 'gloves', quantity: 3 })
    expect(stock('gloves')).toBe(13)
    await update(id, { related_supply_id: 'gloves', quantity: 2 })
    expect(stock('gloves')).toBe(3)
  })

  it('never leaves a negative stock', async () => {
    const id = await buy()
    row('supplies', 'gloves').stock_quantity = 3
    await update(id, { quantity: 1 })
    expect(stock('gloves')).toBe(0)
  })

  it('moves the purchase to another supply', async () => {
    const id = await buy()
    await update(id, { related_supply_id: 'resin', quantity: 2 })
    expect([stock('gloves'), stock('resin')]).toEqual([5, 80])
  })

  it('gives the portions back when the supply is removed from the expense', async () => {
    const id = await buy()
    const { data } = await update(id, { related_supply_id: null, quantity: null })
    expect(data).toMatchObject({ related_supply_id: null, quantity: null, auto_processed: false })
    expect(stock('gloves')).toBe(5)
    await remove(id)
    expect(stock('gloves')).toBe(5)
  })

  it('does not move anything when the purchase stays the same', async () => {
    const id = await buy()
    await update(id, { related_supply_id: 'gloves', quantity: 2, description: 'Guantes de nitrilo' })
    expect(stock('gloves')).toBe(25)
  })


  it('keeps the price and the date of the newest purchase', async () => {
    const last = () => [row('supplies', 'gloves').last_purchase_price_cents, row('supplies', 'gloves').last_purchase_date]
    const id = await buy({ amount_cents: 40000, expense_date: '2026-12-10' })
    expect(last()).toEqual([20000, '2026-12-10'])

    await update(id, { amount_cents: 60000 })
    expect(last()).toEqual([30000, '2026-12-10'])

    const late = await buy({ amount_cents: 10000, expense_date: '2026-03-01' })
    expect(last()).toEqual([30000, '2026-12-10'])

    await remove(id)
    expect(last()).toEqual([5000, '2026-03-01'])
    await update(late, { related_supply_id: null, quantity: null })
    expect(last()).toEqual([null, null])
  })
})

describe('a purchase that repeats every month', () => {
  // What the daily job leaves in December for 2 boxes of 10 gloves
  const december = {
    id: 'december', clinic_id: 'a', amount_cents: 40000, expense_date: '2026-12-01', related_supply_id: 'gloves', quantity: 2,
    is_recurring: false, auto_processed: false, arrival_pending: true, parent_expense_id: 'november',
  }
  beforeEach(() => {
    db.tables.supplies = [{ id: 'gloves', clinic_id: 'a', portions: 10, stock_quantity: 5 }, { id: 'resin', clinic_id: 'a', portions: 20, stock_quantity: 40 }]
    db.tables.expenses = [{ ...december, id: 'november', expense_date: '2026-11-01', is_recurring: true, auto_processed: true, arrival_pending: undefined, parent_expense_id: null }, { ...december }]
  })
  const stock = (id = 'gloves') => row('supplies', id).stock_quantity

  it('adds its boxes once, when somebody confirms that they arrived', async () => {
    const { data } = await confirmArrival('december')
    expect(data).toMatchObject({ id: 'december', auto_processed: true, arrival_pending: false, portions_per_presentation: 10 })
    expect(stock()).toBe(25)
    expect(row('supplies', 'gloves')).toMatchObject({ last_purchase_date: '2026-12-01', last_purchase_price_cents: 20000 })
    await confirmArrival('december')
    expect(stock()).toBe(25)
    // From then on it is like any other purchase
    await update('december', { quantity: 3 })
    expect(stock()).toBe(35)
    await remove('december')
    expect(stock()).toBe(5)
  })

  it('does not add them twice when the answer of the first attempt got lost before it was stored', async () => {
    Object.assign(row('supplies', 'gloves'), { stock_quantity: 25, last_stock_expense_id: 'december' })
    expect((await confirmArrival('december')).data).toMatchObject({ auto_processed: true, portions_per_presentation: 10 })
    expect(stock()).toBe(25)
  })

  it('does not move the stock while it waits, whatever is corrected in it', async () => {
    await update('december', { quantity: 3 })
    await update('december', { related_supply_id: 'resin', quantity: 1 })
    expect([stock(), stock('resin')]).toEqual([5, 40])
    expect(row('expenses', 'december')).toMatchObject({ arrival_pending: true, auto_processed: false })
    await confirmArrival('december')
    expect([stock(), stock('resin')]).toEqual([5, 60])
  })

  it('takes nothing out of the stock when it is deleted before it arrived', async () => {
    await remove('december')
    expect(stock()).toBe(5)
  })

  it('stops waiting when the supply is removed from it', async () => {
    expect((await update('december', { related_supply_id: null, quantity: null })).data).toMatchObject({ arrival_pending: false })
    await confirmArrival('december')
    expect(stock()).toBe(5)
  })

  it('leaves an old one as it was, and waits from the day that somebody corrects it', async () => {
    delete row('expenses', 'december').arrival_pending
    await update('december', { description: 'Guantes de nitrilo' })
    expect(row('expenses', 'december')).not.toHaveProperty('arrival_pending')
    await update('december', { quantity: 3 })
    expect(row('expenses', 'december')).toMatchObject({ arrival_pending: true })
    expect(stock()).toBe(5)
    await confirmArrival('december')
    expect(stock()).toBe(35)
  })

  it('still waits when it takes the place of the expense that was repeating it', async () => {
    await remove('november')
    await update('december', { is_recurring: true, recurrence_interval: 'monthly', recurrence_day: 1 })
    expect(row('expenses', 'december')).toMatchObject({ parent_expense_id: null, arrival_pending: true })
    const before = stock()
    await confirmArrival('december')
    expect(stock()).toBe(before + 20)
    await remove('december')
    expect(stock()).toBe(before)
  })

  it('says it when the supply or the expense are not there any more', async () => {
    db.tables.supplies = []
    expect(await confirmArrival('december')).toMatchObject({ status: 400, error: 'expenses.validation.supplyNotFound' })
    expect(row('expenses', 'december').arrival_pending).toBe(true)
    row('expenses', 'december').clinic_id = 'b'
    expect(await confirmArrival('december')).toMatchObject({ status: 404, error: 'expenses.validation.expenseNotFound' })
  })
})

describe('asset created from an expense', () => {
  const buy = (asset_name: string) =>
    create({ category: 'Equipos', amount_cents: 1200000, create_asset: true, asset_name, asset_useful_life_years: 5 })

  it('stores what the assets screen and the depreciation read', async () => {
    const { data } = await buy('Lámpara')
    const asset = table('assets')[0]

    expect(data).toMatchObject({ related_asset_id: asset.id, auto_processed: true })
    expect(asset).toMatchObject({
      clinic_id: 'a', name: 'Lámpara', category: 'Equipos', is_active: true,
      purchase_price_cents: 1200000, purchase_date: '2026-12-10', depreciation_months: 60, depreciation_years: 5,
      acquisition_cost_cents: 1200000, acquisition_date: '2026-12-10', useful_life_years: 5,
    })
    // 12,000.00 over 60 months
    expect(calculateMonthlyDepreciation(asset.purchase_price_cents, asset.depreciation_months)).toBe(20000)
  })

  it('leaves the money that was spent when it is deleted, without a link to what is gone', async () => {
    const lamp = (await buy('Lámpara')).data
    const compressor = (await buy('Compresor')).data
    const foreign = { id: 'x', clinic_id: 'b', related_asset_id: lamp.related_asset_id }
    table('expenses').push({ ...foreign })

    expect((await send(DELETE_ASSET, 'DELETE', `/${lamp.related_asset_id}`)).status).toBe(200)
    expect(table('assets').map((asset) => asset.name)).toEqual(['Compresor'])
    expect((await list()).data.find((expense: Row) => expense.id === lamp.id))
      .toMatchObject({ amount_cents: 1200000, category: 'Equipos', related_asset_id: null, bought_asset: true, asset: null })
    expect(row('expenses', compressor.id)).toEqual(compressor)
    expect(row('expenses', 'x')).toEqual(foreign)
    // Its whole price does not enter the plan of its month either
    expect([lamp.id, compressor.id].map((id) => countsAgainstPlan(row('expenses', id) as Row))).toEqual([false, false])
  })

  it('stays when its expense is corrected or deleted', async () => {
    const { data } = await buy('Lámpara')
    await update(data.id, { amount_pesos: 10000 })
    expect(table('assets')[0]).toMatchObject({ purchase_price_cents: 1200000 })
    expect((await remove(data.id)).status).toBe(200)
    expect(table('assets')).toHaveLength(1)
  })
})

describe('expense categories', () => {
  const uuid = (n: number) => `22222222-2222-4222-8222-00000000000${n}`
  beforeEach(() => {
    db.tables.category_types = [
      { id: 'type-a', clinic_id: 'a', code: 'expenses' },
      { id: 'type-services', clinic_id: 'a', code: 'services' },
    ]
    db.tables.categories.push(
      { id: uuid(1), clinic_id: 'a', entity_type: 'expense', name: 'fletes', display_name: 'Fletes y mensajería' },
      { id: uuid(2), clinic_id: 'a', category_type_id: 'type-a', code: 'uniformes', name: 'Uniformes' },
      { id: uuid(3), clinic_id: 'b', entity_type: 'expense', name: 'renta', display_name: 'Renta de la otra' },
      { id: uuid(4), clinic_id: 'a', category_type_id: 'type-services', code: 'limpieza', name: 'Limpieza' },
      { id: uuid(5), clinic_id: 'a', entity_type: 'expense', name: 'consumibles', display_name: 'Consumibles', replaces_id: '00000000-0000-4000-8000-000000000001' }
    )
    db.tables.categories.forEach((item) => { item.is_active = true })
  })

  it('accepts the ones that the clinic created', async () => {
    expect((await create({ category: 'Fletes y mensajería' })).data).toMatchObject({ category: 'Fletes y mensajería', category_id: uuid(1) })
    expect((await create({ category: 'Uniformes' })).data).toMatchObject({ category: 'Uniformes', category_id: uuid(2) })
  })

  it('uses the new name of a shared category that the clinic renamed', async () => {
    expect((await create({ category: 'Consumibles' })).data).toMatchObject({ category: 'Consumibles', category_id: uuid(5) })
    expect((await create({ category: 'Insumos' })).status).toBe(400)
  })

  it('refuses the ones of another clinic, of another list or that do not exist', async () => {
    for (const category of ['Renta de la otra', 'Limpieza', 'No existe']) {
      expect((await create({ category })).status).toBe(400)
    }
    const { data } = await create({ category: 'Otros', category_id: uuid(3) })
    expect(data.category_id).toBe(row('categories', data.category_id).id)
    expect(row('categories', data.category_id).display_name).toBe('Otros')
    expect((await update(data.id, { category_id: uuid(3) })).status).toBe(400)
  })

  it('changes the id together with the name', async () => {
    const { data } = await create({ category: 'Otros' })
    // The screen sends the new name with the id that the expense already had
    const edited = await update(data.id, { category: 'Uniformes', category_id: data.category_id })
    expect(edited.data).toMatchObject({ category: 'Uniformes', category_id: uuid(2) })
  })

  it('still edits an expense whose category was deleted later', async () => {
    const { data } = await create({ category: 'Uniformes' })
    db.tables.categories = db.tables.categories.filter((item) => item.id !== uuid(2))
    const edited = await update(data.id, { category: 'Uniformes', category_id: uuid(2), vendor: 'Office' })
    expect(edited).toMatchObject({ status: 200, data: { vendor: 'Office', category: 'Uniformes', category_id: uuid(2) } })
  })
})

describe('an advertising expense that is shared among campaigns', () => {
  const uuid = (digit: number) => `${String(digit).repeat(8)}-0000-4000-8000-000000000000`
  const shares = [{ campaign_id: uuid(1), amount_cents: 90000 }, { campaign_id: uuid(2), amount_cents: 30000 }]
  const saved = () => {
    const { amount_cents, campaign_id, campaign_shares } = row('expenses', 'ad')
    return { amount_cents, campaign_id, campaign_shares }
  }
  const WHOLE = { amount_cents: 140000, campaign_id: null, campaign_shares: shares }

  beforeEach(() => {
    table('categories').push({ id: uuid(8), entity_type: 'expense', name: 'marketing', display_name: 'Marketing', is_system: true, is_active: true })
    db.tables.marketing_campaigns = [uuid(1), uuid(2), uuid(3)].map((id) => ({ id, clinic_id: 'a', name: id }))
    db.tables.expenses = [{
      id: 'ad', clinic_id: 'a', expense_date: '2026-12-02', category: 'Marketing', category_id: uuid(8),
      amount_cents: 140000, campaign_id: null, campaign_shares: structuredClone(shares),
    }]
  })

  it('keeps its parts when something else is corrected', async () => {
    expect(await update('ad', { vendor: 'Ads', description: 'December' })).toMatchObject({ status: 200, data: { campaign_shares: shares } })
    await update('ad', { amount_cents: 120000 })
    expect(saved()).toEqual({ ...WHOLE, amount_cents: 120000 })
    // Another program can send the whole expense again, where the campaign is empty
    await update('ad', { campaign_id: null, amount_cents: 200000 })
    expect(saved()).toEqual({ ...WHOLE, amount_cents: 200000 })
  })

  it('refuses an amount under what is already shared, and saves nothing', async () => {
    expect(await update('ad', { amount_cents: 119999, vendor: 'Ads' })).toMatchObject({ status: 400, error: 'expenses.validation.sharesOverAmount' })
    expect([saved(), row('expenses', 'ad').vendor]).toEqual([WHOLE, undefined])
  })

  it('goes whole to the campaign that is chosen, also with a smaller amount', async () => {
    await update('ad', { campaign_id: uuid(3), amount_cents: 50000 })
    expect(saved()).toEqual({ amount_cents: 50000, campaign_id: uuid(3), campaign_shares: null })
  })

  it('is left without any campaign when the person says so, or when it stops being advertising', async () => {
    await update('ad', { campaign_shares: null })
    expect(saved()).toEqual({ ...WHOLE, campaign_shares: null })
    row('expenses', 'ad').campaign_shares = shares
    await update('ad', { category: 'Otros', amount_cents: 1000 })
    expect(saved()).toEqual({ amount_cents: 1000, campaign_id: null, campaign_shares: null })
  })

  it('does not accept parts here, where nobody checks them', async () => {
    const invented = [{ campaign_id: uuid(1), amount_cents: 999999 }]
    expect((await update('ad', { campaign_shares: invented })).status).toBe(400)
    expect((await create({ category: 'Marketing', campaign_shares: invented })).status).toBe(400)
    expect(saved()).toEqual(WHOLE)
  })
})

describe('list of expenses', () => {
  const add = (id: string, body: Row = {}) =>
    table('expenses').push({ id, clinic_id: 'a', expense_date: '2026-12-10', category: 'Otros', amount_cents: 1999, ...body })
  const ids = async (query: string) => (await list(query)).data.map((item: Row) => item.id)

  it('counts an expense without the recurring mark as not recurring', async () => {
    add('lara') // Lara saves expenses without is_recurring nor auto_processed
    add('rent', { is_recurring: true, auto_processed: true })
    expect(await ids('?is_recurring=false')).toEqual(['lara'])
    expect(await ids('?is_recurring=true')).toEqual(['rent'])
    expect(await ids('?auto_processed=false')).toEqual(['lara'])
  })

  it('includes the exact amount of the filter', async () => {
    add('exact')
    expect(await ids(`?min_amount=${19.99 * 100}&max_amount=${19.99 * 100}`)).toEqual(['exact'])
    expect(await ids('?min_amount=2000')).toEqual([])
    expect(await ids('?max_amount=0')).toEqual([])
  })

  it('shows the newest first, also inside the same day', async () => {
    add('morning', { created_at: '2026-12-10T14:00:00Z' })
    add('old', { expense_date: '2026-01-01', created_at: '2026-12-11T14:00:00Z' })
    add('evening', { created_at: '2026-12-10T23:00:00Z' })
    expect(await ids('')).toEqual(['evening', 'morning', 'old'])
  })

  it('stores that a plain expense did not touch the stock nor the assets', async () => {
    expect((await create({})).data.auto_processed).toBe(false)
  })
})
