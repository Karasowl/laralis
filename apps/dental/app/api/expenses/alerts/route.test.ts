// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

type Row = Record<string, any>
const db = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, any>[]> }))

vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: {} }))
vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string, values?: Row) => `${key} ${JSON.stringify(values ?? {})}`,
}))
vi.mock('@/lib/middleware/with-permission', () => ({
  withPermission: (_permission: string, handler: any) => (request: NextRequest) => handler(request, { clinicId: 'a' }),
}))
vi.mock('@/lib/data-backend', () => ({ shouldReturnConvexData: () => true }))
vi.mock('@/lib/convex/server', () => ({
  listConvexDocumentsByClinic: async (name: string, clinicId: string) =>
    (db.tables[name] ?? []).filter((row) => row.clinic_id === clinicId),
}))

import { GET } from './route'

const alerts = async () => (await (await GET(new NextRequest('http://localhost/api/expenses/alerts'))).json()).data
const supply = (id: string, body: Row) => db.tables.supplies.push({ id, clinic_id: 'a', name: id, stock_quantity: 50, min_stock_alert: 5, ...body })
const expense = (expense_date: string, amount_cents: number, body: Row = {}) =>
  db.tables.expenses.push({ clinic_id: 'a', is_variable: false, expense_date, amount_cents, ...body })

beforeEach(() => {
  // 19:00 of December 31 in Mexico is already January 1 in UTC
  vi.useFakeTimers({ now: new Date('2027-01-01T01:00:00Z') })
  db.tables = { supplies: [], expenses: [], fixed_costs: [{ clinic_id: 'a', amount_cents: 3100000 }] }
})
afterEach(() => vi.useRealTimers())

describe('GET /api/expenses/alerts', () => {
  it('compares the last purchase with the registered price, both per box', async () => {
    supply('gloves', { price_cents: 18990, portions: 100, last_purchase_price_cents: 23738 })
    supply('resin', { price_cents: 65000, portions: 20, last_purchase_price_cents: 66000 })
    supply('masks', { price_cents: 10000, portions: 50, last_purchase_price_cents: 8000 })
    supply('never bought', { price_cents: 10000, portions: 50 })
    const data = await alerts()
    expect(data.price_changes.map((item: Row) => [item.id, item.registered_price_cents, item.last_purchase_price_cents, item.price_change_percentage]))
      .toEqual([['gloves', 18990, 23738, 25], ['masks', 10000, 8000, -20]])
    expect(data.summary).toEqual({ total_alerts: 2, by_severity: { high: 0, medium: 0, low: 2 } })
  })

  it('counts every supply with low stock although it shows five, the empty ones first', async () => {
    for (let i = 0; i < 6; i += 1) supply(`low-${i}`, { stock_quantity: 3 })
    supply('empty', { stock_quantity: 0, stock_counted: true })
    supply('default minimum', { stock_quantity: 10, min_stock_alert: undefined })
    supply('enough', { stock_quantity: 6 })
    const data = await alerts()
    expect(data.low_stock).toHaveLength(5)
    expect(data.low_stock[0].id).toBe('empty')
    expect(data.low_stock_count).toBe(8)
    expect(data.summary).toEqual({ total_alerts: 8, by_severity: { high: 1, medium: 7, low: 0 } })
  })

  it('says which minimum is the one of always and which one the clinic wrote', async () => {
    supply('without one', { stock_quantity: 3, min_stock_alert: undefined })
    // The one that a new supply is saved with
    supply('new', { stock_quantity: 4, min_stock_alert: 10 })
    supply('its own', { stock_quantity: 5, min_stock_alert: 20 })
    expect((await alerts()).low_stock.map((item: Row) => [item.id, item.min_stock_alert, item.is_default_minimum]))
      .toEqual([['without one', 10, true], ['new', 10, true], ['its own', 20, false]])
  })

  it('does not warn about the supplies that nobody counted', async () => {
    for (let i = 0; i < 60; i += 1) supply(`captured-${i}`, { stock_quantity: 0, min_stock_alert: 10 })
    supply('used', { stock_quantity: 0, last_purchase_date: '2026-11-03' })
    const data = await alerts()
    expect(data.low_stock.map((item: Row) => item.id)).toEqual(['used'])
    expect(data.summary).toEqual({ total_alerts: 1, by_severity: { high: 1, medium: 0, low: 0 } })
  })

  it('uses the month of the clinic on the last evening of the month', async () => {
    expense('2026-12-31', 3720000)
    const [alert] = (await alerts()).budget_alerts
    // The whole December plan is 31,000.00
    expect(alert).toMatchObject({ severity: 'high', details: { planned: 3100000, actual: 3720000, variance: 620000, percentage: 20 } })
    expect(alert.message).toBe('expenses.alerts.budgetOver {"percentage":20}')
  })

  it('does not warn about the equipment that was bought, because the plan already has its wear', async () => {
    expense('2026-12-10', 4500000, { related_asset_id: 'autoclave' })
    expect((await alerts()).budget_alerts).toEqual([])
  })

  it('warns only when the plan of the whole month was exceeded, although the rent is paid at once', async () => {
    vi.setSystemTime(new Date('2026-12-23T18:00:00Z'))
    db.tables.fixed_costs = [
      { clinic_id: 'a', concept: 'Renta', amount_cents: 1850000 },
      { clinic_id: 'a', concept: 'Sueldos', amount_cents: 1500000 },
      { clinic_id: 'a', concept: 'Internet', amount_cents: 25050 },
    ]
    expect((await alerts()).budget_alerts).toEqual([])
    expense('2026-12-01', 1850000)
    expense('2026-12-15', 1500000)
    expense('2026-11-30', 9900000)
    expect((await alerts()).budget_alerts).toEqual([])
    expense('2026-12-22', 100000)
    const data = await alerts()
    expect(data.budget_alerts).toMatchObject([{ severity: 'medium', details: { planned: 3375050, actual: 3450000, variance: 74950, percentage: 2.2 } }])
    expect(data.summary).toEqual({ total_alerts: 1, by_severity: { high: 0, medium: 1, low: 0 } })
  })

  it('does not compare with a plan that the clinic has not written', async () => {
    db.tables.fixed_costs = []
    expense('2026-12-05', 1550000)
    expect((await alerts()).budget_alerts).toEqual([])
  })
})
