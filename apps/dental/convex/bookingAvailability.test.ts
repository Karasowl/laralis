// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest'
import { answerRequest } from './bookingAvailability'
import { createFakeCtx, runHandler } from './lib/fakeDb.test-helper'

const secret = 'test-secret'
const request = { id: 'r1', legacyId: 'r1', clinic_id: 'a', patient_name: 'Eva Sol', status: 'pending' }
const confirmation = {
  secret,
  clinicId: 'a',
  requestId: 'r1',
  changes: { status: 'confirmed', treatment_id: 't1' },
  rows: [
    { table: 'patients', legacyId: 'p1', row: { phone: '5550001' } },
    { table: 'treatments', legacyId: 't1', row: { clinic_id: 'a', patient_id: 'p1', status: 'scheduled' } },
  ],
}

beforeEach(() => {
  process.env.CONVEX_AUTH_BRIDGE_SECRET = secret
})

describe('answering a request from the public page', () => {
  it('saves the appointment with the answer, and only what is new of a patient that was there', async () => {
    const ctx = createFakeCtx({ public_bookings: [request], patients: [{ id: 'p1', legacyId: 'p1', first_name: 'Eva' }] })

    expect(await runHandler(answerRequest, ctx, confirmation)).toEqual({ answered: true, status: 'confirmed' })
    expect(ctx.stored.public_bookings).toMatchObject([{ patient_name: 'Eva Sol', status: 'confirmed', treatment_id: 't1' }])
    expect(ctx.stored.patients).toMatchObject([{ first_name: 'Eva', phone: '5550001' }])
    expect(ctx.stored.treatments).toMatchObject([{ id: 't1', legacyId: 't1', legacyTable: 'treatments', patient_id: 'p1' }])
  })

  it('saves a new patient with the appointment', async () => {
    const ctx = createFakeCtx({ public_bookings: [request] })
    const [, appointment] = confirmation.rows
    const patient = { table: 'patients', legacyId: 'p1', row: { clinic_id: 'a', first_name: 'Eva' } }

    expect(await runHandler(answerRequest, ctx, { ...confirmation, rows: [patient, appointment] })).toMatchObject({ answered: true })
    expect(ctx.stored.patients).toMatchObject([{ id: 'p1', clinic_id: 'a', first_name: 'Eva' }])
  })

  it('never writes a new row over one that was already there', async () => {
    const charged = { id: 't1', legacyId: 't1', clinic_id: 'a', patient_id: 'p1', treatment_time: '12:00', amount_paid_cents: 5000 }
    const corrected = { id: 'p1', legacyId: 'p1', clinic_id: 'a', first_name: 'Eva', last_name: 'Solís' }
    const ctx = createFakeCtx({ public_bookings: [request], patients: [corrected], treatments: [charged] })
    const [, appointment] = confirmation.rows
    const patient = { table: 'patients', legacyId: 'p1', row: { clinic_id: 'a', first_name: 'Eva', last_name: 'Sol' } }

    expect(await runHandler(answerRequest, ctx, { ...confirmation, rows: [patient, appointment] })).toMatchObject({ answered: true })
    expect(ctx.stored.treatments).toEqual([expect.objectContaining({ ...charged })])
    expect(ctx.stored.treatments[0]).not.toHaveProperty('status')
    expect(ctx.stored.patients).toMatchObject([corrected])
  })

  it('stays without an answer when the patient that it was going to was deleted', async () => {
    const ctx = createFakeCtx({ public_bookings: [request] })
    const [, appointment] = confirmation.rows

    for (const rows of [confirmation.rows, [appointment]]) {
      expect(await runHandler(answerRequest, ctx, { ...confirmation, rows })).toEqual({ answered: false, status: 'pending' })
    }
    expect(ctx.stored).toEqual({ public_bookings: [expect.objectContaining({ status: 'pending' })] })
  })

  it('is not confirmed without its appointment, which comes with the answer or was there from before', async () => {
    const ctx = createFakeCtx({ public_bookings: [request] })
    const again = { ...confirmation, rows: [] }
    expect(await runHandler(answerRequest, ctx, again)).toEqual({ answered: false, status: 'pending' })
    expect(ctx.stored.public_bookings).toMatchObject([{ status: 'pending' }])

    ctx.stored.treatments = [{ _id: 'treatments:9', _creationTime: 9, legacyId: 't1', treatment_time: '12:00' }]
    expect(await runHandler(answerRequest, ctx, again)).toEqual({ answered: true, status: 'confirmed' })
    expect(ctx.stored.treatments).toMatchObject([{ treatment_time: '12:00' }])
  })

  it.each(['confirmed', 'rejected', 'cancelled'])('saves nothing of an answer to one that is already %s', async (status) => {
    const ctx = createFakeCtx({ public_bookings: [{ ...request, status }] })

    expect(await runHandler(answerRequest, ctx, confirmation)).toEqual({ answered: false, status })
    expect(ctx.stored).toEqual({ public_bookings: [expect.objectContaining({ status })] })
  })

  it('does not know the requests of another clinic, nor the ones that are not there', async () => {
    const ctx = createFakeCtx({ public_bookings: [request] })
    const unknown = { answered: false, status: null }

    expect(await runHandler(answerRequest, ctx, { ...confirmation, clinicId: 'b' })).toEqual(unknown)
    expect(await runHandler(answerRequest, ctx, { ...confirmation, requestId: 'r2' })).toEqual(unknown)
    expect(ctx.stored.public_bookings).toMatchObject([{ status: 'pending' }])
    expect(ctx.stored.treatments).toBeUndefined()
  })

  it('only answers to the server of the app', async () => {
    const ctx = createFakeCtx({ public_bookings: [request] })
    await expect(runHandler(answerRequest, ctx, { ...confirmation, secret: 'other' })).rejects.toThrow('Unauthorized')
    expect(ctx.stored.public_bookings).toMatchObject([{ status: 'pending' }])
  })
})
