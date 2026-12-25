// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CLINIC, add, check, fake, getPending, startFake, stopFake, type Row } from './bookings.test-helper'

vi.mock('next/headers', async () => (await import('./bookings.test-helper')).modules.headers)
vi.mock('@/lib/clinic', async () => (await import('./bookings.test-helper')).modules.clinic)
vi.mock('@/lib/permissions', async () => (await import('./bookings.test-helper')).modules.permissions)
vi.mock('@/lib/data-backend', async () => (await import('./bookings.test-helper')).modules.backend)
vi.mock('@/lib/convex/server', async () => (await import('./bookings.test-helper')).modules.convexServer)
vi.mock('@/lib/convex/client', async () => (await import('./bookings.test-helper')).modules.convexClient)
vi.mock('@/lib/snapshots/row-batch', async () => (await import('./bookings.test-helper')).modules.rowBatch)
vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: {} }))
vi.mock('@/lib/sms/service', () => ({}))

const inClinic = (row: Row): Row => ({ clinic_id: CLINIC, ...row })
const request = (id: string, over: Row = {}): Row => inClinic({
  id, service_id: 'cleaning', status: 'pending', patient_name: 'Eva Sol', patient_phone: '5550001111',
  patient_email: 'eva@example.com', patient_notes: 'Me duele una muela', requested_date: '2026-06-22', requested_time: '10:00:00',
  created_at: '2026-06-09T18:00:00.000Z', ip_address: '10.0.0.1', user_agent: 'Phone', utm_source: 'ads', ...over,
})

beforeEach(() => {
  startFake()
  fake.tables.public_booking_services = [inClinic({ id: 'x', service_id: 'cleaning', custom_duration_minutes: 45 })]
})
afterEach(stopFake)

describe('the requests that nobody answered', () => {
  it('come with what the calendar shows, and nothing about the browser of whoever asked', async () => {
    fake.tables.public_bookings = [request('r1')]

    expect(await getPending()).toEqual([{
      id: 'r1', status: 'pending', patient_name: 'Eva Sol', patient_phone: '5550001111', patient_email: 'eva@example.com',
      patient_notes: 'Me duele una muela', requested_date: '2026-06-22', requested_time: '10:00', minutes: 45,
      service_name: 'Limpieza', price_cents: 90000, current_price_cents: null, created_at: '2026-06-09T18:00:00.000Z', is_over: false,
    }])
  })

  it('say the price that their appointment will have, and the one of today when it is another', async () => {
    fake.tables.public_bookings = [
      request('cheaper', { quoted_price_cents: 60000 }),
      request('free', { quoted_price_cents: 0 }),
      request('same', { quoted_price_cents: 90000 }),
      request('from-before'),
      request('without-price', { quoted_price_cents: null }),
    ]
    expect((await getPending()).map((row) => [row.price_cents, row.current_price_cents])).toEqual([
      [60000, 90000], [0, 90000], [90000, null], [90000, null], [90000, null],
    ])
  })

  it('are all of them, of whatever month and however many, without the answered ones', async () => {
    fake.tables.public_bookings = [
      ...Array.from({ length: 150 }, (_, index) => request(`r${index}`, { requested_date: '2026-12-01' })),
      ...['confirmed', 'rejected', 'cancelled'].map((status) => request(status, { status })),
      request('of-another-clinic', { clinic_id: 'another' }),
    ]
    expect(await getPending()).toHaveLength(150)
  })

  it('say which ones have their hour behind', async () => {
    fake.tables.public_bookings = [
      request('last-year', { requested_date: '2025-06-22' }),
      request('this-morning', { requested_date: '2026-06-10', requested_time: '11:45' }),
      request('this-afternoon', { requested_date: '2026-06-10', requested_time: '12:15' }),
    ]
    const over = (await getPending()).filter((row) => row.is_over).map((row) => row.id)
    expect(over).toEqual(['last-year', 'this-morning'])
  })

  it('come without the contact for whoever can not see the patients', async () => {
    fake.tables.public_bookings = [request('r1')]
    fake.permissions = ['treatments.view']
    expect(await getPending()).toMatchObject([{ patient_name: 'Eva Sol', patient_phone: null, patient_email: null }])
  })
})

describe('what has to be known before confirming one', () => {
  it('is who has that hour, be it an appointment or another request that is still on time', async () => {
    fake.tables.treatments = [
      inClinic({ id: 't1', patient_id: 'ana', service_id: 'cleaning', treatment_date: '2026-06-22', treatment_time: '09:45', duration_minutes: 30, status: 'scheduled' }),
      inClinic({ id: 'cancelled', patient_id: 'ana', treatment_date: '2026-06-22', treatment_time: '10:00', duration_minutes: 30, status: 'cancelled' }),
    ]
    fake.tables.public_bookings = [request('r1'), request('r2', { patient_name: 'Raúl Luna', requested_time: '10:30' })]

    const { data } = await check('r1')

    expect(data.status).toBe('pending')
    expect(data.conflicts).toMatchObject([
      { appointmentId: 't1', patientName: 'Ana López Ríos', startTime: '09:45', endTime: '10:15' },
      { appointmentId: 'public_booking:r2', patientName: 'Raúl Luna', startTime: '10:30', endTime: '11:15' },
    ])
  })

  it('is that somebody answered it, and not that its own appointment has the hour', async () => {
    fake.tables.treatments = [
      inClinic({ id: 't1', service_id: 'cleaning', treatment_date: '2026-06-22', treatment_time: '10:00', duration_minutes: 45, status: 'scheduled' }),
    ]
    fake.tables.public_bookings = [request('r1', { status: 'confirmed', treatment_id: 't1' })]

    expect((await check('r1')).data).toEqual({ status: 'confirmed', conflicts: [], patients: [], costs_missing: false })
  })

  it('is that the clinic did not say yet what a minute costs', async () => {
    fake.tables.public_bookings = [request('r1')]
    expect((await check('r1')).data.costs_missing).toBe(true)

    add('fixed_costs', { id: 'rent', amount_cents: 768000 })
    expect((await check('r1')).data.costs_missing).toBe(true)

    add('settings_time', { id: 'schedule', work_days: 20, hours_per_day: 8, real_pct: 80 })
    expect((await check('r1')).data.costs_missing).toBe(false)
  })

  it('is only for whoever can confirm, and of their own clinic', async () => {
    fake.tables.public_bookings = [request('r1'), request('r2', { clinic_id: 'another' })]
    expect((await check('r2')).status).toBe(404)
    fake.permissions = ['treatments.view', 'patients.view']
    expect((await check('r1')).status).toBe(403)
  })
})
