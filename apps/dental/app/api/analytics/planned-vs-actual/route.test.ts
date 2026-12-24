// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const db = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, any>[]> }))

vi.mock('next-intl/server', () => ({ getTranslations: async () => (key: string) => key }))
vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: {} }))
vi.mock('@/lib/middleware/with-permission', () => ({
  withPermission: (_permission: string, handler: any) => (request: NextRequest) => handler(request, { clinicId: 'a' }),
}))
vi.mock('@/lib/data-backend', () => ({ shouldReturnConvexData: () => true }))
vi.mock('@/lib/convex/server', () => ({ listConvexDocumentsByClinic: async (name: string) => db.tables[name] ?? [] }))

import { GET as expenseStats } from '@/app/api/expenses/stats/route'
import { GET } from './route'

const expense = (expense_date: string, amount_cents: number, is_variable?: unknown) =>
  ({ clinic_id: 'a', category: 'Renta', expense_date, amount_cents, is_variable })

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-15T18:00:00Z') })
  db.tables = {
    fixed_costs: [{ id: 'f', clinic_id: 'a', concept: 'Renta', category: 'rent', amount_cents: 3000000 }],
    treatments: [{ clinic_id: 'a', treatment_date: '2026-10-02', status: 'completed' }],
    expenses: [
      expense('2026-11-01', 2500000, false),
      // Saved by Lara or imported: the form shows it as fixed
      expense('2026-12-01', 400000),
      expense('2026-12-02', 70000, 'false'),
      expense('2026-12-03', 900000, true),
    ],
  }
})
afterEach(() => vi.useRealTimers())

const panelFor = async (from: string, to: string) =>
  (await GET(new NextRequest(`http://localhost/api/analytics/planned-vs-actual?start_date=${from}&end_date=${to}`))).json()

describe('GET /api/analytics/planned-vs-actual', () => {
  it('takes the plan of the whole month, although the dates only have a part of it', async () => {
    // The rent was paid on the 1st. Shared by days, these ten would look 150% over the plan
    expect(await panelFor('2026-11-01', '2026-11-10')).toMatchObject({
      total_planned_cents: 3000000, total_actual_cents: 2500000, planned_months: 1, coverage: 'partial',
    })
    expect(await panelFor('2026-11-30', '2026-12-06')).toMatchObject({ total_planned_cents: 6000000, planned_months: 2 })
  })

  it('says whether the months of the plan are over', async () => {
    expect(await panelFor('2026-11-01', '2026-11-30')).toMatchObject({ coverage: 'whole' })
    expect(await panelFor('2026-12-01', '2026-12-31')).toMatchObject({ coverage: 'open' })
    expect(await panelFor('2000-01-01', '2026-12-15')).toMatchObject({ coverage: 'open', planned_months: 3 })
  })

  it('leaves out the equipment that was bought, because the plan already has its wear', async () => {
    db.tables.expenses.push({ ...expense('2026-12-05', 4500000), category: 'Equipos', related_asset_id: 'autoclave' })
    const panel = await panelFor('2026-12-01', '2026-12-31')
    expect(panel).toMatchObject({ total_actual_cents: 470000, actual_count: 2 })
    expect(panel.category_breakdown).toHaveLength(1)
  })

  it.each([
    ['all time', '2000-01-01', '2026-12-15', '', 9000000, 2970000],
    ['this year', '2026-01-01', '2026-12-31', '?start_date=2026-01-01&end_date=2026-12-31', 9000000, 2970000],
    ['this month', '2026-12-01', '2026-12-31', '?start_date=2026-12-01&end_date=2026-12-31', 3000000, 470000],
  ])('plans and spends the same as the expenses screen in %s', async (_case, from, to, query, planned, actual) => {
    const panel = await panelFor(from, to)
    const screen = (await (await expenseStats(new NextRequest(`http://localhost/api/expenses/stats${query}`))).json()).data

    expect(panel).toMatchObject({ total_planned_cents: planned, total_actual_cents: actual })
    expect(screen.vs_fixed_costs).toMatchObject({ planned, actual })
  })
})
