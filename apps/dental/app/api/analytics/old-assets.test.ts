// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

let tables: Record<string, Record<string, unknown>[]> = {}

vi.mock('next/headers', () => ({ cookies: () => ({ get: () => undefined }) }))
vi.mock('@/lib/clinic', () => ({ resolveClinicContext: async () => ({ clinicId: 'a', userId: 'u' }) }))
vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: {} }))
vi.mock('@/lib/permissions', () => ({ forbiddenIfMissingPermission: async () => null }))
vi.mock('@/lib/middleware/with-permission', () => ({
  withPermission: (_permission: string, handler: (request: NextRequest, context: object) => Promise<Response>) =>
    (request: NextRequest) => handler(request, { clinicId: 'a', userId: 'u', workspaceId: 'w' }),
}))
vi.mock('@/lib/data-backend', () => ({ shouldReturnConvexData: () => true }))
vi.mock('@/lib/convex/server', () => ({ listConvexDocumentsByClinic: async (table: string) => tables[table] ?? [] }))

import { GET as equilibrium } from '../equilibrium/route'
import { GET as costPerMinute } from '../time/cost-per-minute/route'
import { GET as breakEven } from './break-even/route'
import { GET as profitAnalysis } from './profit-analysis/route'

const read = async (GET: (request: NextRequest) => Promise<Response>, query = '') =>
  (await GET(new NextRequest(`http://localhost/api?clinicId=a${query}`))).json()

beforeEach(() => {
  tables = {
    fixed_costs: [{ amount_cents: 1_000_000 }],
    settings_time: [{ work_days: 20, hours_per_day: 8, real_pct: 75 }],
  }
})

// $240,000 in 5 years are $4,000 a month
describe.each([
  ['with its useful life in years', { purchase_price_cents: 24_000_000, depreciation_years: 5 }],
  ['bought from an old expense', { acquisition_cost_cents: 24_000_000, useful_life_years: 5, acquisition_date: '2026-06-16' }],
])('equipment %s', (_name, asset) => {
  beforeEach(() => {
    tables.assets = [{ _id: 'x', id: 'chair', ...asset }]
  })

  it('counts in the break-even point, the cost of a minute and the profit', async () => {
    expect((await read(equilibrium)).data.fixed_costs_cents).toBe(1_400_000)
    expect((await read(breakEven)).fixed_costs_cents).toBe(1_400_000)
    // 14,000 / 7,200 minutes
    expect((await read(costPerMinute)).data).toMatchObject({ monthly_fixed_cents: 1_400_000, per_minute_cents: 194 })
    expect((await read(profitAnalysis)).metadata.monthly_depreciation_cents).toBe(400_000)
  })
})

it('does not charge old equipment before the day it was bought', async () => {
  tables.assets = [{ acquisition_cost_cents: 24_000_000, useful_life_years: 5, acquisition_date: '2026-06-16' }]
  tables.expenses = [{ expense_date: '2026-01-10', amount_cents: 100 }]
  const { costs } = await read(profitAnalysis, '&start_date=2026-06-01&end_date=2026-06-30')
  // 15 of the 30 days of June
  expect(costs.depreciation_cents).toBe(200_000)
})
