// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

type Row = Record<string, any>

const tables: Record<string, Row[]> = {}
let clock = 0
let failOnce: string | null = null
let beforeSaving: (table: string) => void = () => {}

vi.mock('next/headers', () => ({ cookies: () => ({ get: () => undefined }) }))
vi.mock('@/lib/clinic', () => ({
  resolveClinicContext: async () => ({ clinicId: CLINIC, userId: 'u' }),
}))
vi.mock('@/lib/permissions', () => ({ forbiddenIfMissingPermission: async () => null }))
vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: {} }))
vi.mock('@/lib/sms/service', () => ({}))
vi.mock('@/lib/data-backend', () => ({
  shouldReturnConvexData: () => true,
  shouldUseConvexOnlyWritePath: () => true,
}))
vi.mock('@/lib/convex/server', () => ({
  listConvexDocumentsByClinic: async (table: string, clinicId: string) =>
    (tables[table] ?? []).filter((row) => row.clinic_id === clinicId),
  listConvexTable: async (table: string) => tables[table] ?? [],
  getConvexDocumentByLegacyId: async (table: string, id: string) => {
    const row = (tables[table] ?? []).find((candidate) => candidate.id === id)
    return row ? { ...row } : null
  },
  upsertConvexDocumentByLegacyId: async (table: string, id: string, row: Row) => {
    fail(table)
    beforeSaving(table)
    const existing = (tables[table] ??= []).find((candidate) => candidate.id === id)
    if (existing) Object.assign(existing, row)
    else tables[table].push({ ...row, _creationTime: ++clock })
    return { updated: existing !== undefined }
  },
  patchConvexDocumentByLegacyId: async (table: string, id: string, patch: Row) => {
    fail(table)
    Object.assign((tables[table] ?? []).find((row) => row.id === id) ?? {}, patch)
  },
  deleteConvexDocumentByLegacyId: async (table: string, id: string) => {
    tables[table] = tables[table].filter((row) => row.id !== id)
  },
}))

function fail(table: string) {
  if (failOnce !== table) return
  failOnce = null
  throw new Error('connection lost')
}

import { PATCH } from './[id]/route'

const CLINIC = '11111111-1111-4111-8111-111111111111'
const BOOKING = '22222222-2222-4222-8222-222222222222'

const answer = async (action: 'confirm' | 'reject', id = BOOKING) => {
  const response = await PATCH(
    new NextRequest(`http://localhost/api/bookings/${id}`, { method: 'PATCH', body: JSON.stringify({ action }) }),
    { params: { id } }
  )
  return { status: response.status, ...(await response.json()) }
}
const confirm = (id?: string) => answer('confirm', id)
const askedBy = (contact: Row) => Object.assign(tables.public_bookings[0], contact)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-06-10T18:00:00Z'))
  vi.spyOn(console, 'error').mockImplementation(() => {})
  for (const table of Object.keys(tables)) delete tables[table]
  failOnce = null
  beforeSaving = () => {}
  tables.patients = [
    { id: 'ana', clinic_id: CLINIC, first_name: 'Ana', last_name: 'López Ríos', email: 'ana@example.com', phone: '722 123 4567' },
  ]
  tables.services = [{ id: 'cleaning', clinic_id: CLINIC, name: 'Limpieza', est_minutes: 30, price_cents: 90000 }]
  tables.public_bookings = [{
    id: BOOKING,
    clinic_id: CLINIC,
    service_id: 'cleaning',
    patient_id: null,
    patient_name: 'Eva Sol',
    patient_email: null,
    patient_phone: '5550001111',
    requested_date: '2026-06-22',
    requested_time: '10:00',
    status: 'pending',
  }]
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('confirming a request from the public page', () => {
  it('makes one appointment and one patient when two people confirm it at once', async () => {
    const answers = await Promise.all([confirm(), confirm()])

    expect(answers.map(({ status }) => status)).toEqual([200, 200])
    expect(tables.treatments).toHaveLength(1)
    expect(tables.patients.map((row) => row.first_name)).toEqual(['Ana', 'Eva'])
    expect(tables.public_bookings[0]).toMatchObject({ status: 'confirmed', treatment_id: tables.treatments[0].id })
  })

  it('can be tried again when it was left halfway', async () => {
    failOnce = 'public_bookings'

    expect((await confirm()).status).toBe(500)
    expect(await confirm()).toMatchObject({ status: 200, data: { status: 'confirmed' } })
    expect(tables.treatments).toHaveLength(1)
    expect(tables.patients).toHaveLength(2)
  })

  it('keeps what was charged and changed in the appointment when it is confirmed again', async () => {
    failOnce = 'public_bookings'
    await confirm()
    const [saved] = tables.treatments
    Object.assign(saved, { treatment_time: '12:00', amount_paid_cents: 10000, pending_balance_cents: 80000 })
    // Somebody else took the hour it had
    tables.treatments.push({ ...saved, id: 'other', treatment_time: '10:00' })

    expect(await confirm()).toMatchObject({ status: 200, patient_id: saved.patient_id, data: { status: 'confirmed', treatment_id: saved.id } })
    expect(saved).toMatchObject({ treatment_time: '12:00', amount_paid_cents: 10000, pending_balance_cents: 80000 })
  })

  it('does not undo what was corrected in the new record before confirming again', async () => {
    failOnce = 'treatments'
    expect((await confirm()).status).toBe(500)
    const corrected = { last_name: 'Solís', phone: '55 5000 2222', notes: 'Alergia a la penicilina' }
    Object.assign(tables.patients[1], corrected)

    const { patient_id } = await confirm()

    expect(tables.patients).toHaveLength(2)
    expect(tables.patients[1]).toMatchObject({ id: patient_id, ...corrected })
  })

  it('makes no appointment on top of one that took the hour at that same moment', async () => {
    tables.treatments = []
    beforeSaving = (table) => {
      if (table !== 'treatments') return
      beforeSaving = () => {}
      tables.treatments.push({
        id: 'just-made', clinic_id: CLINIC, treatment_date: '2026-06-22', treatment_time: '10:15',
        duration_minutes: 30, status: 'scheduled', _creationTime: ++clock,
      })
    }

    expect(await confirm()).toMatchObject({
      status: 409, error: 'appointment_conflict', conflicts: [{ appointmentId: 'just-made' }],
    })
    expect(tables.treatments.map(({ id }) => id)).toEqual(['just-made'])
    expect(tables.public_bookings[0].status).toBe('pending')
  })

  it('can not be rejected once it has its appointment', async () => {
    failOnce = 'public_bookings'
    await confirm()

    expect(await answer('reject')).toMatchObject({ status: 409 })
    expect(tables.public_bookings[0].status).toBe('pending')
  })

  it('makes no appointment for a time that is over', async () => {
    // It is 12:00 on the 10th in Mexico
    askedBy({ requested_date: '2026-06-10', requested_time: '11:30' })
    expect(await confirm()).toMatchObject({ status: 409, error: 'booking_time_passed' })
    expect(tables.treatments).toBeUndefined()

    askedBy({ requested_time: '12:30' })
    expect((await confirm()).status).toBe(200)
  })

  it('still refuses a time that somebody else has', async () => {
    tables.treatments = [{ id: 't', clinic_id: CLINIC, patient_id: 'ana', treatment_date: '2026-06-22', treatment_time: '09:45', duration_minutes: 30, status: 'scheduled' }]

    expect(await confirm()).toMatchObject({ status: 409, error: 'appointment_conflict' })
    expect(tables.patients).toHaveLength(1)
  })
})

describe('whose record the appointment goes to', () => {
  it('knows the patient, however they write their contact', async () => {
    askedBy({ patient_name: 'ANA LOPEZ', patient_phone: '+52 7221234567' })
    expect((await confirm()).patient_id).toBe('ana')
  })

  it('knows the patient by the phone when the email is another one', async () => {
    askedBy({ patient_name: 'Ana', patient_email: 'nueva@example.com', patient_phone: '7221234567' })
    expect((await confirm()).patient_id).toBe('ana')
  })

  it('does not lose the email that another patient already has', async () => {
    askedBy({ patient_name: 'Luz López', patient_email: 'ana@example.com', patient_phone: null })
    await confirm()
    expect(tables.patients[1]).toMatchObject({ first_name: 'Luz', email: null })
    expect(tables.treatments[0].notes).toBe('ana@example.com')
  })

  it('does not put a son in the record of his mother, who lent him her phone and email', async () => {
    askedBy({ patient_name: 'Luis López', patient_email: 'Ana@example.com', patient_phone: '7221234567' })

    const { patient_id } = await confirm()

    expect(tables.patients).toHaveLength(2)
    // One email can not be of two patients, and the request keeps it
    expect(tables.patients[1]).toMatchObject({ id: patient_id, first_name: 'Luis', phone: '7221234567', email: null })
  })

  it('knows the daughter who asks again with the email of her mother', async () => {
    const [first] = tables.public_bookings
    const daughter = { patient_name: 'Luz López', patient_email: 'ana@example.com', patient_phone: null }
    tables.public_bookings.push(
      { ...first, ...daughter, id: 'second', requested_time: '12:00' },
      { ...first, ...daughter, id: 'of-a-brother', patient_name: 'Leo López', requested_time: '13:00' }
    )
    askedBy(daughter)

    const { patient_id } = await confirm()

    expect((await confirm('second')).patient_id).toBe(patient_id)
    expect([patient_id, 'ana']).not.toContain((await confirm('of-a-brother')).patient_id)
    expect(tables.patients.map((row) => row.first_name)).toEqual(['Ana', 'Luz', 'Leo'])
  })

  it('still knows her when the appointment of that first request was deleted', async () => {
    const [first] = tables.public_bookings
    const daughter = { patient_name: 'Luz López', patient_email: 'ana@example.com', patient_phone: null }
    tables.public_bookings.push({ ...first, ...daughter, id: 'second', requested_time: '12:00' })
    askedBy(daughter)
    const { patient_id } = await confirm()
    tables.treatments = []
    askedBy({ status: 'cancelled', treatment_id: null })

    expect((await confirm('second')).patient_id).toBe(patient_id)
  })

  it('takes neither the father nor the son when it could be both, even if one asked before', async () => {
    const [first] = tables.public_bookings
    tables.patients = ['García', 'López'].map((last_name) => (
      { id: last_name, clinic_id: CLINIC, first_name: 'José', last_name: `Pérez ${last_name}`, phone: '7221234567' }
    ))
    tables.public_bookings.push({ ...first, id: 'second', patient_name: 'José Pérez', patient_phone: '7221234567', requested_time: '12:00' })
    askedBy({ patient_name: 'José Pérez López', patient_phone: '7221234567' })

    expect((await confirm()).patient_id).toBe('López')
    expect(['García', 'López']).not.toContain((await confirm('second')).patient_id)
  })

  it('does not trust the link of the request either, when it could be the mother or the daughter', async () => {
    const [first] = tables.public_bookings
    // The page could only see the mother, who has the email
    tables.patients = [
      { id: 'mother', clinic_id: CLINIC, first_name: 'Ana', last_name: 'López Ruiz', email: 'ana@example.com' },
      { id: 'daughter', clinic_id: CLINIC, first_name: 'Ana', last_name: 'López Díaz' },
    ]
    const asked = { patient_name: 'Ana López', patient_email: 'ana@example.com', patient_phone: null }
    tables.public_bookings.push({ ...first, ...asked, id: 'before', status: 'confirmed', patient_id: 'daughter' })
    askedBy({ ...asked, patient_id: 'mother' })

    expect(['mother', 'daughter']).not.toContain((await confirm()).patient_id)
  })

  it('knows by the link the patient whose phone was corrected since they asked', async () => {
    askedBy({ patient_id: 'ana', patient_name: 'Ana López', patient_phone: '722 000 0000' })
    expect((await confirm()).patient_id).toBe('ana')
  })

  it.each(['phone', 'email'])('fills in the %s their record was missing', async (field) => {
    tables.patients[0][field] = null
    askedBy({ patient_name: 'Ana López', patient_email: 'ana@example.com', patient_phone: '722 123 4567' })
    await confirm()

    expect(tables.patients).toMatchObject([{ email: 'ana@example.com', phone: '722 123 4567' }])
    expect(tables.treatments[0].notes).toBeNull()
  })

  it('leaves another phone in the notes of the appointment, without replacing the one of the record', async () => {
    askedBy({ patient_name: 'Ana López', patient_email: 'Ana.Nueva@example.com', patient_phone: '+52 722 123 4567' })
    await confirm()
    expect(tables.treatments[0].notes).toBe('Ana.Nueva@example.com')

    tables.treatments = []
    askedBy({ status: 'pending', patient_email: 'ana@example.com', patient_phone: '55 8765 0599', patient_notes: 'Me duele una muela' })
    await confirm()
    expect(tables.treatments[0].notes).toBe('Me duele una muela\nTel. 55 8765 0599')
    expect(tables.patients).toMatchObject([{ email: 'ana@example.com', phone: '722 123 4567' }])
  })

  it('looks again when the request points to a relative', async () => {
    askedBy({ patient_id: 'ana', patient_name: 'Luis López', patient_phone: '7221234567' })
    expect((await confirm()).patient_id).not.toBe('ana')
  })

  it('leaves the first visit for when it happens, and knows the patient since they asked', async () => {
    // 20:30 on the 5th in Mexico
    askedBy({ created_at: '2026-06-06T02:30:00.000Z' })

    const { patient_id } = await confirm()

    expect(tables.patients.find((row) => row.id === patient_id)).toMatchObject({
      first_visit_date: null,
      acquisition_date: '2026-06-05',
    })
  })

  it('makes a new record when the one of the request was deleted', async () => {
    askedBy({ patient_id: 'deleted' })

    const { patient_id } = await confirm()

    expect(tables.patients.find((row) => row.id === patient_id)).toMatchObject({ first_name: 'Eva' })
  })
})
