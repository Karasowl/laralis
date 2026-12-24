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
vi.mock('@/lib/convex/server', () => ({ listConvexDocumentsByClinic: async (name: string) => db.tables[name] ?? [] }))

import { capacityIn } from '@/lib/ai/snapshot/capacity'
import { GET } from './route'

const DECEMBER = { from: '2026-12-01', to: '2026-12-31' }
const schedule = { id: 'h', clinic_id: 'a', work_days: 22, working_days_per_month: 22, hours_per_day: 8, real_pct: 0.8 }
const treatment = (treatment_date: string, body: Row = {}): Row => ({
  id: treatment_date, clinic_id: 'a', patient_id: 'ana', service_id: 's', status: 'completed',
  treatment_date, price_cents: 100000, minutes: 240, ...body,
})

beforeEach(() => vi.useFakeTimers({ now: new Date('2026-12-15T18:00:00Z') }))
afterEach(() => vi.useRealTimers())

describe('GET /api/reports/summary', () => {
  it.each([
    ['a month that is halfway', [treatment('2026-11-03'), treatment('2026-12-01'), treatment('2026-12-10', { minutes: null, duration_minutes: 300 })]],
    ['a clinic that opened this month', [treatment('2026-12-10'), treatment('2026-12-15')]],
    ['a month without treatments', [treatment('2026-11-03')]],
  ])('gives the same used capacity as Lara in %s', async (_case, treatments) => {
    db.tables = { treatments, services: [{ id: 's', name: 'Resina' }], settings_time: [schedule] }
    const response = await GET(new NextRequest(`http://localhost/api/reports/summary?from=${DECEMBER.from}&to=${DECEMBER.to}`))
    const { operational_metrics: panel } = (await response.json()).data.insights

    expect(Math.round(panel.capacity_utilization * 100))
      .toBe(Math.round(capacityIn(DECEMBER, treatments, schedule, '2026-12-15')!.used_pct))
  })
})
