import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: {} }))
// The Supplies screen decides which ones have a warning. This one is a zero that it does not warn about
vi.mock('@/app/supplies/components/supply-row', async (original) => {
  const rules = await original<typeof import('@/app/supplies/components/supply-row')>()
  return { ...rules, stockStatus: (supply: { name?: string }) => (supply.name === 'Algodón' ? 'ok' : rules.stockStatus(supply)) }
})

import { comparePeriods, forecastIncome, lowMarkupServices, patientRetention, simulatePrices, suppliesToBuy } from './analysis'

const TODAY = '2026-12-23'
const treatment = (extra: Record<string, unknown>) => ({
  patient_id: 'ana',
  service_id: 's1',
  service_name: 'Limpieza',
  treatment_date: '2026-12-10',
  status: 'completed',
  price_cents: 100_000,
  amount_paid_cents: 100_000,
  is_paid: true,
  ...extra,
})
// None of these is a sale
const noise = [
  treatment({ status: 'cancelled' }),
  treatment({ is_refunded: true }),
  treatment({ status: 'scheduled', treatment_date: '2026-12-29', amount_paid_cents: 0, is_paid: false }),
]
const costs = {
  timeSettings: { work_days: 20, hours_per_day: 8, real_pct: 0.75 },
  fixedCosts: [{ amount_cents: 3_600_000 }],
  assets: [],
  recipes: [],
  supplies: [],
  services: [
    { id: 's1', name: 'Limpieza', est_minutes: 100, price_cents: 100_000 },
    { id: 's2', name: 'Corona', est_minutes: 100, price_cents: 60_000 },
    { id: 's3', name: 'Consulta', est_minutes: 0, price_cents: 40_000 },
  ],
}

describe('simulatePrices', () => {
  const treatments = [treatment({}), treatment({ price_cents: 80_000 }), treatment({ service_id: 's2', price_cents: 60_000 }), ...noise]

  it('applies the change to what was really sold in the last 30 days', () => {
    const result = simulatePrices({ change_type: 'percentage', change_value: 10 }, { ...costs, treatments }, TODAY)
    expect(result.before).toEqual({ total_treatments: 3, total_monthly_revenue_cents: 240_000, services_count: 3 })
    expect(result.after).toEqual({ total_monthly_revenue_cents: 264_000, revenue_change_cents: 24_000, revenue_change_pct: 10 })
    // Costs $500: 100 minutes at $5
    expect(result.simulation_by_service.find((service) => service.service_id === 's1')).toMatchObject({
      treatment_count: 2,
      current_price_cents: 100_000,
      new_price_cents: 110_000,
      total_cost_cents: 50_000,
      new_profit_per_treatment_cents: 60_000,
      current_margin_pct: 100,
      new_margin_pct: 120,
    })
  })

  it('takes fixed amounts in cents, for one service', () => {
    const result = simulatePrices({ change_type: 'fixed', change_value: 5_000, service_id: 's1' }, { ...costs, treatments }, TODAY)
    expect(result.before).toMatchObject({ total_treatments: 2, total_monthly_revenue_cents: 180_000 })
    expect(result.after.total_monthly_revenue_cents).toBe(190_000)
    expect(result.simulation_by_service).toHaveLength(1)
  })

  it('has no percentage to give without sales', () => {
    const { before, after } = simulatePrices({ change_type: 'percentage', change_value: 10 }, { ...costs, treatments: noise }, TODAY)
    expect(before.total_treatments).toBe(0)
    expect(after).toEqual({ total_monthly_revenue_cents: 0, revenue_change_cents: 0, revenue_change_pct: null })
  })
})

describe('forecastIncome', () => {
  it('projects the daily income of the last 90 days, without future appointments', () => {
    const old = treatment({ treatment_date: '2026-09-25', price_cents: 800_000, amount_paid_cents: 800_000 })
    // 900,000 cents in 90 days
    expect(forecastIncome({ days: 30 }, [old, treatment({}), ...noise], TODAY)).toMatchObject({
      history_days: 90, income_cents: 900_000, daily_cents: 10_000, projected_cents: 300_000,
    })
  })

  it('does not dilute the average of a clinic that has just started', () => {
    const recent = treatment({ treatment_date: '2026-12-14' })
    // First treatment 10 days ago, today included
    expect(forecastIncome({ days: 30 }, [recent], TODAY)).toMatchObject({ history_days: 10, daily_cents: 10_000, projected_cents: 300_000 })
  })

  it('compares the last 30 days with the 30 before', () => {
    const previous = treatment({ treatment_date: '2026-11-20', price_cents: 50_000, amount_paid_cents: 50_000 })
    expect(forecastIncome({ days: 7 }, [previous, treatment({})], TODAY)).toMatchObject({ last_30_cents: 100_000, previous_30_cents: 50_000, change_pct: 100 })
  })

  it('has nothing to project without income', () => {
    expect(forecastIncome({ days: 30 }, noise, TODAY)).toMatchObject({ income_cents: 0, projected_cents: 0, change_pct: 0 })
  })
})

describe('lowMarkupServices', () => {
  it('measures the profit over the whole cost and suggests the price that reaches the minimum', () => {
    // Limpieza and Corona cost 500 each (100 min x 5.00)
    const result = lowMarkupServices({ min_margin_pct: 30 }, costs)
    expect(result.low).toEqual([
      { name: 'Corona', price_cents: 60_000, cost_cents: 50_000, markup_pct: 20, suggested_price_cents: 65_000 },
    ])
    expect(result.without_cost).toEqual(['Consulta'])
  })

  it('accepts 0 as the minimum', () => {
    expect(lowMarkupServices({ min_margin_pct: 0 }, costs).low).toEqual([])
    expect(lowMarkupServices({ min_margin_pct: 0 }, costs).min_pct).toBe(0)
  })
})

describe('patientRetention', () => {
  it('counts visits that happened, by day', () => {
    const treatments = [
      treatment({ patient_id: 'ana', treatment_date: '2026-10-01' }),
      treatment({ patient_id: 'ana', treatment_date: '2026-12-01' }),
      treatment({ patient_id: 'ana', treatment_date: '2026-12-01' }),
      treatment({ patient_id: 'beto', treatment_date: '2026-12-02' }),
      treatment({ patient_id: 'beto', treatment_date: '2025-01-01' }),
      treatment({ patient_id: 'carla', status: 'cancelled' }),
      treatment({ patient_id: 'fabio', status: 'scheduled', treatment_date: '2026-12-29' }),
    ]
    expect(patientRetention({ period_days: 90 }, { patients: [{ id: 'ana' }, { id: 'beto' }, { id: 'carla' }, { id: 'fabio' }], treatments }, TODAY)).toEqual({
      from: '2026-09-25', to: TODAY, total: 4, attended: 2, attended_pct: 50, new: 1, returning: 1, returning_pct: 50,
      one_visit: 1, two_or_three: 1, four_or_more: 0,
    })
  })

  it('works with no patients', () => {
    expect(patientRetention({}, { patients: [], treatments: [] }, TODAY)).toMatchObject({ total: 0, attended: 0, attended_pct: null, returning_pct: null })
  })
})

describe('suppliesToBuy', () => {
  const rows = {
    supplies: [
      { id: 'a', name: 'Anestesia', stock_quantity: 10, min_stock_alert: 5 },
      { id: 'b', name: 'Guantes', stock_quantity: 0, min_stock_alert: 5, stock_counted: true },
      { id: 'c', name: 'Cemento', stock_quantity: 4, min_stock_alert: 5 },
      { id: 'd', name: 'Sutura', stock_quantity: 500, min_stock_alert: 5 },
    ],
    recipes: [{ service_id: 's1', supply_id: 'a', qty: 5 }, { service_id: 'other-clinic', supply_id: 'a', qty: 99 }],
    treatments: [treatment({}), treatment({}), treatment({}), ...noise],
  }

  it('uses what the completed treatments of the last 30 days consumed, refunded ones too', () => {
    const result = suppliesToBuy({ days_ahead: 30 }, rows, TODAY)
    // Anestesia: 4 treatments x 5 portions = 20 in 30 days, 10 left -> 15 days
    expect(result.items).toEqual([
      { name: 'Guantes', stock: 0, used: 0, days_left: null, status: 'out', to_buy: 5 },
      { name: 'Cemento', stock: 4, used: 0, days_left: null, status: 'low', to_buy: 1 },
      { name: 'Anestesia', stock: 10, used: 20, days_left: 15, status: 'running_out', to_buy: 10 },
    ])
    expect(result.total).toBe(4)
  })

  it('does not ask to buy what the Supplies screen gives no warning about', () => {
    const supplies = [{ id: 'a', name: 'Algodón', stock_quantity: 0, min_stock_alert: 5 }]
    expect(suppliesToBuy({}, { ...rows, supplies }, TODAY)).toMatchObject({ total: 1, items: [] })
  })
})

describe('comparePeriods', () => {
  it('compares both periods with the same definitions as the panel, whole days included', () => {
    const treatments = [
      treatment({ treatment_date: '2026-11-30', patient_id: 'beto' }),
      treatment({ treatment_date: '2026-12-31', patient_id: 'luz' }),
      treatment({ treatment_date: '2026-12-01', patient_id: 'beto', amount_paid_cents: 50_000, is_paid: false }),
      ...noise.map((row) => ({ ...row, patient_id: 'zoe' })),
    ]
    const expenses = [{ expense_date: '2026-12-31', amount_cents: 30_000 }]
    const result = comparePeriods(
      { period1_start: '2026-11-01', period1_end: '2026-11-30', period2_start: '2026-12-01', period2_end: '2026-12-31' },
      { treatments, expenses },
      '2026-12-31'
    )
    expect(result.metrics).toEqual([
      { metric: 'income', before: 100_000, after: 150_000, change_pct: 50 },
      { metric: 'expenses', before: 0, after: 30_000, change_pct: null },
      { metric: 'profit', before: 100_000, after: 120_000, change_pct: 20 },
      { metric: 'treatments', before: 1, after: 3, change_pct: 200 },
      { metric: 'patients_attended', before: 1, after: 3, change_pct: 200 },
      { metric: 'patients_new', before: 1, after: 2, change_pct: 100 },
    ])
  })

  it('takes away the lab and the specialists that nobody wrote down, and says how much', () => {
    const line = { supply_id: 'endo', service_id: 's1', patient_id: 'ana', name: 'Endodoncia', expected_cents: 40_000, missing_cents: 40_000 }
    const { metrics } = comparePeriods(
      { period1_start: '2026-11-01', period1_end: '2026-11-30', period2_start: '2026-12-01', period2_end: '2026-12-31' },
      {
        treatments: [treatment({ treatment_date: '2026-11-10' }), treatment({ treatment_date: '2026-12-10' })],
        expenses: [],
        outside: [{ ...line, treatment_id: 't2', date: '2026-12-10', is_charged: true }, { ...line, treatment_id: 't3', date: '2026-12-11', is_charged: false }],
      },
      '2026-12-31'
    )
    expect(metrics.slice(0, 4)).toEqual([
      { metric: 'income', before: 100_000, after: 100_000, change_pct: 0 },
      { metric: 'expenses', before: 0, after: 0, change_pct: 0 },
      { metric: 'unrecorded_outside', before: 0, after: 40_000, change_pct: null },
      { metric: 'profit', before: 100_000, after: 60_000, change_pct: -40 },
    ])
  })

  it('compares a month that is not over with the same days, like the panel', () => {
    const treatments = [
      treatment({ treatment_date: '2026-11-10' }),
      treatment({ treatment_date: '2026-11-28' }),
      treatment({ treatment_date: '2026-12-05' }),
      treatment({ treatment_date: '2026-12-20' }),
    ]
    const [november, december] = [{ from: '2026-11-01', to: '2026-11-30' }, { from: '2026-12-01', to: '2026-12-31' }]
    const compare = (one: typeof november, two: typeof november) => comparePeriods(
      { period1_start: one.from, period1_end: one.to, period2_start: two.from, period2_end: two.to, metrics: ['revenue'] },
      { treatments, expenses: [] },
      TODAY
    )
    // On the 23rd, the $1,000 of 28 November have no match yet
    expect(compare(november, december)).toMatchObject({
      first: { from: '2026-11-01', to: '2026-11-23' },
      second: { from: '2026-12-01', to: '2026-12-23' },
      metrics: [{ before: 100_000, after: 200_000, change_pct: 100 }],
    })
    expect(compare(december, november)).toMatchObject({ first: { to: '2026-12-23' }, second: { to: '2026-11-23' } })
    // Two months that are over stay whole
    expect(compare({ from: '2026-10-01', to: '2026-10-31' }, november)).toMatchObject({ first: { to: '2026-10-31' }, second: { to: '2026-11-30' } })
  })

  it('keeps only the metrics asked for', () => {
    const result = comparePeriods(
      { period1_start: '2026-11-01', period1_end: '2026-11-30', period2_start: '2026-12-01', period2_end: '2026-12-31', metrics: ['treatments'] },
      { treatments: [], expenses: [] },
      '2026-12-31'
    )
    expect(result.metrics.map((row) => row.metric)).toEqual(['treatments'])
  })
})
