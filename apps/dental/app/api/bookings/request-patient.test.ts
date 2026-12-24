// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  BOOKING, add, askedAlso, askedBy, check, confirm, confirmFor, fake, remove, rowsOf, startFake, stopFake,
} from './bookings.test-helper'

vi.mock('next/headers', async () => (await import('./bookings.test-helper')).modules.headers)
vi.mock('@/lib/clinic', async () => (await import('./bookings.test-helper')).modules.clinic)
vi.mock('@/lib/permissions', async () => (await import('./bookings.test-helper')).modules.permissions)
vi.mock('@/lib/data-backend', async () => (await import('./bookings.test-helper')).modules.backend)
vi.mock('@/lib/convex/server', async () => (await import('./bookings.test-helper')).modules.convexServer)
vi.mock('@/lib/convex/client', async () => (await import('./bookings.test-helper')).modules.convexClient)
vi.mock('@/lib/snapshots/row-batch', async () => (await import('./bookings.test-helper')).modules.rowBatch)
vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: {} }))
vi.mock('@/lib/sms/service', () => ({}))

beforeEach(startFake)
afterEach(stopFake)

const CHOICE_NEEDED = { status: 409, error: 'patient_choice_needed' }
const maria = { id: 'maria', first_name: 'María', last_name: 'López', phone: '55 1234 5678', email: 'maria@example.com' }
const optionsOf = async (id?: string) => (await check(id)).data.patients.map((option: { id: string }) => option.id)

describe('the record that the app knows by itself', () => {
  it.each([
    ['ANA LOPEZ RIOS', '+52 7221234567', null],
    ['López Ríos Ana', null, 'ANA@example.com '],
  ])('is the only one with that contact and that whole name, however they write it (%s)', async (patient_name, patient_phone, patient_email) => {
    askedBy({ patient_name, patient_phone, patient_email })
    expect(await optionsOf()).toEqual([])
    expect((await confirm()).patient_id).toBe('ana')
  })

  it('is found by the phone when the email is another one', async () => {
    askedBy({ patient_name: 'Ana López Ríos', patient_email: 'nueva@example.com', patient_phone: '7221234567' })
    expect((await confirm()).patient_id).toBe('ana')
  })

  it('is told from another with the same name by its contact', async () => {
    add('patients', { id: 'other', first_name: 'Ana', last_name: 'Lopez Rios', phone: '55 9999 0000' })
    askedBy({ patient_name: 'Ana López Ríos', patient_phone: '7221234567' })
    expect(await optionsOf()).toEqual([])
    expect((await confirm()).patient_id).toBe('ana')
  })

  it('is found by the link when the phone was corrected since they asked', async () => {
    askedBy({ patient_id: 'ana', patient_name: 'Ana López Ríos', patient_phone: '722 000 0000' })
    expect((await confirm()).patient_id).toBe('ana')
  })

  it('is a new one for a son whose mother lent him her phone and email, also when the request points to her', async () => {
    askedBy({ patient_id: 'ana', patient_name: 'Luis López', patient_email: 'Ana@example.com', patient_phone: '7221234567' })
    expect(await optionsOf()).toEqual([])

    const { patient_id } = await confirm()

    expect(fake.tables.patients).toHaveLength(2)
    // One email can not be of two patients, and the request keeps it
    expect(fake.tables.patients[1]).toMatchObject({ id: patient_id, first_name: 'Luis', phone: '7221234567', email: null })
  })

  it('is hers when a daughter asks again with the email of her mother', async () => {
    const daughter = { patient_name: 'Luz López', patient_email: 'ana@example.com', patient_phone: null }
    askedBy(daughter)
    askedAlso('second', { requested_time: '12:00' })
    askedAlso('of-a-brother', { patient_name: 'Leo López', requested_time: '13:00' })

    const { patient_id } = await confirm()

    expect((await confirm('second')).patient_id).toBe(patient_id)
    expect([patient_id, 'ana']).not.toContain((await confirm('of-a-brother')).patient_id)
    expect(fake.tables.patients.map((row) => row.first_name)).toEqual(['Ana', 'Luz', 'Leo'])
  })

  it('is still hers when the appointment of that first request was deleted', async () => {
    askedBy({ patient_name: 'Luz López', patient_email: 'ana@example.com', patient_phone: null })
    askedAlso('second', { requested_time: '12:00' })
    const { patient_id } = await confirm()
    fake.tables.treatments = []
    askedBy({ status: 'cancelled', treatment_id: null })

    expect((await confirm('second')).patient_id).toBe(patient_id)
  })

  it('is a new one when the one of the request was deleted', async () => {
    askedBy({ patient_id: 'deleted' })
    const { patient_id } = await confirm()
    expect(fake.tables.patients.find((row) => row.id === patient_id)).toMatchObject({ first_name: 'Eva' })
  })
})

describe('the record that a person has to choose', () => {
  const asked = { patient_name: 'María Elena López', patient_phone: '55 1234 5678' }

  beforeEach(() => {
    add('patients', maria)
    askedBy(asked)
  })

  it('is asked for when the name is only part of the other one, and nothing is saved until then', async () => {
    expect(await confirm()).toMatchObject(CHOICE_NEEDED)

    expect(rowsOf('treatments')).toEqual([])
    expect(fake.tables.patients).toHaveLength(2)
    expect(fake.tables.public_bookings[0]).toMatchObject({ status: 'pending', patient_id: null })
  })

  it('comes with what tells it from the others', async () => {
    add('treatments',
      { id: 'old', patient_id: 'maria', treatment_date: '2025-03-04', status: 'completed' },
      { id: 'last', patient_id: 'maria', treatment_date: '2026-02-10', status: 'completed' },
      { id: 'cancelled', patient_id: 'maria', treatment_date: '2026-05-01', status: 'cancelled' },
      { id: 'of-ana', patient_id: 'ana', treatment_date: '2026-06-01', status: 'completed' },
    )

    expect((await check()).data.patients).toEqual([
      { id: 'maria', name: 'María López', phone: '55 1234 5678', email: 'maria@example.com', appointments: 2, last_appointment: '2026-02-10' },
    ])
  })

  it('comes without its contact for whoever can not see the patients', async () => {
    fake.permissions = ['treatments.view', 'treatments.create']
    expect((await check()).data.patients).toEqual([
      { id: 'maria', name: 'María López', phone: null, email: null, appointments: 0, last_appointment: null },
    ])
    expect((await confirmFor('maria')).patient_id).toBe('maria')
  })

  it('gets the appointment, and keeps its own name', async () => {
    expect(await confirmFor('maria')).toMatchObject({ status: 200, patient_id: 'maria' })

    expect(fake.tables.treatments).toMatchObject([{ patient_id: 'maria', status: 'scheduled' }])
    expect(fake.tables.public_bookings[0]).toMatchObject({ status: 'confirmed', patient_id: 'maria' })
    expect(fake.tables.patients).toHaveLength(2)
    expect(fake.tables.patients[1]).toMatchObject(maria)
  })

  it('is a new one when they say so, and the next time the app knows it', async () => {
    askedAlso('second', { requested_time: '12:00' })
    const { patient_id } = await confirmFor(null)

    expect(patient_id).not.toBe('maria')
    expect(fake.tables.patients[2]).toMatchObject({ id: patient_id, first_name: 'María', last_name: 'Elena López', phone: '55 1234 5678' })
    expect(await optionsOf('second')).toEqual([])
    expect((await confirm('second')).patient_id).toBe(patient_id)
  })

  it('does not become two when a colleague made the new one while they were choosing', async () => {
    askedAlso('second', { requested_time: '12:00' })
    const { patient_id } = await confirmFor(null)
    expect((await confirmFor(null, 'second')).patient_id).toBe(patient_id)
  })

  it.each([
    ['is not one of the possible ones', 'ana'],
    ['is of another clinic', 'foreign'],
  ])('is asked for again when the one that was sent %s', async (_case, patient_id) => {
    add('patients', { ...maria, id: 'foreign', clinic_id: 'another' })
    expect(await confirmFor(patient_id)).toMatchObject(CHOICE_NEEDED)
    expect(rowsOf('treatments')).toEqual([])
  })

  it.each(['long before', 'right before'])('is asked for again when somebody deleted it %s saving', async (moment) => {
    if (moment === 'long before') remove('patients', 'maria')
    else fake.beforeSaving = () => remove('patients', 'maria')

    expect(await confirmFor('maria')).toMatchObject(CHOICE_NEEDED)
    expect(rowsOf('treatments')).toEqual([])
    expect(fake.tables.patients.map((row) => row.id)).toEqual(['ana'])
    expect(fake.tables.public_bookings[0].status).toBe('pending')

    // Nobody is like her any more
    expect((await confirm()).status).toBe(200)
  })

  it('is one of the two records with the same name and phone', async () => {
    add('patients', { ...maria, id: 'twin', first_name: 'Maria', last_name: 'Lopez', email: null })
    askedBy({ patient_name: 'María López' })

    expect(await optionsOf()).toEqual(['maria', 'twin'])
    expect(await confirm()).toMatchObject(CHOICE_NEEDED)
    expect((await confirmFor('twin')).patient_id).toBe('twin')
  })

  it('may also be one with the same name and another phone, so no second one like it is made in silence', async () => {
    askedBy({ patient_name: 'Maria Lopez', patient_phone: '55 0000 0000' })
    askedAlso('partly', { patient_name: 'María Elena López', requested_time: '12:00' })

    expect(await optionsOf()).toEqual(['maria'])
    expect(await confirm()).toMatchObject(CHOICE_NEEDED)
    // With another phone, a name that is only part of the other says nothing
    expect(await optionsOf('partly')).toEqual([])
  })

  it('is neither the father nor the son when it could be both, even if one asked before', async () => {
    fake.tables.patients = []
    add('patients', ...['García', 'López'].map((last_name) => (
      { id: last_name, first_name: 'José', last_name: `Pérez ${last_name}`, phone: '7221234567' }
    )))
    askedBy({ patient_name: 'José Pérez López', patient_phone: '7221234567' })
    askedAlso('second', { patient_name: 'José Pérez', requested_time: '12:00' })

    expect((await confirm()).patient_id).toBe('López')
    expect((await optionsOf('second')).sort()).toEqual(['García', 'López'])
    expect(await confirm('second')).toMatchObject(CHOICE_NEEDED)
  })

  it('is not what the link of the request says, when it could be the mother or the daughter', async () => {
    fake.tables.patients = []
    // The page could only see the mother, who has the email
    add('patients',
      { id: 'mother', first_name: 'Ana', last_name: 'López Ruiz', email: 'ana@example.com' },
      { id: 'daughter', first_name: 'Ana', last_name: 'López Díaz' },
    )
    askedBy({ patient_name: 'Ana López', patient_email: 'ana@example.com', patient_phone: null, patient_id: 'mother' })
    askedAlso('before', { status: 'confirmed', patient_id: 'daughter' })

    expect((await optionsOf()).sort()).toEqual(['daughter', 'mother'])
    expect(await confirm()).toMatchObject(CHOICE_NEEDED)
  })
})

describe('what the record gets', () => {
  it.each(['phone', 'email'])('is the %s that it was missing', async (field) => {
    fake.tables.patients[0][field] = null
    askedBy({ patient_name: 'Ana López Ríos', patient_email: 'ana@example.com', patient_phone: '722 123 4567' })
    await confirm()

    expect(fake.tables.patients).toMatchObject([{ email: 'ana@example.com', phone: '722 123 4567' }])
    expect(fake.tables.treatments[0].notes).toBeNull()
  })

  it('is not another phone or email, which stay in the notes of the appointment', async () => {
    askedBy({ patient_name: 'Ana López Ríos', patient_email: 'Ana.Nueva@example.com', patient_phone: '+52 722 123 4567' })
    await confirm()
    expect(fake.tables.treatments[0].notes).toBe('Ana.Nueva@example.com')

    fake.tables.treatments = []
    askedBy({ status: 'pending', patient_email: 'ana@example.com', patient_phone: '55 8765 0599', patient_notes: 'Me duele una muela' })
    await confirm()
    expect(fake.tables.treatments[0].notes).toBe('Me duele una muela\nTel. 55 8765 0599')
    expect(fake.tables.patients).toMatchObject([{ email: 'ana@example.com', phone: '722 123 4567' }])
  })

  it('is not the email that another patient already has', async () => {
    askedBy({ patient_name: 'Luz López', patient_email: 'ana@example.com', patient_phone: null })
    await confirm()
    expect(fake.tables.patients[1]).toMatchObject({ first_name: 'Luz', email: null })
    expect(fake.tables.treatments[0].notes).toBe('ana@example.com')
  })

  it('leaves the first visit for when it happens, and knows the patient since they asked', async () => {
    // 20:30 on the 5th in Mexico
    askedBy({ created_at: '2026-06-06T02:30:00.000Z' })
    const { patient_id } = await confirm()

    expect(fake.tables.patients.find((row) => row.id === patient_id)).toMatchObject({
      first_visit_date: null,
      acquisition_date: '2026-06-05',
    })
  })
})
