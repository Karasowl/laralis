// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

type Row = Record<string, any>
const db = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, any>[]>, writes: 0, failAt: -1 }))
const table = (name: string) => (db.tables[name] ??= [])
const json = (value: unknown) => JSON.parse(JSON.stringify(value))
/** Writes the whole row or nothing, as Convex does. The write number `failAt` never arrives */
const write = (change: () => void) => {
  if (db.writes++ === db.failAt) throw new Error('Convex does not answer')
  change()
}

vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: {} }))
vi.mock('next-intl/server', () => ({ getTranslations: async () => (key: string) => key }))
vi.mock('@/lib/middleware/with-permission', () => ({
  withPermission: (_permission: string, handler: any) => (request: NextRequest) => handler(request, { clinicId: 'a' }),
}))
vi.mock('@/lib/data-backend', () => ({ shouldReturnConvexData: () => true, shouldUseConvexOnlyWritePath: () => true }))
vi.mock('@/lib/convex/server', async () => {
  // Convex does not accept every key, so the real writers change them
  const { encodeConvexValue } = await import('@/lib/convex/legacy')
  return {
    getConvexDocumentByLegacyId: async (name: string, id: string) => json(table(name).find((row) => row.id === id) ?? null),
    listConvexDocumentsByClinic: async (name: string, clinicId: string) => json(table(name).filter((row) => row.clinic_id === clinicId)),
    listConvexTable: async (name: string) => json(table(name)),
    upsertConvexDocumentByLegacyId: async (name: string, id: string, row: Row) => write(() => {
      db.tables[name] = [...table(name).filter((item) => item.id !== id), encodeConvexValue({ ...row, id }) as Row]
    }),
    patchConvexDocumentByLegacyId: async (name: string, id: string, patch: Row) => write(() => {
      Object.assign(table(name).find((row) => row.id === id)!, encodeConvexValue(patch))
    }),
    deleteConvexDocumentByLegacyId: async (name: string, id: string) => write(() => {
      db.tables[name] = table(name).filter((row) => row.id !== id)
    }),
  }
})

import { DELETE, PUT } from './[id]/route'
import { GET, POST } from './route'

const chair = { create_asset: true, asset_name: 'Sillón', asset_useful_life_years: 5 }
const GLOVES = 'aaaaaaaa-0000-4000-8000-000000000001'
const RESIN = 'aaaaaaaa-0000-4000-8000-000000000002'
const box = { related_supply_id: GLOVES, quantity: 1 }
const PURCHASE = '11111111-1111-4111-8111-111111111111'
const save = (purchase: Row) => POST(new NextRequest('http://localhost/api/expenses', {
  method: 'POST',
  body: JSON.stringify({ id: PURCHASE, expense_date: '2026-12-10', category: 'Otros', amount_cents: 500000, ...purchase }),
}))
const correct = (id: string, changes: Row) =>
  PUT(new NextRequest(`http://localhost/api/expenses/${id}`, { method: 'PUT', body: JSON.stringify(changes) }))
const erase = (id: string) => DELETE(new NextRequest(`http://localhost/api/expenses/${id}`, { method: 'DELETE' }))
const reset = (failAt = -1) => {
  Object.assign(db, { writes: 0, failAt, tables: {
    categories: [{ id: '00000000-0000-4000-8000-000000000000', entity_type: 'expense', name: 'otros', display_name: 'Otros', is_system: true, is_active: true }],
    supplies: [
      { id: GLOVES, clinic_id: 'a', portions: 100, stock_quantity: 40 },
      { id: RESIN, clinic_id: 'a', portions: 20, stock_quantity: 40 },
    ],
  } })
}
const stored = () => ({
  expenses: table('expenses').map((row) => [row.auto_processed, row.related_asset_id === table('assets')[0]?.id]),
  assets: table('assets').length,
  stock: table('supplies')[0].stock_quantity,
})

beforeEach(() => reset())

describe('a purchase that the server left halfway and the person saves again', () => {
  it.each([
    ['a box of a supply', box, { assets: 0, stock: 140 }],
    ['an asset', chair, { assets: 1, stock: 40 }],
    ['both', { ...box, ...chair }, { assets: 1, stock: 140 }],
  ])('stores %s complete and only once', async (_name, purchase, expected) => {
    await save(purchase)
    const writes = db.writes
    const whole = { expenses: [[true, true]], ...expected }
    expect(stored()).toEqual(whole)

    for (let failAt = 0; failAt < writes; failAt += 1) {
      reset(failAt)
      expect((await save(purchase)).status).toBe(500)
      expect((await save(purchase)).ok).toBe(true)
      expect({ failAt, ...stored() }).toEqual({ failAt, ...whole })
    }
  })

  it('stores it once when the second tap arrives while the first one is still running', async () => {
    await Promise.all([save({ ...box, ...chair }), save({ ...box, ...chair })])
    expect(stored()).toEqual({ expenses: [[true, true]], assets: 1, stock: 140 })
  })
})

it('does not store half a purchase nor say that everything went well', async () => {
  for (const half of [{ create_asset: true }, { related_supply_id: GLOVES }, { is_recurring: true }]) {
    expect((await save(half)).status).toBe(400)
  }
  expect(stored()).toEqual({ expenses: [], assets: 0, stock: 40 })
})

it('takes back the portions that a purchase added, although the supply comes in another box since', async () => {
  await save({ ...box, quantity: 3 })
  expect(stored().stock).toBe(340)
  table('supplies')[0].portions = 200
  await correct(PURCHASE, { quantity: 2 })
  expect(stored().stock).toBe(240)
  await erase(PURCHASE)
  expect(stored().stock).toBe(40)
})

const undone: Array<[string, Row, Row]> = [
  ['fewer boxes', { quantity: 1 }, { quantity: 2 }],
  ['another supply', { related_supply_id: RESIN }, { related_supply_id: GLOVES }],
  ['no supply', { related_supply_id: null, quantity: null }, { ...box, quantity: 2 }],
]

describe.each(undone)('somebody writes %s by mistake and undoes it', (_name, wrong, right) => {
  const undo = async () => {
    await correct(PURCHASE, wrong)
    await correct(PURCHASE, right)
    return [GLOVES, RESIN].map((supply) => table('supplies').find(({ id }) => id === supply)!.stock_quantity)
  }

  it('leaves the stock as it was after using a part', async () => {
    await save({ ...box, quantity: 2 })
    table('supplies')[0].stock_quantity = 5
    expect(await undo()).toEqual([5, 40])
  })

  it('leaves the stock as it was although the supply comes in another box since', async () => {
    await save({ ...box, quantity: 2 })
    table('supplies')[0].portions = 200
    expect(await undo()).toEqual([240, 40])
  })
})

describe('the months that a deleted recurring expense left', () => {
  const month = (id: string, expense_date: string) => ({
    id, expense_date, clinic_id: 'a', category: 'Otros', amount_cents: 59900, is_recurring: false,
    parent_expense_id: 'template', auto_processed: false, ...box,
  })
  const list = async () => (await (await GET(new NextRequest('http://localhost/api/expenses'))).json()).data as Row[]

  beforeEach(() => {
    db.tables.expenses = [month('november', '2026-11-15'), month('december', '2026-12-15')]
  })

  it('say that nobody repeats them now', async () => {
    expect((await list()).map(({ parent_deleted }) => parent_deleted)).toEqual([true, true])
    table('expenses').push({ ...month('template', '2026-10-15'), parent_expense_id: null, is_recurring: true })
    expect((await list()).some(({ parent_deleted }) => parent_deleted)).toBe(false)
  })

  it('do not repeat twice while the recurring expense is still there', async () => {
    table('expenses').push({ ...month('template', '2026-10-15'), parent_expense_id: null, is_recurring: true })
    await correct('november', { is_recurring: true, recurrence_interval: 'monthly', recurrence_day: 15 })
    expect(table('expenses').find(({ id }) => id === 'november')?.parent_expense_id).toBe('template')
  })

  const monthly = { is_recurring: true, recurrence_interval: 'monthly', recurrence_day: 15 }
  const november = () => table('expenses').find(({ id }) => id === 'november')

  it('can repeat by themselves, after the months there already are, and never touch the stock', async () => {
    await correct('november', monthly)
    expect(november()).toMatchObject({ is_recurring: true, parent_expense_id: null, next_recurrence_date: '2027-01-15' })
    await erase('november')
    expect(stored().stock).toBe(40)
  })

  it('stay together: only one of them repeats, and it remembers the others', async () => {
    await correct('november', monthly)
    expect((await list()).map(({ id, parent_expense_id, parent_deleted }) => [id, parent_expense_id, parent_deleted]))
      .toEqual([['december', 'november', false], ['november', null, false]])

    await correct('november', { is_recurring: false })
    await correct('november', monthly)
    expect(november()?.next_recurrence_date).toBe('2027-01-15')
  })

  it('stay together also when the server stops halfway and the person saves again', async () => {
    db.failAt = db.writes + 1
    expect((await correct('november', monthly)).status).toBe(500)
    await correct('november', monthly)
    expect(november()?.next_recurrence_date).toBe('2027-01-15')
    expect(table('expenses').find(({ id }) => id === 'december')?.parent_expense_id).toBe('november')
  })
})
