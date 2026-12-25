// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: {} }))
vi.mock('@/lib/middleware/with-permission', () => ({
  withPermission: (_permission: string, handler: (request: NextRequest, context: object) => Promise<Response>) =>
    (request: NextRequest) => handler(request, { clinicId: 'a', userId: 'u', workspaceId: 'w' }),
}))
vi.mock('@/lib/data-backend', () => ({ shouldReturnConvexData: () => true }))

const tables: Record<string, Record<string, unknown>[]> = {
  treatments: [
    { clinic_id: 'a', service_id: 'root', status: 'completed', treatment_date: '2026-10-05', price_cents: 300_000, amount_paid_cents: 300_000, variable_cost_cents: 200_000 },
    { clinic_id: 'a', service_id: 'root', status: 'scheduled', treatment_date: '2026-10-06', price_cents: 300_000, amount_paid_cents: 100_000, variable_cost_cents: 200_000 },
    { clinic_id: 'a', service_id: 'root', status: 'scheduled', treatment_date: '2026-09-06', price_cents: 300_000, amount_paid_cents: 100_000 },
    { clinic_id: 'a', service_id: 'root', status: 'scheduled', treatment_date: '2026-10-25', price_cents: 300_000, amount_paid_cents: 100_000 },
  ],
  expenses: [{ clinic_id: 'a', expense_date: '2026-10-08', amount_cents: 50_000, category: 'Laboratorio' }],
  supplies: [
    { clinic_id: 'a', id: 'endo', name: 'Endodoncia', portions: 1, price_cents: 200_000 },
    { clinic_id: 'b', id: 'other', name: 'Endodoncia', portions: 1, price_cents: 900_000 },
  ],
}
vi.mock('@/lib/convex/server', () => ({
  listConvexDocumentsByClinic: async (table: string, clinicId: string) =>
    (tables[table] ?? []).filter((row) => row.clinic_id === clinicId),
  // The recipes of every clinic come together
  listConvexTable: async () => [
    { service_id: 'root', supply_id: 'endo', qty: 1 },
    { service_id: 'root', supply_id: 'other', qty: 1 },
  ],
}))

import { GET } from './route'

beforeEach(() => vi.useFakeTimers({ now: new Date('2026-10-20T18:00:00Z') }))
afterEach(() => vi.useRealTimers())

it('says what keeps the real profit of the period from being complete', async () => {
  const response = await GET(new NextRequest('http://localhost/api?start_date=2026-10-01&end_date=2026-10-31'))
  const answer = await response.json()

  expect(answer.profits.real_profit_cents).toBe(250_000)
  expect(answer.open_appointments).toEqual({ count: 1, collected_cents: 100_000 })
  expect(answer.outside_work).toEqual({
    expected_cents: 200_000, registered_cents: 50_000, missing_cents: 150_000,
    works: [{ name: 'Endodoncia', count: 1, cents: 200_000 }],
  })
})
