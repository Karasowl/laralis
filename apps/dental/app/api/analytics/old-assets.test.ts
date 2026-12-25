// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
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
vi.mock('@/lib/convex/server', () => ({
  listConvexDocumentsByClinic: async (table: string) => tables[table] ?? [],
  listConvexTable: async (table: string) => tables[table] ?? [],
}))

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

describe('the profit of a month that goes halfway', () => {
  beforeEach(() => vi.useFakeTimers({ now: new Date('2026-12-11T05:00:00Z') }))
  afterEach(() => vi.useRealTimers())

  it('does not carry the rent of the days to come', async () => {
    tables.fixed_costs = [{ amount_cents: 3_100_000 }]
    tables.assets = [{ purchase_price_cents: 18_600_000, depreciation_months: 60, purchase_date: '2026-12-02' }]
    tables.treatments = [{ status: 'completed', treatment_date: '2026-12-05', price_cents: 1_500_000, amount_paid_cents: 1_500_000 }]
    tables.expenses = [{ expense_date: '2026-11-02', amount_cents: 100 }]
    // 10 December, 23:00 in Mexico City: $1,000 of rent a day, and $100 of equipment since the 2nd
    const december = await read(profitAnalysis, '&start_date=2026-12-01&end_date=2026-12-31')
    expect(december.costs).toMatchObject({ configured_fixed_cents: 1_000_000, depreciation_cents: 90_000 })
    expect(december.profits.theoretical_profit_cents).toBe(410_000)

    const november = await read(profitAnalysis, '&start_date=2026-11-01&end_date=2026-11-30')
    expect(november.costs.configured_fixed_cents).toBe(3_100_000)
  })
})

it('leaves a past month with the rent that it had', async () => {
  vi.useFakeTimers({ now: new Date('2026-12-24T18:00:00Z') })
  tables.assets = []
  tables.expenses = [{ expense_date: '2026-10-02', amount_cents: 100 }]
  tables.fixed_costs = [{
    amount_cents: 1_200_000, effective_from: '2026-12', previous_amounts: [{ from: null, amount_cents: 1_000_000 }],
  }]
  const november = await read(profitAnalysis, '&start_date=2026-11-01&end_date=2026-11-30')
  const december = await read(profitAnalysis, '&start_date=2026-12-01&end_date=2026-12-31')
  vi.useRealTimers()
  expect(november.costs.configured_fixed_cents).toBe(1_000_000)
  // 24 of the 31 days of December
  expect(december.costs.configured_fixed_cents).toBe(Math.round(1_200_000 * (24 / 31)))
})
