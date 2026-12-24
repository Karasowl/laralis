// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

type Row = Record<string, any>
const db = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, any>[]> }))

vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: {} }))
vi.mock('@/lib/middleware/with-permission', () => ({
  withPermission: (_permission: string, handler: any) => (request: NextRequest) => handler(request, { clinicId: 'a' }),
}))
vi.mock('@/lib/data-backend', () => ({ shouldReturnConvexData: () => true }))
vi.mock('@/lib/convex/server', () => ({
  listConvexDocumentsByClinic: async (name: string, clinicId: string) =>
    (db.tables[name] ?? []).filter((row) => row.clinic_id === clinicId),
}))

import { GET } from './route'

const stats = async (query = '') =>
  (await (await GET(new NextRequest(`http://localhost/api/expenses/stats${query}`))).json()).data
const add = (expense_date: string, amount_cents: number, body: Row = {}) =>
  db.tables.expenses.push({ clinic_id: 'a', category: 'Servicios', is_variable: false, expense_date, amount_cents, ...body })

beforeEach(() => {
  db.tables = { expenses: [], fixed_costs: [{ clinic_id: 'a', amount_cents: 3000000 }, { clinic_id: 'b', amount_cents: 1 }] }
  // Already the 16th in UTC, still the 15th in the clinic
  vi.useFakeTimers({ now: new Date('2026-12-16T02:00:00Z') })
})
afterEach(() => vi.useRealTimers())

describe('GET /api/expenses/stats', () => {
  it('compares the fixed expenses with the plan of the chosen dates', async () => {
    add('2026-11-01', 3000000)
    add('2026-12-01', 3100000)
    expect((await stats('?start_date=2026-12-01&end_date=2026-12-31')).vs_fixed_costs)
      .toEqual({ planned: 3000000, actual: 3100000, variance: 100000, variance_percentage: 3.3 })
    // 15 of the 30 days of November
    expect((await stats('?start_date=2026-11-01&end_date=2026-11-15')).vs_fixed_costs).toMatchObject({ planned: 1500000, actual: 3000000 })
  })

  it('compares all the expenses with the plan of all their months, not of one', async () => {
    add('2026-10-20', 2900000)
    add('2026-11-05', 2900000)
    // October and November whole, and 15 of the 31 days of December
    expect((await stats()).vs_fixed_costs)
      .toEqual({ planned: 7451613, actual: 5800000, variance: -1651613, variance_percentage: -22.2 })
  })

  it('does not begin the plan in the year 26 of an expense that was typed without the century', async () => {
    add('2026-11-05', 2900000)
    add('0026-12-10', 10000)
    expect((await stats()).vs_fixed_costs).toMatchObject({ planned: 4451613, actual: 2910000 })
  })

  it('leaves out of the plan the days that are not in the calendar', async () => {
    add('2026-12-05', 100000)
    for (const day of ['2026-13-45', '2026-02-31', '24/12/2026', 'ayer']) add(day, 100)
    const data = await stats()
    expect(data.vs_fixed_costs).toMatchObject({ planned: 1451613, actual: 100400 })
    expect(data.total_amount).toBe(100400)
  })

  it('takes the plan of the current month until today when there are no expenses', async () => {
    expect((await stats()).vs_fixed_costs).toMatchObject({ planned: 1451613, actual: 0 })
  })

  it('completes the end of the dates that is missing', async () => {
    add('2026-10-20', 2900000)
    add('2026-12-31', 100000)
    expect((await stats('?end_date=2026-10-31')).vs_fixed_costs).toMatchObject({ planned: 3000000, actual: 2900000 })
    // An expense written down for a next day takes its days of plan with it
    expect((await stats('?start_date=2026-12-01')).vs_fixed_costs).toMatchObject({ planned: 3000000, actual: 100000 })
  })

  it('counts as fixed an expense without the variable mark, as the form shows it', async () => {
    add('2026-12-01', 100000, { is_variable: undefined })
    add('2026-12-02', 500000, { is_variable: true })
    expect((await stats('?start_date=2026-12-01&end_date=2026-12-31')).vs_fixed_costs.actual).toBe(100000)
  })

  it('shows in the charts the same expenses as the list, without changing the comparison with the plan', async () => {
    add('2026-12-01', 100000)
    add('2026-12-05', 1999, { category: 'Insumos', is_variable: true })
    const data = await stats('?start_date=2026-12-01&end_date=2026-12-31&category=Insumos&max_amount=1999')
    expect(data).toMatchObject({
      total_amount: 1999, total_count: 1,
      by_category: [{ category: 'Insumos', amount: 1999, count: 1 }],
      by_month: [{ month: '2026-12', amount: 1999, count: 1 }],
    })
    expect(data.vs_fixed_costs).toMatchObject({ planned: 3000000, actual: 100000 })
  })
})
