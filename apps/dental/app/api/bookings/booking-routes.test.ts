// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BOOKING, CLINIC, add, answer, askedAlso, askedBy, check, confirm, fake, remove, rowsOf, startFake, stopFake } from './bookings.test-helper'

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

describe('confirming a request from the public page', () => {
  it('makes an appointment that nobody has paid yet', async () => {
    const { status, data } = await confirm()

    expect(status).toBe(200)
    expect(data).toMatchObject({ status: 'confirmed', confirmed_by: 'u', treatment_id: fake.tables.treatments[0].id })
    expect(fake.tables.treatments).toMatchObject([{
      patient_id: fake.tables.patients[1].id, treatment_date: '2026-06-22', treatment_time: '10:00', duration_minutes: 30,
      status: 'scheduled', price_cents: 90000, amount_paid_cents: 0, pending_balance_cents: 90000, is_paid: false,
    }])
  })

  it.each([
    ['the price that the patient saw, although it went up since', 60000, 60000],
    ['the price that the patient saw, although it went down since', 120000, 120000],
    ['nothing to charge when the page said that it was free', 0, 0],
    ['the price of today when nobody saved the one from that day', undefined, 90000],
    ['the price of today when the service had none that day', null, 90000],
  ])('makes it with %s', async (_name, quoted_price_cents, expected) => {
    askedBy({ quoted_price_cents })
    expect((await confirm()).status).toBe(200)
    expect(fake.tables.treatments).toMatchObject([{
      price_cents: expected, pending_balance_cents: expected, amount_paid_cents: 0, status: 'scheduled',
      snapshot_costs: { price_cents: expected, priceCents: expected },
    }])
  })

  it('is possible before the clinic says what a minute costs, and then it goes with the cost of today', async () => {
    askedAlso('second', { patient_name: 'Raúl Luna', patient_phone: '5550002222', requested_time: '11:00' })
    expect((await confirm()).status).toBe(200)

    add('fixed_costs', { id: 'rent', amount_cents: 768000 })
    add('settings_time', { id: 'schedule', work_days: 20, hours_per_day: 8, real_pct: 80 })
    expect((await confirm('second')).status).toBe(200)

    expect(fake.tables.treatments).toMatchObject([
      { fixed_cost_per_minute_cents: 0, snapshot_costs: { total_cost_cents: 0 } },
      { fixed_cost_per_minute_cents: 100, snapshot_costs: { total_cost_cents: 3000 } },
    ])
  })

  it('makes one appointment and one patient when two people confirm it at once', async () => {
    const answers = await Promise.all([confirm(), confirm()])

    expect(answers.map(({ status }) => status).sort()).toEqual([200, 409])
    expect(answers.find(({ status }) => status === 409)).toMatchObject({ error: 'already_answered', booking_status: 'confirmed' })
    expect(fake.tables.treatments).toHaveLength(1)
    expect(fake.tables.patients.map((row) => row.first_name)).toEqual(['Ana', 'Eva'])
    expect(fake.tables.public_bookings[0]).toMatchObject({ status: 'confirmed', treatment_id: fake.tables.treatments[0].id })
  })

  it('saves nothing when the connection is lost, and can be tried again', async () => {
    fake.lostConnection = 'before'
    expect((await confirm()).status).toBe(500)
    expect(rowsOf('treatments')).toEqual([])
    expect(fake.tables.patients).toHaveLength(1)
    expect(fake.tables.public_bookings[0].status).toBe('pending')

    fake.lostConnection = null
    expect(await confirm()).toMatchObject({ status: 200, data: { status: 'confirmed' } })
  })

  it('does not undo what was charged and corrected since, when its answer got lost and it is confirmed again', async () => {
    fake.lostConnection = 'after'
    expect((await confirm()).status).toBe(500)
    const charged = { treatment_time: '12:00', amount_paid_cents: 10000, pending_balance_cents: 80000 }
    const corrected = { last_name: 'Solís', notes: 'Alergia a la penicilina' }
    Object.assign(fake.tables.treatments[0], charged)
    Object.assign(fake.tables.patients[1], corrected)

    fake.lostConnection = null
    expect(await confirm()).toMatchObject({ status: 409, error: 'already_answered', booking_status: 'confirmed' })
    expect(fake.tables.treatments).toMatchObject([charged])
    expect(fake.tables.patients[1]).toMatchObject(corrected)
  })

  it('goes on waiting when somebody took the hour at that same moment, and is confirmed for the same record later', async () => {
    askedAlso('tuesday', { requested_date: '2026-06-23' })
    fake.beforeSaving = () => {
      add('treatments', {
        id: 'just-made', treatment_date: '2026-06-22', treatment_time: '10:15', duration_minutes: 30, status: 'scheduled',
      })
    }

    expect(await confirm()).toMatchObject({
      status: 409, error: 'appointment_conflict', conflicts: [{ appointmentId: 'just-made' }],
    })
    expect(fake.tables.treatments.map(({ id }) => id)).toEqual(['just-made'])
    expect(fake.tables.public_bookings[0]).toMatchObject({ status: 'pending', patient_id: null, treatment_id: null, confirmed_at: null })

    // The record stays, because another appointment of the same person may have it by now
    expect((await confirm('tuesday')).status).toBe(200)
    Object.assign(fake.tables.patients[1], { notes: 'Alergia a la penicilina' })
    remove('treatments', 'just-made')
    expect((await confirm()).status).toBe(200)
    expect(fake.tables.patients).toMatchObject([{ first_name: 'Ana' }, { first_name: 'Eva', notes: 'Alergia a la penicilina' }])
    expect(fake.tables.treatments.map((row) => row.patient_id)).toEqual([fake.tables.patients[1].id, fake.tables.patients[1].id])
  })

  it('goes to another record when the patient corrects who is coming after the first one stayed', async () => {
    fake.beforeSaving = () => add('treatments', {
      id: 'just-made', treatment_date: '2026-06-22', treatment_time: '10:15', duration_minutes: 30, status: 'scheduled',
    })
    expect((await confirm()).status).toBe(409)
    remove('treatments', 'just-made')

    askedBy({ patient_name: 'Leo Sol' })
    expect((await confirm()).status).toBe(200)
    const [leo] = fake.tables.patients.filter((row) => row.first_name === 'Leo')
    expect(leo).toMatchObject({ last_name: 'Sol', phone: '5550001111' })
    expect(fake.tables.treatments).toMatchObject([{ patient_id: leo.id }])
  })

  it.each(['confirm', 'reject'] as const)('leaves alone the appointment that it had when a late try of the form brings it back and somebody goes to %s it', async (action) => {
    await confirm()
    const [appointment] = fake.tables.treatments
    askedBy({ status: 'pending', patient_id: null, treatment_id: null, confirmed_at: null })
    // It does not fight for the hour with its own appointment
    expect((await check()).data).toMatchObject({ status: 'pending', conflicts: [] })

    const charged = { patient_id: 'ana', treatment_time: '12:00', amount_paid_cents: 10000, pending_balance_cents: 80000 }
    Object.assign(appointment, charged)
    expect(await answer(action)).toMatchObject({ status: 409, error: 'already_answered', booking_status: 'confirmed' })
    expect(fake.tables.treatments).toHaveLength(1)
    expect(fake.tables.treatments[0]).toMatchObject(charged)
    expect(fake.tables.public_bookings[0]).toMatchObject({ status: 'confirmed', patient_id: 'ana', treatment_id: appointment.id })
  })

  it('gets another appointment when somebody takes back the one that it had at that same moment', async () => {
    await confirm()
    const [{ id }] = fake.tables.treatments
    askedBy({ status: 'pending', treatment_id: null })
    fake.beforeSaving = () => remove('treatments', id)

    expect(await confirm()).toMatchObject({ status: 200, data: { status: 'confirmed', treatment_id: id } })
    expect(fake.tables.treatments).toMatchObject([{ id, treatment_time: '10:00', status: 'scheduled' }])
  })

  it('makes no appointment for a time that is over', async () => {
    // It is 12:00 on the 10th in Mexico
    askedBy({ requested_date: '2026-06-10', requested_time: '11:30' })
    expect(await confirm()).toMatchObject({ status: 409, error: 'booking_time_passed' })
    expect(rowsOf('treatments')).toEqual([])

    askedBy({ requested_time: '12:30' })
    expect((await confirm()).status).toBe(200)
  })

  it('still refuses a time that somebody else has', async () => {
    fake.tables.treatments = [{ id: 't', clinic_id: CLINIC, patient_id: 'ana', treatment_date: '2026-06-22', treatment_time: '09:45', duration_minutes: 30, status: 'scheduled' }]

    expect(await confirm()).toMatchObject({ status: 409, error: 'appointment_conflict' })
    expect(fake.tables.patients).toHaveLength(1)
  })

  it('lets the clinic choose one of two requests for the same hour, and then the other one does not fit', async () => {
    askedAlso('second', { patient_name: 'Raúl Luna', patient_phone: '5550002222' })

    expect((await confirm('second')).status).toBe(200)
    expect(await confirm()).toMatchObject({ status: 409, error: 'appointment_conflict', conflicts: [{ patientName: 'Raúl Luna' }] })
    expect((await answer('reject')).status).toBe(200)
  })

  it('does not know the requests of another clinic', async () => {
    askedBy({ clinic_id: 'another' })
    expect((await confirm()).status).toBe(404)
    expect((await answer('reject')).status).toBe(404)
    expect(fake.tables.public_bookings[0].status).toBe('pending')
  })
})

describe('rejecting a request from the public page', () => {
  it('asks for the same permission as confirming it', async () => {
    await answer('reject')
    await confirm()
    expect(fake.askedPermissions).toEqual(['treatments.create', 'treatments.create'])
  })

  it('can not be confirmed afterwards, nor rejected once it has its appointment', async () => {
    expect(await answer('reject')).toMatchObject({ status: 200, data: { status: 'rejected' } })
    expect(await confirm()).toMatchObject({ status: 409, error: 'already_answered', booking_status: 'rejected' })
    expect(rowsOf('treatments')).toEqual([])

    askedBy({ status: 'pending' })
    await confirm()
    expect(await answer('reject')).toMatchObject({ status: 409, error: 'already_answered', booking_status: 'confirmed' })
    expect(fake.tables.public_bookings[0].status).toBe('confirmed')
  })

  it.each([
    ['confirm', 'reject', 'rejected', 0],
    ['reject', 'confirm', 'confirmed', 1],
  ] as const)('keeps the first answer when one is about to %s it and somebody else is faster to %s it', async (slow, fast, status, appointments) => {
    fake.beforeSaving = () => answer(fast)

    expect(await answer(slow)).toMatchObject({ status: 409, error: 'already_answered', booking_status: status })
    expect(fake.tables.public_bookings[0].status).toBe(status)
    expect(rowsOf('treatments')).toHaveLength(appointments)
    // The patient of a request that ends rejected is not left behind either
    expect(fake.tables.patients).toHaveLength(1 + appointments)
  })

  it('says that it is not there any more when the patient just asked for another hour', async () => {
    fake.beforeSaving = () => remove('public_bookings', BOOKING)
    expect((await answer('reject')).status).toBe(404)
  })
})
