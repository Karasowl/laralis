import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: {} }))

import { breakEven } from './break-even'
import { capacityIn } from './capacity'
import { lastDays, monthRange, periodTotals, previousMonth, treatmentCost } from './period-totals'
import { fixedCostPerMinute, monthlyFixedCosts, serviceCosts } from './service-costs'

const DECEMBER = { from: '2026-12-01', to: '2026-12-31' }
const YEAR_END = '2026-12-31'

const treatment = (extra: Record<string, unknown>) => ({
  id: 't',
  patient_id: 'p',
  service_id: 's',
  service_name: 'Resina',
  treatment_date: '2026-12-05',
  status: 'completed',
  price_cents: 100_000,
  amount_paid_cents: 100_000,
  is_paid: true,
  minutes: 30,
  fixed_cost_per_minute_cents: 500,
  variable_cost_cents: 5_000,
  ...extra,
})

// One of each case that used to add to the income
const december = [
  treatment({ id: 'paid', patient_id: 'ana' }),
  treatment({ id: 'first-day', patient_id: 'hugo', treatment_date: '2026-12-01' }),
  treatment({ id: 'last-day', patient_id: 'luz', treatment_date: '2026-12-31' }),
  treatment({ id: 'partial', patient_id: 'elena', amount_paid_cents: 40_000, is_paid: false }),
  treatment({ id: 'unpaid', patient_id: 'gaby', amount_paid_cents: 0, is_paid: false }),
  treatment({ id: 'cancelled', patient_id: 'carla', status: 'cancelled', amount_paid_cents: 0 }),
  treatment({ id: 'refunded', patient_id: 'diego', is_refunded: true }),
  treatment({ id: 'future', patient_id: 'fabio', status: 'scheduled', treatment_date: '2026-12-29', amount_paid_cents: 0, is_paid: false }),
  treatment({ id: 'november', patient_id: 'ana', treatment_date: '2026-11-30' }),
]
const expenses = [
  { expense_date: '2026-12-01', category: 'Servicios', amount_cents: 9_000 },
  { expense_date: '2026-12-31', category: 'Insumos', amount_cents: 35_050 },
  { expense_date: '2026-12-10', category: 'Servicios', amount_cents: 1_000 },
  { expense_date: '2026-11-30', category: 'Servicios', amount_cents: 99_999 },
]

describe('periodTotals', () => {
  const totals = periodTotals({ treatments: december, expenses }, DECEMBER, YEAR_END)

  it('counts as income only what was paid for completed, non refunded treatments', () => {
    expect(totals.income_cents).toBe(340_000)
    expect(totals.billed_cents).toBe(500_000)
    expect(totals.uncollected_cents).toBe(160_000)
  })

  it('has the gross profit of the panel: billed minus the materials, refunded ones included', () => {
    expect(totals.materials_cents).toBe(30_000)
    expect(totals.gross_profit_cents).toBe(470_000)
  })

  it('separates completed, pending, cancelled and refunded appointments', () => {
    expect(totals.treatments).toEqual({ total: 7, completed: 6, pending: 1, cancelled: 1, refunded: 1 })
  })

  it('counts patients like the panel', () => {
    // Attended: distinct patients with a completed treatment. New: the first one is in the range.
    // Ana came in November, and Fabio only has an appointment
    expect(totals.patients).toEqual({ attended: 6, new: 5 })
  })

  it('does not count someone as new before the day of their first treatment', () => {
    // Luz comes on the 31st
    expect(periodTotals({ treatments: december }, DECEMBER, '2026-12-23').patients.new).toBe(4)
  })

  it('includes the first and the last day of the range, and nothing outside', () => {
    expect(totals.expenses_cents).toBe(45_050)
    expect(totals.expenses_count).toBe(3)
    expect(totals.expenses_by_category).toEqual([
      { category: 'Insumos', amount_cents: 35_050 },
      { category: 'Servicios', amount_cents: 10_000 },
    ])
  })

  it('takes the profit from the income and the recorded expenses', () => {
    expect(totals.profit_cents).toBe(294_950)
    expect(totals.profit_margin_pct).toBe(86.75)
  })

  it('ranks services by the profit they left, with the cost saved in each treatment', () => {
    // 5 treatments of 1,000. Each one cost 30 x 5 + 50 = 200, and so did the refunded one, which left no money
    expect(totals.services).toEqual([
      { service_id: 's', service_name: 'Resina', count: 5, billed_cents: 500_000, cost_cents: 120_000, profit_cents: 380_000 },
    ])
  })

  it('reads the cost of a treatment with any of the names its columns had', () => {
    const imported = treatment({ minutes: undefined, duration_minutes: 60 })
    const recent = treatment({ fixed_cost_per_minute_cents: undefined, fixed_per_minute_cents: 500 })
    expect([treatmentCost(imported), treatmentCost(recent)]).toEqual([35_000, 20_000])
  })

  it('has no margin to report without income', () => {
    const empty = periodTotals({ treatments: [], expenses }, DECEMBER, YEAR_END)
    expect(empty).toMatchObject({ income_cents: 0, profit_cents: -45_050, profit_margin_pct: null })
  })

  it('leaves out what comes from data the person cannot see', () => {
    const noExpenses = periodTotals({ treatments: december }, DECEMBER, YEAR_END)
    expect(noExpenses.income_cents).toBe(340_000)
    expect(noExpenses).not.toHaveProperty('expenses_cents')
    expect(noExpenses).not.toHaveProperty('profit_cents')
  })
})

describe('date ranges', () => {
  it('uses whole calendar months', () => {
    expect(monthRange('2026-12-23')).toEqual(DECEMBER)
    expect(monthRange('2028-02-10')).toEqual({ from: '2028-02-01', to: '2028-02-29' })
    expect(previousMonth('2026-12-23')).toEqual({ from: '2026-11-01', to: '2026-11-30' })
    expect(previousMonth('2026-01-31')).toEqual({ from: '2025-12-01', to: '2025-12-31' })
  })

  it('counts today as one of the last 30 days', () => {
    expect(lastDays('2026-12-23', 30)).toEqual({ from: '2026-11-24', to: '2026-12-23' })
  })
})

describe('service costs', () => {
  const costs = {
    timeSettings: { work_days: 20, hours_per_day: 8, real_pct: 0.75 },
    fixedCosts: [{ amount_cents: 3_000_000 }],
    assets: [{ purchase_price_cents: 14_400_000, depreciation_months: 24 }, { purchase_price_cents: 500, depreciation_months: 0 }],
  }

  it('adds the depreciation to the fixed cost of a minute', () => {
    // (30,000 + 6,000) / (20 x 8 x 60 x 75% = 7,200 minutes) = 5.00
    expect(fixedCostPerMinute(costs)).toBe(500)
  })

  it('counts the equipment that has its price and its useful life under other names', () => {
    const assets = [
      { acquisition_cost_cents: 24_000_000, useful_life_years: 5 },
      { purchase_price_cents: 24_000_000, depreciation_years: 5 },
    ]
    expect(monthlyFixedCosts({ fixedCosts: [], assets }).depreciation_cents).toBe(800_000)
  })

  it('reads the productivity saved as a percentage or as a fraction', () => {
    expect(fixedCostPerMinute({ ...costs, timeSettings: { ...costs.timeSettings, real_pct: 75 } })).toBe(500)
  })

  it('has no cost per minute until the schedule is configured', () => {
    expect(fixedCostPerMinute({ ...costs, timeSettings: null })).toBe(0)
  })

  it('gives each service the cost, markup and margin that the Services screen shows', () => {
    const [service] = serviceCosts({
      ...costs,
      services: [{ id: 's', name: 'Resina', est_minutes: 60, price_cents: 90_000, original_price_cents: 100_000, discount_type: 'percentage', discount_value: 10 }],
      recipes: [{ service_id: 's', supply_id: 'a', qty: 3 }, { service_id: 'other', supply_id: 'a', qty: 9 }],
      supplies: [{ id: 'a', price_cents: 50_000, portions: 10 }],
    })
    expect(service).toMatchObject({
      fixed_cost_cents: 30_000,
      variable_cost_cents: 15_000,
      total_cost_cents: 45_000,
      profit_cents: 45_000,
      markup_pct: 100,
      margin_on_price_pct: 50,
      supplies_count: 1,
      has_price: true,
    })
  })

  it('has no markup without a cost, and no margin without a price', () => {
    const [service] = serviceCosts({
      timeSettings: null, fixedCosts: [], assets: [], recipes: [], supplies: [],
      services: [{ id: 's', name: 'Consulta', est_minutes: 30, price_cents: 0 }],
    })
    expect(service).toMatchObject({ total_cost_cents: 0, markup_pct: null, margin_on_price_pct: null, has_price: false })
  })
})

describe('capacityIn', () => {
  const manual = { monday: true, tuesday: true, wednesday: true, thursday: true, friday: true, saturday: true, sunday: false }
  const old = { work_days: 18, hours_per_day: 8, real_pct: 0.8, working_days_config: { manual, detected: null, useHistorical: true } }

  it('uses the days per month while nobody chose the week', () => {
    const whole = [treatment({ treatment_date: '2026-12-01' }), treatment({ treatment_date: YEAR_END })]
    // 8 hours at 80% are 384 productive minutes
    expect(capacityIn(DECEMBER, whole, old, YEAR_END)?.available_minutes).toBe(18 * 384)
    expect(capacityIn(DECEMBER, whole, { ...old, working_days_per_month: 18 }, YEAR_END)?.available_minutes).toBe(27 * 384)
  })

  it('does not count as free time the days that have not come', () => {
    const rows = [treatment({ minutes: null, duration_minutes: 480, treatment_date: '2026-12-01' }), treatment({ minutes: 480, treatment_date: '2026-12-02' })]
    // Monday to Saturday: the 1st, the 2nd and the 3rd, while the 4th has no treatment yet
    expect(capacityIn(DECEMBER, rows, { ...old, working_days_per_month: 18 }, '2026-12-04'))
      .toMatchObject({ used_minutes: 960, available_minutes: 3 * 384, used_pct: 83.33, work_days: 3 })
  })
})

describe('breakEven', () => {
  const fixed = {
    fixedCosts: [{ amount_cents: 900_000 }],
    assets: [{ purchase_price_cents: 1_200_000, depreciation_months: 12 }],
  }

  it('uses the materials of the completed treatments of the last 90 days', () => {
    const result = breakEven({
      ...fixed,
      treatments: [
        treatment({ price_cents: 100_000, variable_cost_cents: 15_000, treatment_date: '2026-09-25' }),
        // Its materials were used, and the money went back
        treatment({ price_cents: 100_000, variable_cost_cents: 5_000, is_refunded: true }),
        treatment({ price_cents: 100_000, variable_cost_cents: 0, treatment_date: '2026-09-24' }),
        treatment({ price_cents: 100_000, variable_cost_cents: 90_000, status: 'cancelled' }),
      ],
    }, '2026-12-23')
    // 10,000 of fixed costs / (1 - 20%) = 12,500
    expect(result).toMatchObject({
      fixed_total_cents: 1_000_000,
      variable_cost_pct: 20,
      variable_cost_source: 'last_90_days',
      revenue_needed_cents: 1_250_000,
      average_treatment_cents: 100_000,
      treatments_needed: 13,
      treatments_used: 2,
    })
  })

  it('assumes 35% of materials without treatments, like the break-even screen', () => {
    const result = breakEven({ ...fixed, treatments: [] }, '2026-12-23')
    expect(result).toMatchObject({ variable_cost_pct: 35, variable_cost_source: 'assumed', revenue_needed_cents: 1_538_462, treatments_needed: null })
  })

  it('cannot break even when the materials cost as much as the price', () => {
    const result = breakEven({
      ...fixed,
      treatments: [treatment({ price_cents: 100, variable_cost_cents: 500 })],
    }, '2026-12-23')
    expect(result.revenue_needed_cents).toBeNull()
  })
})
