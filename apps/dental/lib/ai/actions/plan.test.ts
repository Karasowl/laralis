import { describe, expect, it } from 'vitest'
import { normalizeTimeSettingsRecord } from '@/app/api/settings/time/time-settings-record'
import { buildBreakEven } from '@/components/dashboard/panel/break-even'
import { ActionError, planBulkPrices, planExpense, planMargin, planPrice, planTime, sameChanges, type PriceRows } from './plan'

const SERVICE = '11111111-1111-4111-8111-111111111111'
const PROMO = '22222222-2222-4222-8222-222222222222'
const FIXED = '33333333-3333-4333-8333-333333333333'

// 36,000 a month / 7,200 minutes = 5.00 per minute
const costs = {
  timeSettings: { id: 'time', work_days: 20, hours_per_day: 8, real_pct: 0.75 },
  fixedCosts: [{ amount_cents: 3_600_000 }],
  assets: [],
}
const rows: PriceRows = {
  ...costs,
  recipes: [{ service_id: SERVICE, supply_id: 'a', qty: 1 }],
  supplies: [{ id: 'a', price_cents: 5_000, portions: 1 }],
  services: [
    { id: SERVICE, name: 'Limpieza', category: 'preventivo', est_minutes: 30, price_cents: 50_000, original_price_cents: 50_000, margin_pct: 150 },
    { id: PROMO, name: 'Blanqueamiento', category: 'Estético', est_minutes: 60, price_cents: 270_000, original_price_cents: 300_000, discount_type: 'percentage', discount_value: 10, discount_reason: 'Promo' },
    { id: FIXED, name: 'Férula', category: 'Estético', est_minutes: 0, price_cents: 130_000, original_price_cents: 150_000, discount_type: 'fixed', discount_value: 200 },
  ],
}
const code = (run: () => unknown) => {
  try {
    run()
  } catch (error) {
    return (error as ActionError).code
  }
  return 'no error'
}

describe('planPrice', () => {
  it('saves the price before discount too, so the Services screen does not bring the old one back', () => {
    const plan = planPrice({ service_id: SERVICE, new_price_cents: 60_000 }, rows)
    expect(plan.writes).toEqual([
      expect.objectContaining({
        table: 'services',
        id: SERVICE,
        patch: {
          price_cents: 60_000,
          original_price_cents: 60_000,
          final_price_with_discount_cents: 60_000,
          discount_type: 'none',
          discount_value: 0,
          discount_reason: null,
          // Cost: 30 min x 5 + 50 of materials = 200. 600 is 200% over it
          margin_pct: 200,
        },
      }),
    ])
    expect(plan.preview).toEqual({
      subject: 'Limpieza',
      changes: [
        { field: 'price', before: { kind: 'money', cents: 50_000 }, after: { kind: 'money', cents: 60_000 } },
        { field: 'markup', before: { kind: 'percent', value: 150 }, after: { kind: 'percent', value: 200 }, effect: true },
      ],
    })
  })

  it('says that the promotion ends when the service had a discount', () => {
    const plan = planPrice({ service_id: PROMO, new_price_cents: 350_000 }, rows)
    expect(plan.preview.changes.slice(0, 2)).toEqual([
      { field: 'price', before: { kind: 'money', cents: 270_000 }, after: { kind: 'money', cents: 350_000 } },
      { field: 'discount', before: { kind: 'discount', type: 'percentage', value: 10 }, after: { kind: 'discount', type: 'none', value: 0 } },
    ])
    expect(plan.writes[0].patch).toMatchObject({ price_cents: 350_000, original_price_cents: 350_000, discount_type: 'none' })
  })

  it('shows the loss of a price below the cost, and saves the lowest percentage that the form takes', () => {
    const plan = planPrice({ service_id: SERVICE, new_price_cents: 16_000 }, rows)
    expect(plan.preview.changes).toContainEqual(expect.objectContaining({ field: 'markup', after: { kind: 'percent', value: -20 } }))
    expect(plan.writes[0].patch).toMatchObject({ price_cents: 16_000, margin_pct: 0 })
  })

  it('can undo the write with the values that were there', () => {
    expect(planPrice({ service_id: PROMO, new_price_cents: 350_000 }, rows).writes[0].undo).toMatchObject({
      price_cents: 270_000,
      original_price_cents: 300_000,
      discount_type: 'percentage',
      discount_value: 10,
      discount_reason: 'Promo',
    })
  })

  it('rejects services of another clinic, impossible prices and prices that change nothing', () => {
    expect(code(() => planPrice({ service_id: 'other', new_price_cents: 100 }, rows))).toBe('SERVICE_NOT_FOUND')
    expect(code(() => planPrice({ service_id: SERVICE, new_price_cents: 0 }, rows))).toBe('INVALID_PRICE')
    expect(code(() => planPrice({ service_id: SERVICE, new_price_cents: 9_999_999_999 }, rows))).toBe('INVALID_PRICE')
    expect(code(() => planPrice({ service_id: SERVICE, new_price_cents: 50_000 }, rows))).toBe('NO_CHANGES')
  })
})

describe('planMargin', () => {
  it('puts the percentage over the whole cost, time and materials', () => {
    const plan = planMargin({ service_id: SERVICE, target_margin_pct: 80 }, rows)
    // Cost 200 -> 360
    expect(plan.writes[0].patch).toMatchObject({ price_cents: 36_000, original_price_cents: 36_000, margin_pct: 80 })
    expect(plan.preview.changes).toEqual([
      { field: 'markup', before: { kind: 'percent', value: 150 }, after: { kind: 'percent', value: 80 } },
      { field: 'price', before: { kind: 'money', cents: 50_000 }, after: { kind: 'money', cents: 36_000 } },
      { field: 'cost', after: { kind: 'money', cents: 20_000 }, effect: true },
    ])
  })

  it('needs a cost', () => {
    expect(code(() => planMargin({ service_id: FIXED, target_margin_pct: 80 }, rows))).toBe('NO_COST')
  })
})

describe('planBulkPrices', () => {
  it('raises what the patient pays and keeps the promotions', () => {
    const plan = planBulkPrices({ change_type: 'percentage', change_value: 10 }, rows)
    expect(plan.preview.changes).toEqual([
      { field: 'price', label: 'Limpieza', before: { kind: 'money', cents: 50_000 }, after: { kind: 'money', cents: 55_000 } },
      { field: 'price', label: 'Blanqueamiento', before: { kind: 'money', cents: 270_000 }, after: { kind: 'money', cents: 297_000 } },
      { field: 'price', label: 'Férula', before: { kind: 'money', cents: 130_000 }, after: { kind: 'money', cents: 143_000 } },
      { field: 'markup', after: { kind: 'note', key: 'followsPrice' }, effect: true },
    ])
    expect(plan.writes.map((write) => write.patch)).toEqual([
      expect.objectContaining({ price_cents: 55_000, original_price_cents: 55_000 }),
      // 3,300 minus 10% is 2,970
      expect.objectContaining({ price_cents: 297_000, original_price_cents: 330_000 }),
      // 1,630 minus 200 is 1,430
      expect.objectContaining({ price_cents: 143_000, original_price_cents: 163_000 }),
    ])
    expect(plan.writes[1].patch).not.toHaveProperty('discount_type')
  })

  it('takes fixed amounts in cents and limits the change to a category or a list', () => {
    const byCategory = planBulkPrices({ change_type: 'fixed', change_value: -5_000, category: 'estetico' }, rows)
    expect(byCategory.writes.map((write) => write.id)).toEqual([PROMO, FIXED])
    expect(byCategory.writes[0].patch).toMatchObject({ price_cents: 265_000 })
    const byId = planBulkPrices({ change_type: 'fixed', change_value: 100, service_ids: [SERVICE] }, rows)
    expect(byId.writes.map((write) => write.id)).toEqual([SERVICE])
  })

  it('leaves services without a price alone', () => {
    const plan = planBulkPrices({ change_type: 'fixed', change_value: 100 }, { ...rows, services: [...rows.services, { id: 'x', name: 'Sin precio', price_cents: 0 }] })
    expect(plan.writes).toHaveLength(3)
  })

  it('refuses to leave a price at zero or below, and says which one', () => {
    const run = () => planBulkPrices({ change_type: 'fixed', change_value: -50_000 }, rows)
    expect(code(run)).toBe('INVALID_PRICE')
    expect(run).toThrow(/Limpieza/)
    expect(code(() => planBulkPrices({ change_type: 'percentage', change_value: 0 }, rows))).toBe('NO_CHANGES')
    expect(code(() => planBulkPrices({ change_type: 'percentage', change_value: 5, category: 'nada' }, rows))).toBe('SERVICE_NOT_FOUND')
    expect(code(() => planBulkPrices({ change_type: 'percentage', change_value: 5, service_ids: [SERVICE, 'other'] }, rows))).toBe('SERVICE_NOT_FOUND')
  })
})

describe('planExpense', () => {
  const categories = [
    { id: 'c1', entity_type: 'expense', name: 'insumos', display_name: 'Insumos' },
    { id: 'c2', entity_type: 'expense', name: 'guantes', display_name: 'Guantes', parent_id: 'c1' },
    { id: 'c3', entity_type: 'service', name: 'preventivo', display_name: 'Preventivo' },
  ]
  const expense = { amount_cents: 150_050, category_id: 'c1', description: ' Compra de resinas ', expense_date: '2026-12-10' }

  it('prepares the same row that the Expenses screen saves', () => {
    const plan = planExpense(expense, { categories })
    expect(plan.writes).toEqual([
      {
        table: 'expenses',
        insert: {
          amount_cents: 150_050,
          category: 'Insumos',
          category_id: 'c1',
          description: 'Compra de resinas',
          expense_date: '2026-12-10',
          is_recurring: false,
          is_variable: false,
          auto_processed: false,
        },
      },
    ])
    expect(plan.preview.changes.map((change) => change.after)).toEqual([
      { kind: 'money', cents: 150_050 },
      { kind: 'text', text: 'Insumos' },
      { kind: 'text', text: 'Compra de resinas' },
      { kind: 'date', day: '2026-12-10' },
    ])
  })

  it('files a subcategory under its category', () => {
    const plan = planExpense({ ...expense, category_id: 'c2' }, { categories })
    expect(plan.writes[0].insert).toMatchObject({ category: 'Insumos', subcategory: 'Guantes', category_id: 'c1' })
  })

  it('rejects categories that are not of expenses and dates that do not exist', () => {
    expect(code(() => planExpense({ ...expense, category_id: 'c3' }, { categories }))).toBe('CATEGORY_NOT_FOUND')
    expect(code(() => planExpense({ ...expense, expense_date: '2026-02-31' }, { categories }))).toBe('INVALID_DATE')
    expect(code(() => planExpense({ ...expense, expense_date: 'ayer' }, { categories }))).toBe('INVALID_DATE')
    expect(code(() => planExpense({ ...expense, amount_cents: 0 }, { categories }))).toBe('INVALID_AMOUNT')
  })
})

describe('planTime', () => {
  it('shows only what changes, and what it does to the cost of a minute', () => {
    const plan = planTime({ work_days: 25, hours_per_day: 8, real_productivity_pct: 60 }, costs)
    expect(plan.preview.changes).toEqual([
      { field: 'work_days', before: { kind: 'number', value: 20 }, after: { kind: 'number', value: 25 } },
      { field: 'productivity', before: { kind: 'percent', value: 75 }, after: { kind: 'percent', value: 60 } },
    ].concat([
      { field: 'effective_minutes', before: { kind: 'number', value: 7200 }, after: { kind: 'number', value: 7200 }, effect: true },
      { field: 'cost_per_minute', before: { kind: 'money', cents: 500 }, after: { kind: 'money', cents: 500 }, effect: true },
    ] as never[]))
    expect(plan.writes).toEqual([
      {
        table: 'settings_time',
        id: 'time',
        patch: { work_days: 25, working_days_per_month: 25, real_pct: 0.6, real_hours_percentage: 0.6 },
        undo: { work_days: 20, working_days_per_month: null, real_pct: 0.75, real_hours_percentage: null },
      },
    ])
  })

  it('does not turn the week of an old migration into one that somebody chose', () => {
    const manual = { monday: true, tuesday: true, wednesday: true, thursday: true, friday: true, saturday: true, sunday: false }
    const week = { manual, detected: null, useHistorical: true }
    const old = { ...costs.timeSettings, working_days_config: week }
    const [write] = planTime({ work_days: 18 }, { ...costs, timeSettings: old }).writes
    expect(write.undo).toMatchObject({ work_days: 20, working_days_config: week })

    const saved = normalizeTimeSettingsRecord({ ...old, ...write.patch })!
    expect(saved).toMatchObject({ work_days: 18, working_days_config: null })
    const goal = buildBreakEven({
      fixedCosts: { data: [{ amount_cents: 6_500_000 }] },
      assets: { data: { monthly_depreciation_cents: 0 } },
      time: { data: saved },
      variableCost: { data: { variableCostPercentage: 35, sampleSize: 9, period: { days: 90 } } },
    }, { from: '2026-12-01', to: '2026-12-31' })
    // 65,000 / 65% + 20% = 120,000 in 18 days. With Monday to Saturday they were 27 days of 4,444.44
    expect(goal.workDays).toBe(18)
    expect(Math.round(goal.suggestedTargetCents / goal.workDays)).toBe(666_667)
  })

  it('keeps the week that somebody chose', () => {
    const chosen = { ...costs.timeSettings, working_days_per_month: 20, working_days_config: { manual: {}, detected: null, useHistorical: false } }
    expect(planTime({ work_days: 18 }, { ...costs, timeSettings: chosen }).writes[0].patch).not.toHaveProperty('working_days_config')
  })

  it('asks for the whole schedule when there is none, instead of making it up', () => {
    const empty = { ...costs, timeSettings: null }
    expect(code(() => planTime({ work_days: 20 }, empty))).toBe('SCHEDULE_INCOMPLETE')
    expect(planTime({ work_days: 20, hours_per_day: 8, real_productivity_pct: 75 }, empty).writes[0].insert).toMatchObject({
      work_days: 20, hours_per_day: 8, real_pct: 0.75,
    })
  })

  it('applies the limits of the Time screen', () => {
    expect(code(() => planTime({ work_days: 32 }, costs))).toBe('INVALID_SCHEDULE')
    expect(code(() => planTime({ hours_per_day: 25 }, costs))).toBe('INVALID_SCHEDULE')
    expect(code(() => planTime({ real_productivity_pct: 0 }, costs))).toBe('INVALID_SCHEDULE')
    expect(code(() => planTime({ work_days: 20 }, costs))).toBe('NO_CHANGES')
  })
})

describe('sameChanges', () => {
  it('notices that something moved since the card was shown', () => {
    const shown = planPrice({ service_id: SERVICE, new_price_cents: 60_000 }, rows).preview.changes
    const now = planPrice({ service_id: SERVICE, new_price_cents: 60_000 }, { ...rows, services: [{ ...rows.services[0], price_cents: 55_000 }] }).preview.changes
    expect(sameChanges(shown, JSON.parse(JSON.stringify(shown)))).toBe(true)
    expect(sameChanges(shown, now)).toBe(false)
  })
})
