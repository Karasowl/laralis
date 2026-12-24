// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

type Row = Record<string, any>

const tables: Record<string, Row[]> = {}
let clock = 0
/** Something that keeps a request from being written yet */
let beforeUpsert: (row: Row) => Promise<void> = async () => {}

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
    await beforeUpsert(row)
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

import { GET } from '../availability/route'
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

/** Free times that the page offers that day */
const times = async (form = '') => {
  const query = `clinic_id=${CLINIC}&service_id=${SERVICE}&date=2026-06-22&request_id=${form}`
  const { data } = await (await GET(new NextRequest(`http://localhost/api/public/availability?${query}`))).json()
  return data.slots.filter((slot: Row) => slot.available).map((slot: Row) => slot.time)
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-06-19T18:00:00Z'))
  push.mockClear()
  beforeUpsert = async () => {}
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

  it('is not saved with a phone that is missing a digit, which nobody could call', async () => {
    expect((await book({ patient_phone: '722123456' })).status).toBe(400)
    expect(tables.public_bookings ?? []).toHaveLength(0)
  })

  it('needs a phone or an email, whichever they want, and the phone when the clinic asks for it', async () => {
    expect((await book({ patient_phone: null })).status).toBe(400)
    expect((await book({ patient_phone: undefined, patient_email: null })).status).toBe(400)
    expect(tables.public_bookings ?? []).toHaveLength(0)
    expect((await book({ patient_phone: null, patient_email: 'eva@example.com' })).status).toBe(201)

    tables.clinics[0].booking_config.require_phone = true
    const byEmail = { request_id: OTHER_FORM, requested_time: '11:00', patient_email: 'eva@example.com' }
    expect((await book({ ...byEmail, patient_phone: null })).status).toBe(400)
    expect((await book(byEmail)).status).toBe(201)
  })

  it('keeps the price of the service at that moment, whatever the browser says', async () => {
    tables.services[0].price_cents = 60000
    await book({ price_cents: 1, quoted_price_cents: 1 })
    expect(tables.public_bookings).toMatchObject([{ quoted_price_cents: 60000 }])

    // The same form, with the price that it had on screen
    tables.services[0].price_cents = 70000
    await book({ patient_phone: '7229876543' })
    expect(tables.public_bookings).toMatchObject([{ quoted_price_cents: 60000, patient_phone: '7229876543' }])

    // The answer got lost, and the page that they opened again already showed a lower one
    tables.services[0].price_cents = 50000
    await book()
    expect(tables.public_bookings).toMatchObject([{ quoted_price_cents: 50000 }])

    tables.services[0].price_cents = 70000
    await book({ request_id: OTHER_FORM, requested_time: '11:00' })
    delete tables.services[0].price_cents
    await book({ request_id: undefined, requested_time: '12:00' })
    expect(tables.public_bookings.map((row) => row.quoted_price_cents)).toEqual([50000, 70000, null])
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

  it('takes a service added in the app, which does not say whether it is active', async () => {
    delete tables.services[0].is_active
    expect((await book()).status).toBe(201)

    tables.services[0].is_active = false
    expect((await book({ request_id: OTHER_FORM, requested_time: '11:00' })).status).toBe(400)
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

  it('moves the request when another time is chosen, because nobody saw the first one saved', async () => {
    tables.services[0].est_minutes = 60
    await book()

    // The new hour overlaps the first one, which is their own
    expect(await book({ requested_time: '10:30' })).toMatchObject({ status: 201, data: { requested_time: '10:30' } })
    expect(tables.public_bookings).toMatchObject([{ requested_time: '10:30', status: 'pending' }])
    expect(await book({ request_id: OTHER_FORM, requested_time: '09:30' })).toMatchObject({ status: 201 })
  })

  it('takes another time as another request when the clinic already answered the first one', async () => {
    await book()
    tables.public_bookings[0].status = 'confirmed'

    expect(await book({ requested_time: '11:00' })).toMatchObject({ status: 201 })
    expect(tables.public_bookings).toMatchObject([{ requested_time: '10:00' }, { requested_time: '11:00' }])
  })

  describe('when it is sent again after the clinic rejected it', () => {
    beforeEach(async () => {
      await book()
      Object.assign(tables.public_bookings[0], { status: 'rejected', rejection_reason: 'Ese día no abrimos' })
      push.mockClear()
    })

    it('reaches the clinic as a new one', async () => {
      expect(await book({ attempt: 2, patient_phone: '7229876543' })).toMatchObject({ status: 201 })

      expect(tables.public_bookings).toMatchObject([
        { status: 'pending', rejection_reason: null, patient_phone: '7229876543', requested_time: '10:00' },
      ])
      expect(push).toHaveBeenCalledTimes(1)
    })

    it('goes behind whoever asked for that time since', async () => {
      await book({ request_id: OTHER_FORM })

      expect(await book({ attempt: 2 })).toMatchObject({ status: 409, code: 'slot_taken' })
      expect(tables.public_bookings.map((row) => row.status)).toEqual(['rejected', 'pending'])
    })

    it.each([
      ['before', [OTHER_FORM, FORM]],
      ['after', [FORM, OTHER_FORM]],
    ])('leaves only one when somebody else asks for it at that moment, just %s', async (_name, forms) => {
      const answers = await Promise.all(forms.map((request_id) => book({ request_id, attempt: 2 })))

      expect(answers.map(({ status }) => status).sort()).toEqual([201, 409])
      expect(tables.public_bookings.filter((row) => row.status === 'pending')).toHaveLength(1)
    })
  })

  it('still offers their own time to whoever goes back to look, and to nobody else', async () => {
    await book()

    expect(await times(FORM)).toContain('10:00')
    expect(await times(OTHER_FORM)).not.toContain('10:00')
    expect(await times()).not.toContain('10:00')
  })

  describe('when a try that hung arrives after the one that replaced it', () => {
    const late = { attempt: 1 }
    const last = { attempt: 2, requested_time: '10:30', patient_phone: '7229876543' }

    it.each([
      ['another time', late],
      ['the phone from before', { ...late, requested_time: '10:30', patient_phone: '7220000000' }],
    ])('does not bring back %s', async (_name, old) => {
      const { data } = await book(last)

      expect(await book(old)).toMatchObject({ status: 201, data: { id: data.id, requested_time: '10:30' } })
      expect(tables.public_bookings).toMatchObject([{ requested_time: '10:30', patient_phone: '7229876543' }])
    })

    it.each([
      ['first', [late, last]],
      ['second', [last, late]],
    ])('leaves the last one when both arrive at once, the late one %s', async (_name, tries) => {
      tables.services[0].est_minutes = 60

      const answers = await Promise.all(tries.map((one) => book(one)))

      expect(answers.map(({ status }) => status)).toEqual([201, 201])
      expect(tables.public_bookings).toMatchObject([{ requested_time: '10:30', patient_phone: '7229876543' }])
    })

    it('corrects the phone when both ask for the same time at once', async () => {
      const again = { attempt: 2, patient_phone: '7229876543' }
      for (const tries of [[late, again], [again, late]]) {
        tables.public_bookings = []
        await Promise.all(tries.map((one) => book(one)))
        expect(tables.public_bookings).toMatchObject([{ requested_time: '10:00', patient_phone: '7229876543' }])
      }
    })

    it('keeps the corrected phone when the first try is written after the second one ended', async () => {
      tables.patients = [{ id: 'eva', clinic_id: CLINIC, first_name: 'Eva', last_name: 'Sol', phone: '7229876543' }]
      let write = () => {}
      const isWriting = new Promise<void>((begin) => {
        beforeUpsert = async (row) => {
          if (row.request_attempt === 1) await new Promise<void>((resolve) => { write = resolve; begin() })
        }
      })

      const first = book(late)
      await isWriting
      const second = await book({ attempt: 2, patient_phone: '7229876543' })
      write()

      expect(await first).toMatchObject({ status: 201, data: { id: second.data.id } })
      expect(tables.public_bookings).toMatchObject([
        { requested_time: '10:00', status: 'pending', patient_phone: '7229876543', patient_id: 'eva', request_attempt: 2 },
      ])
      expect(push).toHaveBeenCalledTimes(1)
    })
  })

  it('links the request to the patient who has that phone, not to a relative who uses it', async () => {
    tables.patients = [{ id: 'eva', clinic_id: CLINIC, first_name: 'Eva', last_name: 'Sol', phone: '7221234567' }]

    await book()
    await book({ request_id: OTHER_FORM, patient_name: 'Leo Sol', requested_time: '11:00' })

    expect(tables.public_bookings.map((row) => row.patient_id)).toEqual(['eva', null])
  })

  describe('in a clinic that wants 15 minutes between appointments', () => {
    const visit = (treatment_time: string) => (
      { id: treatment_time, clinic_id: CLINIC, treatment_date: '2026-06-22', treatment_time, duration_minutes: 45, status: 'scheduled' }
    )

    beforeEach(() => { tables.clinics[0].booking_config.buffer_minutes = 15 })

    it('leaves them next to an appointment, and says the same when somebody asks for that time anyway', async () => {
      tables.treatments = [visit('09:45')]
      const offered = await times()
      expect(offered.slice(0, 3)).toEqual(['09:00', '10:45', '11:00'])

      for (const requested_time of ['09:15', '10:30']) {
        expect(offered).not.toContain(requested_time)
        expect(await book({ requested_time })).toMatchObject({ status: 409, code: 'slot_taken' })
      }
      expect(await book({ requested_time: '10:45' })).toMatchObject({ status: 201 })
    })

    it('leaves them next to another request, also when both are sent at once', async () => {
      const answers = await Promise.all([book(), book({ request_id: OTHER_FORM, requested_time: '10:30' })])
      expect(answers.map(({ status }) => status).sort()).toEqual([201, 409])

      expect(await book({ request_id: OTHER_FORM, requested_time: '10:45' })).toMatchObject({ status: 201 })
      expect(tables.public_bookings.map((row) => row.requested_time)).toEqual(['10:00', '10:45'])
    })
  })

  it('keeps only one of two people who book the same time at once', async () => {
    const answers = await Promise.all([book(), book({ request_id: OTHER_FORM })])

    expect(answers.map(({ status }) => status).sort()).toEqual([201, 409])
    expect(tables.public_bookings).toHaveLength(1)
  })
})
