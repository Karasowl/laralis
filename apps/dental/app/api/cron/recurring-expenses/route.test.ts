// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest, NextResponse } from 'next/server'

const MINE = 'aaaaaaaa-0000-4000-8000-000000000001'
const OTHER = 'bbbbbbbb-0000-4000-8000-000000000002'
const process = vi.fn(async (clinicId: string | null, _today?: string) => ({ generated_count: clinicId ? 1 : 9, expense_ids: ['e1'] }))
let permissions: string[] = []

vi.mock('next/headers', () => ({ cookies: () => ({ get: () => undefined }) }))
vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: {} }))
vi.mock('@/lib/data-backend', () => ({ getDataWriteMode: () => 'convex' }))
vi.mock('@/lib/convex/server', () => ({
  processConvexRecurringExpenses: (...args: Parameters<typeof process>) => process(...args),
}))
// Same as the real one with Convex: a clinic without access falls back to the person's own clinic
vi.mock('@/lib/clinic', () => ({ resolveClinicContext: async () => ({ clinicId: MINE, userId: 'u' }) }))
vi.mock('@/lib/permissions', () => ({
  forbiddenIfMissingPermission: async (_user: string, _clinic: string, permission: string) =>
    permissions.includes(permission) ? null : NextResponse.json({ error: 'Forbidden' }, { status: 403 }),
}))

import { GET, POST } from './route'

const url = 'http://localhost/api/cron/recurring-expenses'
const run = (clinic_id: string) => POST(new NextRequest(url, { method: 'POST', body: JSON.stringify({ clinic_id }) }))

beforeEach(() => {
  process.mockClear()
  // The evening of the 23rd in Mexico, which is already the 24th in UTC
  vi.useFakeTimers({ now: new Date('2026-12-24T00:05:00Z') })
  permissions = ['expenses.view', 'expenses.create']
})

afterEach(() => vi.useRealTimers())

describe('POST /api/cron/recurring-expenses', () => {
  it('creates the due expenses of the clinic', async () => {
    const response = await run(MINE)
    expect(response.status).toBe(200)
    expect(process).toHaveBeenCalledWith(MINE, '2026-12-23')
  })

  it('refuses a clinic the person cannot open instead of running their own', async () => {
    expect((await run(OTHER)).status).toBe(403)
    expect(process).not.toHaveBeenCalled()
  })

  it('refuses a person who cannot create expenses', async () => {
    permissions = ['expenses.view']
    expect((await run(MINE)).status).toBe(403)
    expect(process).not.toHaveBeenCalled()
  })
})

describe('GET /api/cron/recurring-expenses', () => {
  it('asks for the key of the daily job', async () => {
    vi.stubEnv('CRON_SECRET', 'local-test-key')
    expect((await GET(new NextRequest(url))).status).toBe(401)
    expect(process).not.toHaveBeenCalled()
    expect((await GET(new NextRequest(url, { headers: { authorization: 'Bearer local-test-key' } }))).status).toBe(200)
    expect(process).toHaveBeenCalledWith(null, '2026-12-23')
    vi.unstubAllEnvs()
  })
})
