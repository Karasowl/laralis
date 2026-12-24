// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({ gloves: {} as Record<string, any> }))
vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: {} }))
vi.mock('@/lib/convex/server', () => ({
  getConvexDocumentByLegacyId: async () => ({ ...db.gloves }),
  patchConvexDocumentByLegacyId: async (_table: string, _id: string, patch: object) => { Object.assign(db.gloves, patch) },
}))

import { movePurchasedStock } from './supply-inventory'

const twoBoxes = { related_supply_id: 'gloves', quantity: 2, auto_processed: false }
const stockAfter = async (before: object, after: object | null) => {
  await movePurchasedStock('a', { ...twoBoxes, ...before }, after && { ...twoBoxes, ...before, ...after })
  return db.gloves.stock_quantity
}

beforeEach(() => {
  // There were 5 portions, and 2 boxes of 10 came in
  db.gloves = { id: 'gloves', clinic_id: 'a', portions: 10, stock_quantity: 25 }
})

describe('correcting a purchase', () => {
  it.each([
    ['is of 3 boxes', { quantity: 3 }, 35],
    ['is of 1 box', { quantity: 1 }, 15],
    ['is not of a supply', { related_supply_id: null, quantity: null }, 5],
    ['is deleted', null, 5],
  ])('counts what the app added when the supply was linked while editing, without the mark: %s', async (_name, after, stock) => {
    expect(await stockAfter({}, after)).toBe(stock)
  })

  it('does not take back what the daily job never added', async () => {
    expect(await stockAfter({ parent_expense_id: 'rent' }, null)).toBe(25)
    expect(await stockAfter({ parent_expense_id: 'rent' }, { quantity: 3 })).toBe(55)
  })
})
