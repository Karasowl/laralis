import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/convex/server', () => ({
  listConvexDocumentsByClinic: vi.fn(),
  listConvexTable: vi.fn(),
}))

import { listConvexDocumentsByClinic, listConvexTable } from '@/lib/convex/server'
import { calculateRecipeCostCents, loadTreatmentCosts } from './costs'

describe('calculateRecipeCostCents', () => {
  const supplies = [
    { id: 'gauze', name: 'Gauze', price_cents: 10000, portions: 100 },
    { id: 'resin', name: 'Resin', price_cents: 100000, portions: 3 },
    { id: 'empty', name: 'No portions', price_cents: 5000, portions: 0 },
  ]

  it('adds what each portion costs times the amount used', () => {
    // 5 x $1.00 + 2 x $333.33
    expect(
      calculateRecipeCostCents(
        [
          { supply_id: 'gauze', qty: 5 },
          { supply_id: 'resin', qty: 2 },
        ],
        supplies
      )
    ).toBe(500 + 66667)
  })

  it('leaves out supplies that were deleted or can not be divided', () => {
    expect(
      calculateRecipeCostCents(
        [
          { supply_id: 'gone', qty: 1 },
          { supply_id: 'empty', qty: 1 },
          { supply_id: 'gauze', qty: 0 },
        ],
        supplies
      )
    ).toBe(0)
  })
})

describe('loadTreatmentCosts', () => {
  const load = (assets: object[], time: object = { work_days: 20, hours_per_day: 7, real_pct: 75 }) => {
    const tables: Record<string, object[]> = {
      settings_time: [{ updated_at: '2025-01-01', work_days: 1, hours_per_day: 1, real_pct: 100 }, { updated_at: '2026-01-01', ...time }],
      // $8,190 / (20 x 7 x 60 x 75%) = $1.30
      fixed_costs: [{ amount_cents: 819000 }],
      assets,
      supplies: [{ id: 'gauze', price_cents: 10000, portions: 100 }],
      service_supplies: [{ service_id: 's', supply_id: 'gauze', qty: 5 }, { service_id: 'other', supply_id: 'gauze', qty: 9 }],
    }
    vi.mocked(listConvexDocumentsByClinic).mockImplementation(async (table) => tables[table] as never)
    vi.mocked(listConvexTable).mockImplementation(async (table) => tables[table] as never)
    return loadTreatmentCosts('clinic', 's')
  }

  it('reads the newest schedule and the recipe of the service', async () => {
    expect(await load([])).toEqual({ fixedPerMinuteCents: 130, variableCostCents: 500 })
  })

  // $98,280 in 5 years are $1,638 a month: 26 cents more each minute
  it.each([
    ['as they are saved today', { purchase_price_cents: 9828000, depreciation_months: 60 }],
    ['with the years only', { purchase_price_cents: 9828000, depreciation_years: 5 }],
    ['bought from an old expense', { acquisition_cost_cents: 9828000, useful_life_years: 5 }],
  ])('counts the assets %s', async (_name, asset) => {
    expect((await load([asset])).fixedPerMinuteCents).toBe(156)
  })

  it('charges nothing for equipment without a useful life, as the time screen does', async () => {
    const assets = [{ purchase_price_cents: 3600000, depreciation_months: null }, { purchase_price_cents: 3600000, depreciation_months: 0 }]
    expect((await load(assets)).fixedPerMinuteCents).toBe(130)
  })

  it('reads the hours the way the time screen saves them', async () => {
    const fromTheScreen = { working_days_per_month: 20, hours_per_day: 7, real_hours_percentage: 0.75 }
    expect((await load([], fromTheScreen)).fixedPerMinuteCents).toBe(130)
  })

  it('is zero while the clinic has not set its hours', async () => {
    expect((await load([], { hours_per_day: 7 })).fixedPerMinuteCents).toBe(0)
  })
})
