// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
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
})

describe('GET /api/expenses/stats', () => {
  it('compares the fixed expenses with the plan of the chosen dates', async () => {
    add('2026-11-01', 3000000)
    add('2026-12-01', 3100000)
    expect((await stats('?start_date=2026-12-01&end_date=2026-12-31')).vs_fixed_costs)
      .toEqual({ planned: 3000000, actual: 3100000, variance: 100000, variance_percentage: 3.3 })
    // 15 of the 30 days of November
    expect((await stats('?start_date=2026-11-01&end_date=2026-11-15')).vs_fixed_costs).toMatchObject({ planned: 1500000, actual: 3000000 })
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
