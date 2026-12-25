// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { stored } from '@/tests/helpers/convex-on-tables'

type Row = Record<string, any>

vi.mock('next/headers', () => ({ cookies: () => ({ get: () => undefined }) }))
vi.mock('@/lib/clinic', () => ({ resolveClinicContext: async () => ({ clinicId: 'c1', userId: 'u1' }) }))
vi.mock('@/lib/permissions', () => ({ forbiddenIfMissingPermission: async () => null }))
vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: {} }))
vi.mock('@/lib/supabase/server', () => ({ createClient: () => ({}) }))
vi.mock('@/lib/google-calendar', () => ({}))
vi.mock('@/lib/email/service', () => ({}))
vi.mock('@/lib/sms/service', () => ({}))
vi.mock('@/lib/notifications/qa', () => ({
  getPushNotificationServiceForRequest: () => ({ sendNotificationToClinic: async () => ({ attempted: 0, sent: 0, failed: 0, skipped: 0 }) }),
}))
vi.mock('@/lib/data-backend', () => ({
  shouldReturnConvexData: () => true, shouldUseConvexOnlyWritePath: () => true, shouldWriteConvexData: () => true,
}))
vi.mock('@/lib/convex/client', async () => (await import('@/tests/helpers/convex-on-tables')).convexClient)
vi.mock('@/lib/convex/server', async () => (await import('@/tests/helpers/convex-on-tables')).convexServer)

import { POST } from './route'
import { PUT } from './[id]/route'

const request = (method: string, body: Row) =>
  new NextRequest('http://localhost/api/treatments', { method, body: JSON.stringify(body) })
const read = async (response: Response) => ({ http: response.status, ...await response.json() })
const create = async (body: Row) => read(await POST(request('POST', {
  patient_id: 'ana', treatment_date: '2026-06-09', minutes: 30, price_cents: 0, status: 'completed', ...body,
})))
const change = async (id: string, body: Row) => read(await PUT(request('PUT', body), { params: { id } }))
const treatment = (id: string) => stored.treatments.find((row) => row.id === id)!

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-06-10T18:00:00Z'))
  for (const table of Object.keys(stored)) delete stored[table]
  stored.patients = [{ id: 'ana', clinic_id: 'c1' }]
  stored.settings_time = [{ clinic_id: 'c1', work_days: 20, hours_per_day: 8, real_pct: 1 }]
  stored.fixed_costs = [{ clinic_id: 'c1', amount_cents: 960000 }]
  stored.services = [
    { id: 'resin', clinic_id: 'c1', name: 'Resina', price_cents: 250000 },
    { id: 'first-visit', clinic_id: 'c1', name: 'Valoración', price_cents: 0 },
    // A discount of 100% leaves its price in zero
    { id: 'gift', clinic_id: 'c1', name: 'Limpieza', price_cents: 0, discount_type: 'percentage', discount_value: 100 },
    { id: 'no-price', clinic_id: 'c1', name: 'Férula', price_cents: null },
  ]
  const ofAna = { clinic_id: 'c1', patient_id: 'ana', duration_minutes: 30, treatment_date: '2026-06-09', price_cents: 0, pending_balance_cents: 0 }
  stored.treatments = [
    { ...ofAna, id: 'waiting', service_id: 'resin', status: 'scheduled' },
    { ...ofAna, id: 'waiting-for-free', service_id: 'first-visit', status: 'scheduled' },
    { ...ofAna, id: 'done', service_id: 'resin', status: 'completed' },
    { ...ofAna, id: 'priced', service_id: 'resin', status: 'completed', price_cents: 250000, pending_balance_cents: 250000 },
  ]
})
afterEach(() => vi.useRealTimers())

describe('a new one that is done for nothing', () => {
  it.each(['first-visit', 'gift'])('is saved when the catalog gives it for free: %s', async (service_id) => {
    expect(await create({ service_id })).toMatchObject({
      http: 200, data: { status: 'completed', price_cents: 0, pending_balance_cents: 0, is_paid: true },
    })
  })

  it.each(['resin', 'no-price'])('is not saved until somebody says that it is a courtesy: %s', async (service_id) => {
    expect(await create({ service_id })).toMatchObject({ http: 412, code: 'price_required' })
    expect(stored.treatments).toHaveLength(4)

    const { http, data } = await create({ service_id, is_courtesy: true })
    expect(http).toBe(200)
    expect(treatment(data.id)).toMatchObject({ status: 'completed', price_cents: 0, is_paid: true })
    expect(treatment(data.id)).not.toHaveProperty('is_courtesy')
  })

  it('can wait for its price while it is not done', async () => {
    expect(await create({ service_id: 'resin', status: 'pending' })).toMatchObject({ http: 200 })
  })
})

describe('completing one that has no price', () => {
  it('is saved when the catalog gives it for free', async () => {
    expect(await change('waiting-for-free', { status: 'completed' })).toMatchObject({ http: 200, data: { status: 'completed' } })
  })

  it('is not saved until somebody says that it is a courtesy', async () => {
    expect(await change('waiting', { status: 'completed' })).toMatchObject({ http: 412, code: 'price_required' })
    expect(treatment('waiting').status).toBe('scheduled')

    expect(await change('waiting', { status: 'completed', is_courtesy: true })).toMatchObject({ http: 200 })
    expect(treatment('waiting')).toMatchObject({ status: 'completed', price_cents: 0 })
    expect(treatment('waiting')).not.toHaveProperty('is_courtesy')
  })

  it('asks the same when the price of one that is done goes down to nothing', async () => {
    expect(await change('priced', { price_cents: 0, pending_balance_cents: 0 })).toMatchObject({ http: 412, code: 'price_required' })
    expect(await change('priced', { price_cents: 0, pending_balance_cents: 0, is_courtesy: true })).toMatchObject({ http: 200 })
    expect(treatment('priced')).toMatchObject({ price_cents: 0, pending_balance_cents: 0 })
  })

  it('asks nothing of one that was already done for nothing', async () => {
    expect(await change('done', { notes: 'Regresa en junio' })).toMatchObject({ http: 200 })
    expect(await change('done', { status: 'completed', price_cents: 0 })).toMatchObject({ http: 200 })
  })
})
