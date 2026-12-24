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
  ])('gives the same used capacity and patients per day as Lara in %s', async (_case, treatments) => {
    db.tables = { treatments, services: [{ id: 's', name: 'Resina' }], settings_time: [schedule] }
    const response = await GET(new NextRequest(`http://localhost/api/reports/summary?from=${DECEMBER.from}&to=${DECEMBER.to}`))
    const { insights: { operational_metrics: panel }, kpis } = (await response.json()).data
    const lara = capacityIn(DECEMBER, treatments, schedule, '2026-12-15')!

    expect(Math.round(panel.capacity_utilization * 100)).toBe(Math.round(lara.used_pct))
    expect(kpis.avgPatientsPerDay).toBe(lara.visits / lara.work_days)
  })

  it('takes as full a day with its productive hours filled, not with every hour open', async () => {
    // 8 hours at 80%. The first patient came yesterday, and today is not over
    db.tables = { treatments: [treatment('2026-12-14', { minutes: 384 })], settings_time: [schedule] }
    const response = await GET(new NextRequest(`http://localhost/api/reports/summary?from=${DECEMBER.from}&to=${DECEMBER.to}`))
    const { operational_metrics: panel } = (await response.json()).data.insights

    expect(panel).toMatchObject({ capacity_utilization: 1, average_minutes_per_day: 384, available_minutes_per_day: 384 })
  })

  it('counts as new only who came, and not who booked and never did', async () => {
    db.tables = {
      patients: ['ana', 'beto', 'carla'].map(id => ({ id })),
      treatments: [
        treatment('2026-05-10', { id: 'may' }),
        // Ana came back in December, Beto came for the first time and Carla never did
        treatment('2026-12-01'),
        treatment('2026-12-02', { patient_id: 'beto' }),
        treatment('2026-12-03', { patient_id: 'carla', status: 'scheduled' }),
      ],
      settings_time: [schedule],
    }
    const response = await GET(new NextRequest(`http://localhost/api/reports/summary?from=${DECEMBER.from}&to=${DECEMBER.to}`))
    const { counts, insights, kpis } = (await response.json()).data

    expect(counts.patients).toBe(1)
    expect(insights.patient_insights.acquisition_rate).toBe(1)
    // From Monday to Friday, 10 days went by until the 14th
    expect(kpis.avgNewPatientsPerDay).toBeCloseTo(1 / 10)
  })
})
