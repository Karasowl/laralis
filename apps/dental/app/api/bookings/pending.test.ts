// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

type Row = Record<string, any>

const tables: Record<string, Row[]> = {}
let permissions: string[] = []

vi.mock('next/headers', () => ({ cookies: () => ({ get: () => undefined }) }))
vi.mock('@/lib/clinic', () => ({ resolveClinicContext: async () => ({ clinicId: 'a', userId: 'u' }) }))
vi.mock('@/lib/permissions', () => {
  const userHasPermission = async (_userId: string, _clinicId: string, permission: string) => permissions.includes(permission)
  return {
    userHasPermission,
    forbiddenIfMissingPermission: async (userId: string, clinicId: string, permission: string) =>
      (await userHasPermission(userId, clinicId, permission)) ? null : Response.json({ error: 'Forbidden' }, { status: 403 }),
  }
})
vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: {} }))
vi.mock('@/lib/sms/service', () => ({}))
vi.mock('@/lib/data-backend', () => ({ shouldReturnConvexData: () => true, shouldUseConvexOnlyWritePath: () => true }))
vi.mock('@/lib/convex/server', () => ({
  listConvexDocumentsByClinic: async (table: string, clinicId: string) =>
    (tables[table] ?? []).filter((row) => row.clinic_id === clinicId),
  getConvexDocumentByLegacyId: async (table: string, id: string) => (tables[table] ?? []).find((row) => row.id === id) ?? null,
}))

import { GET as listBookings } from './route'
import { GET as checkBooking } from './[id]/route'

const getPending = async (): Promise<Row[]> => {
  const response = await listBookings(new NextRequest('http://localhost/api/bookings?status=pending'))
  return (await response.json()).data
}
const check = (id: string) =>
  checkBooking(new NextRequest(`http://localhost/api/bookings/${id}`), { params: { id } })

const request = (id: string, over: Row = {}): Row => ({
  id, clinic_id: 'a', service_id: 'cleaning', status: 'pending', patient_name: 'Eva Sol', patient_phone: '5550001111',
  patient_email: 'eva@example.com', patient_notes: 'Me duele una muela', requested_date: '2026-06-22', requested_time: '10:00:00',
  created_at: '2026-06-09T18:00:00.000Z', ip_address: '10.0.0.1', user_agent: 'Phone', utm_source: 'ads', ...over,
})

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  // 12:00 in Mexico
  vi.setSystemTime(new Date('2026-06-10T18:00:00Z'))
  permissions = ['treatments.view', 'treatments.create', 'patients.view']
  for (const table of Object.keys(tables)) delete tables[table]
  tables.services = [{ id: 'cleaning', clinic_id: 'a', name: 'Limpieza', est_minutes: 30, price_cents: 90000 }]
  tables.public_booking_services = [{ id: 'x', clinic_id: 'a', service_id: 'cleaning', custom_duration_minutes: 45 }]
})

afterEach(() => vi.useRealTimers())

describe('the requests that nobody answered', () => {
  it('come with what the calendar shows, and nothing about the browser of whoever asked', async () => {
    tables.public_bookings = [request('r1')]

    expect(await getPending()).toEqual([{
      id: 'r1', status: 'pending', patient_name: 'Eva Sol', patient_phone: '5550001111', patient_email: 'eva@example.com',
      patient_notes: 'Me duele una muela', requested_date: '2026-06-22', requested_time: '10:00', minutes: 45,
      service_name: 'Limpieza', price_cents: 90000, created_at: '2026-06-09T18:00:00.000Z', is_over: false,
    }])
  })

  it('are all of them, of whatever month and however many, without the answered ones', async () => {
    tables.public_bookings = [
      ...Array.from({ length: 150 }, (_, index) => request(`r${index}`, { requested_date: '2026-12-01' })),
      ...['confirmed', 'rejected', 'cancelled'].map((status) => request(status, { status })),
      request('of-another-clinic', { clinic_id: 'b' }),
    ]
    expect(await getPending()).toHaveLength(150)
  })

  it('say which ones have their hour behind', async () => {
    tables.public_bookings = [
      request('last-year', { requested_date: '2025-06-22' }),
      request('this-morning', { requested_date: '2026-06-10', requested_time: '11:45' }),
      request('this-afternoon', { requested_date: '2026-06-10', requested_time: '12:15' }),
    ]
    const over = (await getPending()).filter((row) => row.is_over).map((row) => row.id)
    expect(over).toEqual(['last-year', 'this-morning'])
  })

  it('come without the contact for whoever can not see the patients', async () => {
    tables.public_bookings = [request('r1')]
    permissions = ['treatments.view']
    expect(await getPending()).toMatchObject([{ patient_name: 'Eva Sol', patient_phone: null, patient_email: null }])
  })
})

describe('what has to be known before confirming one', () => {
  it('is who has that hour, be it an appointment or another request that is still on time', async () => {
    tables.patients = [{ id: 'ana', clinic_id: 'a', first_name: 'Ana', last_name: 'Ríos' }]
    tables.treatments = [
      { id: 't1', clinic_id: 'a', patient_id: 'ana', service_id: 'cleaning', treatment_date: '2026-06-22', treatment_time: '09:45', duration_minutes: 30, status: 'scheduled' },
      { id: 'cancelled', clinic_id: 'a', patient_id: 'ana', treatment_date: '2026-06-22', treatment_time: '10:00', duration_minutes: 30, status: 'cancelled' },
    ]
    tables.public_bookings = [request('r1'), request('r2', { patient_name: 'Raúl Luna', requested_time: '10:30' })]

    const { data } = await (await check('r1')).json()

    expect(data.status).toBe('pending')
    expect(data.conflicts).toMatchObject([
      { appointmentId: 't1', patientName: 'Ana Ríos', startTime: '09:45', endTime: '10:15' },
      { appointmentId: 'public_booking:r2', patientName: 'Raúl Luna', startTime: '10:30', endTime: '11:15' },
    ])
  })

  it('is that somebody answered it, and not that its own appointment has the hour', async () => {
    tables.treatments = [
      { id: 't1', clinic_id: 'a', service_id: 'cleaning', treatment_date: '2026-06-22', treatment_time: '10:00', duration_minutes: 45, status: 'scheduled' },
    ]
    tables.public_bookings = [request('r1', { status: 'confirmed', treatment_id: 't1' })]

    expect(await (await check('r1')).json()).toEqual({ data: { status: 'confirmed', conflicts: [] } })
  })

  it('is only for whoever can confirm, and of their own clinic', async () => {
    tables.public_bookings = [request('r1'), request('r2', { clinic_id: 'b' })]
    expect((await check('r2')).status).toBe(404)
    permissions = ['treatments.view', 'patients.view']
    expect((await check('r1')).status).toBe(403)
  })
})
