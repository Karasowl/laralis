// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

let supplies: Record<string, unknown>[] = []

vi.mock('next/headers', () => ({ cookies: () => ({ get: () => undefined }) }))
vi.mock('@/lib/clinic', () => ({ resolveClinicContext: async () => ({ clinicId: 'a', userId: 'u' }) }))
vi.mock('@/lib/permissions', () => ({ forbiddenIfMissingPermission: async () => null }))
vi.mock('@/lib/data-backend', () => ({ shouldReturnConvexData: () => true }))
vi.mock('@/lib/convex/server', () => ({ listConvexDocumentsByClinic: async () => supplies }))

import { GET } from './route'

const read = async () => (await GET(new NextRequest('http://localhost/api/dashboard/supplies?clinicId=a'))).json()

beforeEach(() => {
  supplies = []
})

describe('GET /api/dashboard/supplies', () => {
  it('values each portion in stock at what it cost, in whole cents', async () => {
    supplies = [
      // $100 for 100 portions, 40 left
      { price_cents: 10_000, portions: 100, stock_quantity: 40, min_stock_alert: 5 },
      // $1,000 for 3 portions, 2 left: $666.67
      { price_cents: 100_000, portions: 3, stock_quantity: 2, min_stock_alert: 1 },
      { price_cents: 5_000, portions: 0, stock_quantity: 50, min_stock_alert: 1 },
    ]
    expect(await read()).toEqual({ total: 3, lowStock: 0, onlyLow: null, inventoryValue: 70_667, trend: 'good', trendValue: 0 })
  })

  it('names the supply when only one is running out', async () => {
    const plenty = { name: 'Guantes', price_cents: 100, portions: 1, stock_quantity: 80 }
    supplies = [plenty, { name: 'Resina', price_cents: 100, portions: 1, stock_quantity: 4 }]
    expect(await read()).toMatchObject({ lowStock: 1, onlyLow: { name: 'Resina', stock: 4 } })
    supplies = [plenty, { name: 'Resina', price_cents: 100, portions: 1, stock_quantity: 0, stock_counted: true }]
    expect(await read()).toMatchObject({ lowStock: 1, onlyLow: { name: 'Resina', stock: 0 } })
  })

  it('uses 10 as the minimum of a supply that has none, and respects a minimum of zero', async () => {
    supplies = [
      { price_cents: 100, portions: 1, stock_quantity: 10 },
      { price_cents: 100, portions: 1, stock_quantity: 11, min_stock_alert: null },
      { price_cents: 100, portions: 1, stock_quantity: 3, min_stock_alert: 0 },
      // Somebody wrote that there is none
      { price_cents: 100, portions: 1, stock_counted: true },
    ]
    expect(await read()).toMatchObject({ total: 4, lowStock: 2, inventoryValue: 2_400, trend: 'warning' })
  })
})
