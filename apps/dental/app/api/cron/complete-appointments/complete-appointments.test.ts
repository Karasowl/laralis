// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

type Row = Record<string, unknown>

const tables: Record<string, Row[]> = {}

vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: {} }))
vi.mock('@/lib/data-backend', () => ({
  shouldReturnConvexData: () => true,
  shouldUseConvexOnlyWritePath: () => true,
}))
vi.mock('@/lib/convex/server', () => ({
  listConvexTable: async (table: string) => tables[table] ?? [],
  listConvexDocumentsByClinic: async (table: string, clinicId: string) =>
    (tables[table] ?? []).filter((row) => row.clinic_id === clinicId),
  patchConvexDocumentByLegacyId: async (table: string, id: string, patch: Row) => {
    Object.assign((tables[table] ?? []).find((row) => row.id === id) ?? {}, patch)
  },
}))

import { GET } from './route'

const run = () =>
  GET(new NextRequest('http://localhost/api/cron/complete-appointments', { headers: { authorization: 'Bearer secret' } }))
const status = (id: string) => tables.treatments.find((row) => row.id === id)?.status
const appointment = (id: string, treatment_date: string, extra: Row = {}): Row => ({
  id, clinic_id: 'on', treatment_date, status: 'scheduled', ...extra,
})

beforeEach(() => {
  vi.stubEnv('CRON_SECRET', 'secret')
  vi.useFakeTimers()
  // The hour the task runs: 19:00 on the 9th in Mexico, already the 10th in UTC
  vi.setSystemTime(new Date('2026-06-10T01:00:00Z'))
  tables.clinics = [{ id: 'on', auto_complete_appointments: true }, { id: 'off', auto_complete_appointments: false }]
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

describe('completing past appointments', () => {
  it('completes the ones before today, only where the clinic asked for it', async () => {
    tables.treatments = [
      appointment('past', '2026-06-08'),
      appointment('older', '2026-05-01', { status: 'pending' }),
      appointment('future', '2026-06-20'),
      appointment('cancelled', '2026-06-08', { status: 'cancelled' }),
      appointment('other-clinic', '2026-06-08', { clinic_id: 'off' }),
      appointment('without-date', '', { treatment_date: null }),
    ]

    const response = await run()

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ success: true, updated: 2, clinics: 1 })
    expect(tables.treatments.map(({ id }) => status(String(id)))).toEqual([
      'completed', 'completed', 'scheduled', 'cancelled', 'scheduled', 'scheduled',
    ])
  })

  it('leaves the appointments of the day that is still going on in Mexico', async () => {
    tables.treatments = [appointment('tonight', '2026-06-09', { treatment_time: '19:30' })]

    await run()

    expect(status('tonight')).toBe('scheduled')
  })

  it('goes on with the rest when one of them cannot be saved', async () => {
    const broken = appointment('broken', '2026-06-08')
    Object.defineProperty(broken, 'status', { get: () => 'scheduled', set: () => { throw new Error('no connection') } })
    tables.treatments = [broken, appointment('next', '2026-06-08')]

    const response = await run()

    expect(status('next')).toBe('completed')
    expect(await response.json()).toMatchObject({ success: false, updated: 1, failed: 1 })
  })
})
