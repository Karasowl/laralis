// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

type Row = Record<string, any>

const tables: Record<string, Row[]> = {}
let clock = 0

vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: {} }))
vi.mock('@/lib/email/service', () => ({ isConfirmationEnabled: () => false }))
vi.mock('@/lib/sms', () => ({}))
vi.mock('@/lib/whatsapp', () => ({}))
vi.mock('@/lib/notifications/retry-queue', () => ({}))
const push = vi.fn(async () => ({ attempted: 0, failed: 0, results: [] }))
vi.mock('@/lib/notifications/qa', () => ({
  getPushNotificationServiceForRequest: () => ({ sendNotificationToClinic: push }),
}))
vi.mock('@/lib/data-backend', () => ({
  shouldReturnConvexData: () => true,
  shouldUseConvexOnlyWritePath: () => true,
}))
vi.mock('@/lib/convex/server', () => ({
  listConvexDocumentsByClinic: async (table: string, clinicId: string) =>
    (tables[table] ?? []).filter((row) => row.clinic_id === clinicId),
  getConvexDocumentByLegacyId: async (table: string, id: string) =>
    (tables[table] ?? []).find((row) => row.id === id) ?? null,
  upsertConvexDocumentByLegacyId: async (table: string, id: string, row: Row) => {
    const existing = (tables[table] ??= []).find((candidate) => candidate.id === id)
    if (existing) Object.assign(existing, row)
    else tables[table].push({ ...row, _creationTime: ++clock })
  },
  patchConvexDocumentByLegacyId: async (table: string, id: string, patch: Row) => {
    Object.assign((tables[table] ?? []).find((row) => row.id === id) ?? {}, patch)
  },
  deleteConvexDocumentByLegacyId: async (table: string, id: string) => {
    tables[table] = (tables[table] ?? []).filter((row) => row.id !== id)
  },
}))

import { POST } from './route'

const CLINIC = '11111111-1111-4111-8111-111111111111'
const SERVICE = '22222222-2222-4222-8222-222222222222'
const FORM = '55555555-5555-4555-8555-555555555555'
const OTHER_FORM = '66666666-6666-4666-8666-666666666666'

const book = async (extra: Row = {}) => {
  const response = await POST(new NextRequest('http://localhost/api/public/book', {
    method: 'POST',
    body: JSON.stringify({
      request_id: FORM,
      clinic_id: CLINIC,
      service_id: SERVICE,
      patient_name: 'Eva Sol',
      patient_phone: '722 123 4567',
      requested_date: '2026-06-22',
      requested_time: '10:00',
      ...extra,
    }),
  }))
  return { status: response.status, ...(await response.json()) }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-06-19T18:00:00Z'))
  push.mockClear()
  for (const table of Object.keys(tables)) delete tables[table]
  tables.clinics = [{
    id: CLINIC,
    name: 'Consultorio de prueba',
    booking_config: { enabled: true, max_advance_days: 60, min_advance_hours: 2, slot_duration_minutes: 30, working_hours: { monday: { start: '09:00', end: '18:00' } } },
  }]
  tables.services = [{ id: SERVICE, clinic_id: CLINIC, name: 'Limpieza', est_minutes: 30, is_active: true }]
  tables.public_booking_services = [{ id: 'p1', clinic_id: CLINIC, service_id: SERVICE, is_active: true }]
})

afterEach(() => {
  vi.useRealTimers()
})

describe('booking from the public page', () => {
  it('answers the same when the form is sent again because the first answer got lost', async () => {
    const first = await book()
    const again = await book()

    expect(first.status).toBe(201)
    expect(again).toMatchObject({ status: 201, data: { id: first.data.id, status: 'pending', requested_time: '10:00' } })
    expect(tables.public_bookings).toHaveLength(1)
    expect(push).toHaveBeenCalledTimes(1)
  })

  it('keeps the phone that was corrected before sending it again', async () => {
    await book()
    await book({ patient_phone: '7229876543' })

    expect(tables.public_bookings).toMatchObject([{ patient_phone: '7229876543', requested_time: '10:00' }])

    tables.public_bookings[0].status = 'confirmed'
    await book({ patient_phone: '7220000000' })
    expect(tables.public_bookings).toMatchObject([{ patient_phone: '7229876543' }])
  })

  it('looks for the patient again when the name was corrected before sending it again', async () => {
    tables.patients = [{ id: 'eva', clinic_id: CLINIC, first_name: 'Eva', last_name: 'Sol', phone: '7221234567' }]

    await book()
    await book({ patient_name: 'Leo Sol' })
    expect(tables.public_bookings).toMatchObject([{ patient_name: 'Leo Sol', patient_id: null }])

    await book()
    expect(tables.public_bookings).toMatchObject([{ patient_name: 'Eva Sol', patient_id: 'eva' }])
  })

  it('is not possible in a clinic that was turned off', async () => {
    tables.clinics[0].is_active = false

    expect((await book()).status).toBe(404)
    expect(tables.public_bookings).toBeUndefined()
  })

  it('does not take spaces for the notes that the clinic requires', async () => {
    tables.clinics[0].booking_config.require_notes = true

    expect(await book({ patient_notes: '   ' })).toMatchObject({ status: 400 })
    expect(await book({ patient_notes: ' Dolor ' })).toMatchObject({ status: 201 })
    expect(tables.public_bookings).toMatchObject([{ patient_notes: 'Dolor' }])
  })

  it('still tells somebody else that the time is taken', async () => {
    await book()

    expect(await book({ request_id: OTHER_FORM })).toMatchObject({ status: 409, code: 'slot_taken' })
    expect(await book({ request_id: undefined })).toMatchObject({ status: 409, code: 'slot_taken' })
    expect(tables.public_bookings).toHaveLength(1)
  })

  it('takes another time as another request', async () => {
    await book()

    expect(await book({ requested_time: '11:00' })).toMatchObject({ status: 201, data: { requested_time: '11:00' } })
    expect(tables.public_bookings).toHaveLength(2)
  })

  it('links the request to the patient who has that phone, not to a relative who uses it', async () => {
    tables.patients = [{ id: 'eva', clinic_id: CLINIC, first_name: 'Eva', last_name: 'Sol', phone: '7221234567' }]

    await book()
    await book({ patient_name: 'Leo Sol', requested_time: '11:00' })

    expect(tables.public_bookings.map((row) => row.patient_id)).toEqual(['eva', null])
  })

  it('keeps only one of two people who book the same time at once', async () => {
    const answers = await Promise.all([book(), book({ request_id: OTHER_FORM })])

    expect(answers.map(({ status }) => status).sort()).toEqual([201, 409])
    expect(tables.public_bookings).toHaveLength(1)
  })
})
