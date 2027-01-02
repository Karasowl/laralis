// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

type Row = Record<string, any>

const tables: Record<string, Row[]> = {}
let clock = 0
let missingPermissions: string[] = []
/** What the query in Convex answers for a page of the list */
let convexPage: Row = {}
/** Something that happens while a change, or a new row, is on its way to the database */
let beforePatch = async () => {}
let beforeUpsert = async () => {}

vi.mock('next/headers', () => ({ cookies: () => ({ get: () => undefined }) }))
vi.mock('@/lib/clinic', () => ({
  // Without a clinic in the request it is the one of the cookie
  resolveClinicContext: async ({ requestedClinicId }: { requestedClinicId?: string | null }) =>
    ({ clinicId: requestedClinicId || CLINIC, userId: 'u' }),
}))
vi.mock('@/lib/permissions', () => ({
  forbiddenIfMissingPermission: async (_userId: string, _clinicId: string, permission: string) =>
    missingPermissions.includes(permission) ? Response.json({ error: 'Forbidden' }, { status: 403 }) : null,
}))
vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: {} }))
vi.mock('@/lib/supabase/server', () => ({ createClient: () => ({}) }))
vi.mock('@/lib/google-calendar', () => ({}))
vi.mock('@/lib/email/service', () => ({}))
vi.mock('@/lib/sms/service', () => ({}))
const { push } = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock('@/lib/notifications/qa', () => ({ getPushNotificationServiceForRequest: () => ({ sendNotificationToClinic: push }) }))
vi.mock('@/lib/data-backend', () => ({
  shouldReturnConvexData: () => true,
  shouldUseConvexOnlyWritePath: () => true,
  shouldWriteConvexData: () => true,
}))
const convex = () => convexOnTables(tables, () => beforePatch())
vi.mock('@/lib/convex/client', () => ({ getConvexBridgeSecret: () => 'test', getConvexHttpClient: () => convex() }))
vi.mock('@/lib/convex/server', () => ({
  getConvexHttpClient: () => convex(),
  listConvexDocumentsByClinic: async (table: string, clinicId: string) =>
    (tables[table] ?? []).filter((row) => row.clinic_id === clinicId),
  listConvexTable: async (table: string) => tables[table] ?? [],
  getConvexDocumentByLegacyId: async (table: string, id: string) => {
    const row = (tables[table] ?? []).find((candidate) => candidate.id === id)
    return row ? { ...row } : null
  },
  getConvexTreatmentsPage: async () => convexPage,
  upsertConvexDocumentByLegacyId: async (table: string, id: string, row: Row) => {
    await beforeUpsert()
    const existing = (tables[table] ??= []).find((candidate) => candidate.id === id)
    if (existing) Object.assign(existing, row)
    else tables[table].push({ ...row, _creationTime: ++clock })
    return { updated: existing !== undefined }
  },
  patchConvexDocumentByLegacyId: async (table: string, id: string, patch: Row) => {
    await beforePatch()
    Object.assign((tables[table] ?? []).find((row) => row.id === id) ?? {}, patch)
  },
  deleteConvexDocumentByLegacyId: async (table: string, id: string) => {
    tables[table] = (tables[table] ?? []).filter((row) => row.id !== id)
  },
}))

import { createTreatmentListPage } from '@/convex/treatmentList'
import { convexOnTables } from '@/tests/helpers/convex-on-tables'
import { GET, POST } from './route'
import { DELETE, PUT } from './[id]/route'
import { POST as ASK } from './check-conflicts/route'
import { POST as PAY } from './[id]/payment/route'
import { PATCH as REFUND } from './[id]/refund/route'

const CLINIC = '11111111-1111-4111-8111-111111111111'
const OTHER_CLINIC = '22222222-2222-4222-8222-222222222222'
const PATIENT = '33333333-3333-4333-8333-333333333333'
const OTHER_PATIENT = '77777777-7777-4777-8777-777777777777'
const FOREIGN_PATIENT = '44444444-4444-4444-8444-444444444444'
const THIRD_CLINIC = '66666666-6666-4666-8666-666666666666'
const FORM = '55555555-5555-4555-8555-555555555555'

const request = (method: string, body?: unknown, query = '') =>
  new NextRequest(`http://localhost/api/treatments${query}`, { method, body: body ? JSON.stringify(body) : undefined })
const on = (id: string) => ({ params: { id } })
const saved = (id: string) => tables.treatments.find((row) => row.id === id)

const appointment = (id: string, extra: Row = {}): Row => ({
  id,
  clinic_id: CLINIC,
  patient_id: PATIENT,
  service_id: 'cleaning',
  treatment_date: '2026-06-20',
  treatment_time: '10:00',
  duration_minutes: 60,
  status: 'scheduled',
  price_cents: 100000,
  amount_paid_cents: 40000,
  pending_balance_cents: 60000,
  is_paid: false,
  ...extra,
})
const create = (body: Row) => POST(request('POST', {
  patient_id: PATIENT,
  service_id: 'cleaning',
  treatment_date: '2026-06-20',
  treatment_time: '12:00',
  minutes: 30,
  price_cents: 90000,
  pending_balance_cents: 45000,
  amount_paid_cents: 45000,
  status: 'pending',
  ...body,
}))

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-06-10T18:00:00Z'))
  for (const table of Object.keys(tables)) delete tables[table]
  missingPermissions = []
  beforePatch = beforeUpsert = async () => {}
  push.mockReset().mockResolvedValue({ attempted: 1, sent: 1, failed: 0, skipped: 0 })
  convexPage = { data: [], pagination: { total: 0, truncated: false } }
  tables.patients = [
    { id: PATIENT, clinic_id: CLINIC, first_name: 'Ana', last_name: 'Ruiz' },
    { id: FOREIGN_PATIENT, clinic_id: OTHER_CLINIC, first_name: 'Luz', last_name: 'Vega' },
  ]
  tables.services = [{ id: 'cleaning', clinic_id: CLINIC, name: 'Limpieza', est_minutes: 30 }]
  // 160 hours a month, all of them real, for 9,600.00: 1.00 a minute. Two gloves of 5.00: 10.00
  tables.settings_time = [{ clinic_id: CLINIC, work_days: 20, hours_per_day: 8, real_pct: 1 }]
  tables.fixed_costs = [{ clinic_id: CLINIC, amount_cents: 960000 }]
  tables.supplies = [{ id: 'gloves', clinic_id: CLINIC, name: 'Guantes', price_cents: 50000, portions: 100 }]
  tables.service_supplies = [{ id: 'r1', service_id: 'cleaning', supply_id: 'gloves', qty: 2 }]
  tables.treatments = [appointment('booked')]
})

afterEach(() => {
  vi.useRealTimers()
})

describe('reading a page of the list', () => {
  const page = async () => (await GET(request('GET', undefined, '?paginated=true'))).json()

  it('finds the newest ones in a clinic with more than the query reads', async () => {
    expect(await page()).toMatchObject({ data: [], pagination: { total: 0 } })

    convexPage = { data: [], pagination: { total: 0, truncated: true } }

    expect(await page()).toMatchObject({
      data: [{ id: 'booked', patient: { first_name: 'Ana' }, service: { name: 'Limpieza' } }],
      pagination: { total: 1, truncated: false },
    })
  })

  it.each([
    ['the query of Convex', false],
    ['what the server reads by itself', true],
  ])('says of the money only what is owed to who may not see the reports, from %s', async (_name, truncated) => {
    tables.treatments.push(appointment('done', { status: 'completed', treatment_date: '2026-06-01' }))
    convexPage = { ...createTreatmentListPage({ rows: tables.treatments, filters: { today: '2026-06-10' }, page: 0, pageSize: 50, truncated }) }
    expect(await page()).toMatchObject({ filteredSummary: { totalRevenue: 100000 }, overallSummary: { totalRevenue: 100000 } })

    missingPermissions = ['financial_reports.view']
    const answer = await page()
    expect(answer.data).toHaveLength(2)
    expect(answer).not.toHaveProperty('filteredSummary')
    expect(answer.overallSummary).toEqual({ treatmentsWithBalance: 1, pendingBalanceCents: 60000, bookedBalanceCents: 60000 })
  })
})

describe('archived services', () => {
  it('rejects a stale form but allows it again once reactivated', async () => {
    tables.services[0].is_active = false
    const response = await create({})
    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({ code: 'service_archived' })
    expect(tables.treatments).toHaveLength(1)
    tables.services[0].is_active = true
    expect((await create({})).status).toBe(200)
  })

  it('returns the saved batch after archiving without adding rows or recalculating costs', async () => {
    const body = { request_id: FORM, status: 'completed', treatment_time: '', quantity: 2 }
    expect((await create(body)).status).toBe(200)
    const original = structuredClone(tables.treatments)
    tables.services[0].is_active = false
    tables.supplies[0].price_cents *= 2
    const retry = await create(body)
    expect(retry.status).toBe(200)
    expect(await retry.json()).toMatchObject({
      created_count: 2,
      data: original.slice(1).map(({ id, snapshot_costs, variable_cost_cents }) => ({ id, snapshot_costs, variable_cost_cents })),
    })
    expect((await create({ ...body, quantity: 3 })).status).toBe(409)
    expect(tables.treatments).toEqual(original)
  })

  it('can edit old notes but cannot switch another treatment to the archived service', async () => {
    const service_id = '99999999-9999-4999-8999-999999999999'
    tables.services.push({ id: service_id, clinic_id: CLINIC, is_active: false })
    const change = { service_id, _allow_service_change: true, notes: 'Revisión' }
    const response = await PUT(request('PUT', change), on('booked'))
    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({ code: 'service_archived' })
    expect(saved('booked')?.service_id).toBe('cleaning')
    tables.treatments[0].service_id = service_id
    expect((await PUT(request('PUT', change), on('booked'))).status).toBe(200)
    expect(saved('booked')).toMatchObject({ service_id, notes: 'Revisión', price_cents: 100000 })
  })
})

describe('creating a treatment', () => {
  it('saves the cost of the day, whatever the browser believes it is', async () => {
    const response = await create({ fixed_per_minute_cents: 1, variable_cost_cents: 1 })

    expect(response.status).toBe(200)
    const { data } = await response.json()
    expect(saved(data.id)).toMatchObject({
      clinic_id: CLINIC,
      status: 'scheduled',
      fixed_cost_per_minute_cents: 100,
      variable_cost_cents: 1000,
      price_cents: 90000,
      amount_paid_cents: 45000,
      pending_balance_cents: 45000,
      is_paid: false,
    })
  })

  it.each([
    ['an appointment, whatever it says that was paid', { status: 'pending', amount_paid_cents: 90000 }, 0],
    ['one that comes without a state', { status: undefined, amount_paid_cents: 90000 }, 0],
    ['an appointment that says nothing of its money', { status: 'scheduled', amount_paid_cents: undefined }, 0],
    ['an appointment with its deposit', { status: 'pending', amount_paid_cents: 20000 }, 20000],
    ['one that is born cancelled', { status: 'cancelled', amount_paid_cents: 90000, pending_balance_cents: 0 }, 0],
    ['one that is already done and paid', { status: 'completed', amount_paid_cents: 90000 }, 90000],
  ])('starts %s owing what nobody has charged', async (_name, body, paid) => {
    const response = await create({ pending_balance_cents: undefined, treatment_date: '2026-06-09', ...body })

    expect(response.status).toBe(200)
    expect(tables.treatments[1]).toMatchObject({ price_cents: 90000, amount_paid_cents: paid, pending_balance_cents: 90000 - paid })
  })

  it.each(['pending', 'completed'])('starts one that is %s owing everything when who creates it may not charge', async (status) => {
    missingPermissions = ['treatments.mark_paid']
    const response = await create({ status, treatment_date: '2026-06-09', amount_paid_cents: 90000, pending_balance_cents: 0 })

    expect(response.status).toBe(200)
    expect(tables.treatments[1]).toMatchObject({ amount_paid_cents: 0, pending_balance_cents: 90000, is_paid: false })
  })

  it('refuses an appointment that starts before the previous one ends', async () => {
    const response = await create({ treatment_time: '10:30' })

    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({
      error: 'appointment_conflict',
      conflicts: [{ appointmentId: 'booked', patientName: 'Ana Ruiz' }],
    })
    expect(tables.treatments).toHaveLength(1)
  })

  it('accepts the one that starts right when it ends', async () => {
    expect((await create({ treatment_time: '11:00' })).status).toBe(200)
  })

  it('refuses the first hour of a day when the one of the night before is still there', async () => {
    tables.treatments = [appointment('night', { treatment_date: '2026-06-19', treatment_time: '23:30', duration_minutes: 90 })]

    expect((await create({ treatment_time: '00:15' })).status).toBe(409)
    expect((await create({ treatment_time: '01:00' })).status).toBe(200)
    expect((await create({ treatment_date: '2026-06-18', treatment_time: '23:45' })).status).toBe(200)
  })

  it('accepts the hour of one that was refunded', async () => {
    tables.treatments = [appointment('booked', { is_refunded: true })]

    expect((await create({ treatment_time: '10:30' })).status).toBe(200)
  })

  it('refuses a patient of another clinic', async () => {
    const response = await create({ patient_id: FOREIGN_PATIENT })

    expect(response.status).toBe(404)
    expect(tables.treatments).toHaveLength(1)
  })

  it.each([
    ['an appointment', {}, 1],
    ['several treatments', { treatment_date: '2026-06-09', treatment_time: '', status: 'completed', quantity: 3 }, 3],
  ])('saves %s once when the same form is sent again after losing the connection', async (_name, body, count) => {
    const first = await create({ ...body, request_id: FORM })
    const second = await create({ ...body, request_id: FORM, price_cents: 95000 })

    expect([first.status, second.status]).toEqual([200, 200])
    expect(await second.json()).toMatchObject({ created_count: count })
    expect(tables.treatments).toHaveLength(1 + count)
    // What the person sees on screen now, not what was sent the first time
    expect(tables.treatments[1]).toMatchObject({ price_cents: 95000, pending_balance_cents: 45000 })
  })

  it.each([
    ['a price that was left empty', { price_cents: null, amount_paid_cents: 0, pending_balance_cents: 0 }],
    ['a balance that was left empty', { pending_balance_cents: '' }],
    ['more paid than the price', { amount_paid_cents: 500000, pending_balance_cents: undefined }],
    ['a payment and a balance that add up to more than the price', { amount_paid_cents: 90000 }],
    ['an hour that does not exist', { treatment_time: '25:99' }],
    ['a day that does not exist', { treatment_date: '2026-02-31' }],
  ])('refuses %s', async (_name, body) => {
    expect((await create(body)).status).toBe(400)
    expect(tables.treatments).toHaveLength(1)
  })

  it.each([
    ['the only one', {}, 0],
    ['one of several', { treatment_date: '2026-06-09', treatment_time: '', status: 'completed', quantity: 3 }, 1],
  ])('does not undo what was charged on %s before the form was sent again', async (_name, body, charged) => {
    await create({ ...body, request_id: FORM })
    const { id } = tables.treatments[1 + charged]
    vi.setSystemTime(new Date('2026-06-10T18:05:00Z'))
    await PAY(request('POST', { amount_cents: 45000 }), on(id))

    const again = await create({ ...body, request_id: FORM })

    expect(again.status).toBe(409)
    expect(await again.json()).toMatchObject({ code: 'already_saved' })
    expect(saved(id)).toMatchObject({ amount_paid_cents: 90000, pending_balance_cents: 0, is_paid: true })
  })

  it('says that three were saved when the form is sent again asking for one', async () => {
    const batch = { treatment_date: '2026-06-09', treatment_time: '', status: 'completed', request_id: FORM }
    await create({ ...batch, quantity: 3 })

    const again = await create({ ...batch, quantity: 1 })

    expect(again.status).toBe(409)
    expect(await again.json()).toMatchObject({ code: 'already_saved' })
    expect(tables.treatments).toHaveLength(4)
  })

  it('does not warn a form about the appointment it saved itself', async () => {
    const { data } = await (await create({ request_id: FORM })).json()
    const ask = async (request_id?: string) =>
      (await (await ASK(request('POST', { date: '2026-06-20', time: '12:00', request_id }))).json()).conflicts

    expect(await ask()).toMatchObject([{ appointmentId: data.id }])
    expect(await ask(FORM)).toEqual([])
  })

  it('moves the first visit with the day that was corrected before the form was sent again', async () => {
    tables.patients.push({ id: OTHER_PATIENT, clinic_id: CLINIC, first_name: 'Eva', last_name: 'Mora' })
    const firstVisits = () => [PATIENT, OTHER_PATIENT].map((id) => tables.patients.find((row) => row.id === id)!.first_visit_date ?? null)
    const done = { request_id: FORM, treatment_date: '2026-06-09', treatment_time: '', status: 'completed' }

    // The month typed wrong, and sent twice like that
    await create({ ...done, treatment_date: '2026-05-09' })
    vi.setSystemTime(new Date('2026-06-10T18:01:00Z'))
    await create({ ...done, treatment_date: '2026-05-09' })
    expect(firstVisits()).toEqual(['2026-05-09', null])

    await create(done)
    expect(firstVisits()).toEqual(['2026-06-09', null])

    await create({ ...done, patient_id: OTHER_PATIENT })
    expect(firstVisits()).toEqual([null, '2026-06-09'])

    await create({ ...done, patient_id: OTHER_PATIENT, status: 'pending' })
    expect(firstVisits()).toEqual([null, null])
  })

  it.each([
    ['another patient', { patient_id: OTHER_PATIENT }],
    ['another day', { treatment_date: '2026-06-10' }],
    ['the treatment not done yet', { status: 'pending' }],
  ])('keeps the first visit that somebody wrote when the form is sent again with %s', async (_name, corrected) => {
    const [ana] = tables.patients
    // She asked for an appointment on the public page the week before
    Object.assign(ana, { acquisition_date: '2026-06-02', first_visit_date: '2026-06-09', updated_at: '2026-06-09T20:00:00.000Z' })
    tables.patients.push({ id: OTHER_PATIENT, clinic_id: CLINIC, first_name: 'Eva', last_name: 'Mora' })
    const done = { request_id: FORM, treatment_date: '2026-06-09', treatment_time: '', status: 'completed' }
    await create(done)
    vi.setSystemTime(new Date('2026-06-10T18:01:00Z'))

    expect((await create({ ...done, ...corrected })).status).toBe(200)
    expect(ana.first_visit_date).toBe('2026-06-09')
  })

  it('says that it failed when the database does not answer', async () => {
    beforeUpsert = async () => { throw new Error('Too many reads') }

    const response = await create({})

    expect(response.status).toBe(500)
    expect(await response.json()).toMatchObject({ error: 'Internal server error' })
  })

  it('registers a service that uses no supplies, like a first visit', async () => {
    tables.service_supplies = []

    expect((await create({})).status).toBe(200)
    expect(tables.treatments[1]).toMatchObject({ variable_cost_cents: 0, price_cents: 90000 })
  })

  it('schedules one reminder for the form that was sent twice', async () => {
    tables.clinics = [{ id: CLINIC, notification_settings: { reminder_enabled: true } }]

    await create({ request_id: FORM })
    await create({ request_id: FORM })

    expect(tables.scheduled_reminders).toHaveLength(1)
  })

  it('moves the reminder with the appointment, and drops it when it is cancelled', async () => {
    tables.clinics = [{ id: CLINIC, notification_settings: { reminder_enabled: true } }]
    await create({})
    const [, { id }] = tables.treatments
    expect(tables.scheduled_reminders).toMatchObject([{ status: 'pending', scheduled_for: '2026-06-19T18:00:00.000Z' }])

    expect((await PUT(request('PUT', { treatment_date: '2026-06-25' }), on(id))).status).toBe(200)
    expect(tables.scheduled_reminders).toMatchObject([{ status: 'pending', scheduled_for: '2026-06-24T18:00:00.000Z' }])

    expect((await PUT(request('PUT', { status: 'cancelled', money_answer: 'credit', request_id: FORM }), on(id))).status).toBe(200)
    expect(tables.scheduled_reminders).toMatchObject([{ status: 'cancelled' }])
  })

  it('tells the phones of the team once, and is saved even when that fails', async () => {
    expect(await (await create({ request_id: FORM })).json()).toMatchObject({ pushSent: true })
    await create({ request_id: FORM })
    expect(push).toHaveBeenCalledTimes(1)
    expect(push.mock.calls[0][0]).toMatchObject({ clinicId: CLINIC, payload: { body: 'Limpieza para Ana Ruiz' } })

    push.mockRejectedValue(new Error('no answer'))
    expect((await create({ treatment_time: '15:00' })).status).toBe(200)
  })

  it('never writes over a treatment of another clinic', async () => {
    await create({ request_id: FORM })
    const { id } = tables.treatments[1]
    tables.treatments = [appointment(id, { clinic_id: OTHER_CLINIC })]

    tables.patients[1].clinic_id = tables.services[0].clinic_id = tables.settings_time[0].clinic_id =
      tables.fixed_costs[0].clinic_id = tables.supplies[0].clinic_id = THIRD_CLINIC
    const response = await create({ request_id: FORM, clinic_id: THIRD_CLINIC, patient_id: FOREIGN_PATIENT })

    expect(response.status).toBe(200)
    expect(saved(id)).toMatchObject({ clinic_id: OTHER_CLINIC, price_cents: 100000 })
    expect(tables.treatments).toHaveLength(2)
  })
})

describe('editing a treatment', () => {
  it('refuses to move it over another one, and saves nothing', async () => {
    tables.treatments.push(appointment('later', { treatment_time: '15:00' }))

    const response = await PUT(request('PUT', { treatment_time: '10:30' }), on('later'))

    expect(response.status).toBe(409)
    expect(saved('later')).toMatchObject({ treatment_time: '15:00' })
  })

  it('reads what was paid from the price and the balance', async () => {
    await PUT(request('PUT', { price_cents: 120000, pending_balance_cents: 30000 }), on('booked'))
    expect(saved('booked')).toMatchObject({ amount_paid_cents: 90000, pending_balance_cents: 30000, is_paid: false })

    await PUT(request('PUT', { pending_balance_cents: 0 }), on('booked'))
    expect(saved('booked')).toMatchObject({ amount_paid_cents: 120000, pending_balance_cents: 0, is_paid: true })
  })

  it('reads what is owed from the price and what was paid', async () => {
    await PUT(request('PUT', { price_cents: 100000, amount_paid_cents: 100000 }), on('booked'))
    expect(saved('booked')).toMatchObject({ amount_paid_cents: 100000, pending_balance_cents: 0, is_paid: true })
  })

  it.each([
    ['a price that was left empty', { price_cents: null, pending_balance_cents: 0 }],
    ['a balance that was left empty', { pending_balance_cents: '' }],
    ['a payment and a balance that add up to more than the price', { amount_paid_cents: 90000, pending_balance_cents: 90000 }],
    ['a state that does not exist', { status: 'inventado' }],
    ['an hour that does not exist', { treatment_time: '25:99' }],
    ['a day that does not exist', { treatment_date: 'hola' }],
  ])('refuses %s', async (_name, changes) => {
    const before = { ...saved('booked') }

    expect((await PUT(request('PUT', changes), on('booked'))).status).toBe(400)
    expect(saved('booked')).toEqual(before)
  })

  it('keeps the first visit of each patient where their treatments say', async () => {
    tables.patients.push({ id: OTHER_PATIENT, clinic_id: CLINIC, first_name: 'Eva', last_name: 'Mora' })
    const firstVisits = () => [PATIENT, OTHER_PATIENT].map((id) => tables.patients.find((row) => row.id === id)!.first_visit_date ?? null)

    // The year typed wrong
    await create({ treatment_date: '2025-06-09', status: 'completed', amount_paid_cents: 0, pending_balance_cents: 90000 })
    const { id } = tables.treatments[1]
    expect(firstVisits()).toEqual(['2025-06-09', null])

    await PUT(request('PUT', { treatment_date: '2026-06-09' }), on(id))
    expect(firstVisits()).toEqual(['2026-06-09', null])

    await PUT(request('PUT', { patient_id: OTHER_PATIENT }), on(id))
    expect(firstVisits()).toEqual([null, '2026-06-09'])

    await PUT(request('PUT', { status: 'cancelled' }), on(id))
    expect(firstVisits()).toEqual([null, null])

    await PUT(request('PUT', { status: 'completed' }), on(id))
    expect(firstVisits()).toEqual([null, '2026-06-09'])

    await DELETE(request('DELETE'), on(id))
    expect(firstVisits()).toEqual([null, null])
  })

  it('does not bring back a debt that is being paid at that moment', async () => {
    // The payment is saved between the moment the change of state reads and the moment it writes
    beforePatch = async () => {
      beforePatch = async () => {}
      await PAY(request('POST', { amount_cents: 60000 }), on('booked'))
    }

    expect((await PUT(request('PUT', { status: 'completed' }), on('booked'))).status).toBe(200)
    expect(saved('booked')).toMatchObject({
      status: 'completed', amount_paid_cents: 100000, pending_balance_cents: 0, is_paid: true,
    })
  })

  it('is not saved over an appointment that took the hour at that same moment', async () => {
    tables.treatments.push(appointment('later', { treatment_time: '15:00', notes: 'Trae estudios', updated_at: '2026-06-01T15:00:00Z' }))
    const before = { ...saved('later') }
    beforePatch = async () => {
      beforePatch = async () => {}
      tables.treatments.push(appointment('just-made', { treatment_time: '18:00' }))
    }

    const response = await PUT(request('PUT', { treatment_time: '17:30', notes: 'Sin estudios' }), on('later'))

    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({ code: 'appointment_conflict', conflicts: [{ appointmentId: 'just-made' }] })
    expect(saved('later')).toEqual(before)
  })

  it('leaves without an hour the one whose hour was cleared', async () => {
    await PUT(request('PUT', { treatment_time: '' }), on('booked'))
    expect(saved('booked')).toMatchObject({ treatment_time: null })
  })

  it('does not turn a refunded one into an appointment again nor into a debt, and lets its notes change', async () => {
    Object.assign(saved('booked')!, { status: 'completed', is_refunded: true })
    const before = { ...saved('booked') }

    for (const changes of [{ status: 'pending' }, { pending_balance_cents: 90000 }, { price_cents: 50000, pending_balance_cents: 0 }]) {
      const response = await PUT(request('PUT', changes), on('booked'))

      expect(response.status).toBe(409)
      expect(await response.json()).toMatchObject({ code: 'ALREADY_REFUNDED' })
      expect(saved('booked')).toEqual(before)
    }
    expect((await PUT(request('PUT', { status: 'completed', notes: 'Se repitió' }), on('booked'))).status).toBe(200)
    expect(saved('booked')).toMatchObject({ status: 'completed', notes: 'Se repitió' })
  })

  it.each([
    ['goes up', 120000, { amount_paid_cents: 40000, pending_balance_cents: 80000, is_paid: false }],
    ['goes down', 50000, { amount_paid_cents: 40000, pending_balance_cents: 10000, is_paid: false }],
    ['goes down to what was paid', 40000, { amount_paid_cents: 40000, pending_balance_cents: 0, is_paid: true }],
  ])('does not make up a payment when the price %s', async (_name, price_cents, expected) => {
    missingPermissions = ['treatments.mark_paid']

    expect((await PUT(request('PUT', { price_cents }), on('booked'))).status).toBe(200)
    expect(saved('booked')).toMatchObject({ price_cents, ...expected })
  })

  it.each([[], ['treatments.mark_paid']])('leaves owed what a higher price adds to one that was paid', async (...missing: string[]) => {
    missingPermissions = missing
    Object.assign(saved('booked')!, { amount_paid_cents: 100000, pending_balance_cents: 0, is_paid: true })

    expect((await PUT(request('PUT', { price_cents: 120000 }), on('booked'))).status).toBe(200)
    expect(saved('booked')).toMatchObject({ price_cents: 120000, amount_paid_cents: 100000, pending_balance_cents: 20000, is_paid: false })
  })

  it('reads an old one that only says it is paid as paid in full', async () => {
    Object.assign(saved('booked')!, { amount_paid_cents: 0, pending_balance_cents: null, is_paid: true })

    expect((await PUT(request('PUT', { price_cents: 110000 }), on('booked'))).status).toBe(200)
    expect(saved('booked')).toMatchObject({ amount_paid_cents: 100000, pending_balance_cents: 10000 })
  })

  it('does not undo a payment that was registered with the form open', async () => {
    await PAY(request('POST', { amount_cents: 25000 }), on('booked'))

    const response = await PUT(request('PUT', { pending_balance_cents: 50000, expected_money: [{ price_cents: 100000, balance_cents: 60000 }] }), on('booked'))

    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({ code: 'balance_changed', balance_cents: 35000, price_cents: 100000 })
    expect(saved('booked')).toMatchObject({ amount_paid_cents: 65000, pending_balance_cents: 35000 })

    await PUT(request('PUT', { pending_balance_cents: 30000, expected_money: [{ price_cents: 100000, balance_cents: 35000 }] }), on('booked'))
    expect(saved('booked')).toMatchObject({ amount_paid_cents: 70000, pending_balance_cents: 30000 })
    expect(saved('booked')).not.toHaveProperty('expected_money')
  })

  it('completes an appointment and charges the rest at once, or leaves it owed', async () => {
    await PUT(request('PUT', { status: 'completed' }), on('booked'))
    expect(saved('booked')).toMatchObject({ status: 'completed', amount_paid_cents: 40000, pending_balance_cents: 60000, is_paid: false })

    Object.assign(saved('booked')!, { status: 'scheduled' })
    const expected_money = [{ price_cents: 100000, balance_cents: 60000 }]
    const response = await PUT(request('PUT', { status: 'completed', pending_balance_cents: 0, expected_money }), on('booked'))
    expect(response.status).toBe(200)
    expect(saved('booked')).toMatchObject({ status: 'completed', amount_paid_cents: 100000, pending_balance_cents: 0, is_paid: true })
  })

  it('does not forgive the debt of an old one that was saved without a balance', async () => {
    delete saved('booked')!.pending_balance_cents

    await PUT(request('PUT', { status: 'completed' }), on('booked'))
    expect(saved('booked')).toMatchObject({ status: 'completed', pending_balance_cents: 60000, is_paid: false })
  })

  it('refuses to owe more than the price', async () => {
    const response = await PUT(request('PUT', { price_cents: 50000, pending_balance_cents: 60000 }), on('booked'))

    expect(response.status).toBe(400)
    expect(saved('booked')).toMatchObject({ price_cents: 100000, pending_balance_cents: 60000 })
  })

  it.each([
    ['lowering what is owed', { pending_balance_cents: 0 }],
    ['raising what is owed', { pending_balance_cents: 70000 }],
    ['raising what was paid', { amount_paid_cents: 100000 }],
    ['lowering what was paid', { amount_paid_cents: 0 }],
    ['completing it with less paid', { status: 'completed', pending_balance_cents: 100000 }],
    ['owing less than a higher price adds', { price_cents: 200000, pending_balance_cents: 150000 }],
    ['a price that somebody else has to charge', { price_cents: 110000, pending_balance_cents: 0 }],
  ])('takes the permission to charge for %s', async (_name, changes) => {
    missingPermissions = ['treatments.mark_paid']

    const response = await PUT(request('PUT', changes), on('booked'))

    expect(response.status).toBe(403)
    expect(saved('booked')).toMatchObject({ price_cents: 100000, amount_paid_cents: 40000, pending_balance_cents: 60000 })
  })

  it.each([
    ['a lower price with the same amount paid', { price_cents: 80000, pending_balance_cents: 40000 }],
    ['the same money that it had', { pending_balance_cents: 60000 }],
    ['the state and the notes', { status: 'completed', notes: 'Llamar antes' }],
  ])('lets who can not charge save %s', async (_name, changes) => {
    missingPermissions = ['treatments.mark_paid']

    expect((await PUT(request('PUT', changes), on('booked'))).status).toBe(200)
    expect(saved('booked')).toMatchObject(changes)
  })
})

describe('what was paid to the specialist of a treatment', () => {
  it('goes to the day that the treatment is moved to, unless somebody chose another one', async () => {
    const paid = (id: string, treatment: string, date: string) =>
      ({ id, clinic_id: CLINIC, related_treatment_id: treatment, expense_date: date, amount_cents: 100 })
    tables.treatments = [appointment('done', { status: 'completed', treatment_date: '2026-06-01' })]
    tables.expenses = [paid('same', 'done', '2026-06-01'), paid('chosen', 'done', '2026-06-05'), paid('other', 'another', '2026-06-01')]

    expect((await PUT(request('PUT', { treatment_date: '2026-05-31' }), on('done'))).status).toBe(200)
    expect(tables.expenses.map((row) => row.expense_date)).toEqual(['2026-05-31', '2026-06-05', '2026-06-01'])
  })
})

describe('the prescription of a treatment that turns out to be of somebody else', () => {
  const prescription = (id: string, extra: Row = {}): Row =>
    ({ id, clinic_id: CLINIC, patient_id: PATIENT, treatment_id: 'booked', prescription_number: `2026-${id}`, status: 'active', ...extra })
  const treatmentsOf = () => Object.fromEntries(tables.prescriptions.map(({ id, treatment_id }) => [id, treatment_id]))
  const change = async (changes: Row) => {
    const response = await PUT(request('PUT', changes), on('booked'))
    return { http: response.status, ...await response.json() }
  }

  beforeEach(() => {
    tables.patients.push({ id: OTHER_PATIENT, clinic_id: CLINIC, first_name: 'Eva', last_name: 'Mora' })
    tables.prescriptions = [
      prescription('hers'),
      prescription('of-eva', { patient_id: OTHER_PATIENT }),
      prescription('of-another', { treatment_id: 'later' }),
      prescription('abroad', { clinic_id: OTHER_CLINIC }),
    ]
  })

  it('stays with who received it, without the treatment, and the answer says which one it is', async () => {
    expect(await change({ patient_id: OTHER_PATIENT })).toMatchObject({ http: 200, released_prescriptions: ['2026-hers'] })

    expect(treatmentsOf()).toEqual({ hers: null, 'of-eva': 'booked', 'of-another': 'later', abroad: 'booked' })
    expect(tables.prescriptions[0]).toMatchObject({ patient_id: PATIENT, prescription_number: '2026-hers', status: 'active' })
  })

  it('stays in the treatment with any other change', async () => {
    const answer = await change({ notes: 'Llamar antes', treatment_date: '2026-06-22', status: 'completed' })

    expect(answer).not.toHaveProperty('released_prescriptions')
    expect(treatmentsOf()).toMatchObject({ hers: 'booked', 'of-eva': 'booked' })
  })

  it('stays in the treatment when the change is not saved', async () => {
    tables.treatments[0].credit_used_cents = 40000

    expect(await change({ patient_id: OTHER_PATIENT })).toMatchObject({ http: 409, code: 'credit_keeps_patient' })
    expect(treatmentsOf()).toMatchObject({ hers: 'booked' })
  })

  it('is let go by the same change sent again, when it broke halfway', async () => {
    vi.spyOn(console, 'error').mockImplementationOnce(() => {})
    let changes = 0
    beforePatch = async () => { if (++changes === 2) throw new Error('connection lost') }
    expect((await change({ patient_id: OTHER_PATIENT })).http).toBe(500)
    expect(saved('booked')?.patient_id).toBe(OTHER_PATIENT)
    expect(treatmentsOf()).toMatchObject({ hers: 'booked' })

    const seen = [{ patient_id: PATIENT }, { patient_id: OTHER_PATIENT }]
    expect(await change({ patient_id: OTHER_PATIENT, seen })).toMatchObject({ http: 200, released_prescriptions: ['2026-hers'] })
    expect(treatmentsOf()).toMatchObject({ hers: null })
  })
})

describe('deleting a treatment', () => {
  const requested = {
    clinic_id: CLINIC, service_id: 'cleaning', patient_id: PATIENT, patient_name: 'Ana Ruiz',
    requested_date: '2026-06-20', requested_time: '10:00', status: 'confirmed',
  }
  beforeEach(() => {
    tables.prescriptions = [
      { id: 'hers', clinic_id: CLINIC, patient_id: PATIENT, treatment_id: 'booked', status: 'active' },
      { id: 'of-another', clinic_id: CLINIC, patient_id: PATIENT, treatment_id: 'later', status: 'active' },
      { id: 'abroad', clinic_id: OTHER_CLINIC, treatment_id: 'booked', status: 'active' },
    ]
    tables.public_bookings = [
      { ...requested, id: 'asked', treatment_id: 'booked' },
      { ...requested, id: 'asked-later', requested_time: '15:00', treatment_id: 'later' },
    ]
  })

  it('leaves its prescription and its online request without it, and only those', async () => {
    expect((await DELETE(request('DELETE'), on('booked'))).status).toBe(200)

    expect(tables.prescriptions).toMatchObject([
      { id: 'hers', treatment_id: null, status: 'active' }, { treatment_id: 'later' }, { treatment_id: 'booked' },
    ])
    expect(tables.public_bookings).toMatchObject([
      { id: 'asked', treatment_id: null, status: 'cancelled', patient_id: PATIENT }, { treatment_id: 'later', status: 'confirmed' },
    ])
  })

  it('leaves its hour free for somebody else', async () => {
    await DELETE(request('DELETE'), on('booked'))

    expect(await (await ASK(request('POST', { date: '2026-06-20', time: '10:00', duration_minutes: 30 }))).json())
      .toMatchObject({ hasConflict: false })
    expect((await create({ treatment_time: '10:00' })).status).toBe(200)
  })

  it('is deleted all the same when what pointed to it could not be changed', async () => {
    vi.spyOn(console, 'warn').mockImplementationOnce(() => {})
    beforePatch = async () => { throw new Error('connection lost') }

    expect((await DELETE(request('DELETE'), on('booked'))).status).toBe(200)
    expect(saved('booked')).toBeUndefined()
  })
})

describe('charging and refunding', () => {
  it('takes a payment, and then the rest', async () => {
    await PAY(request('POST', { amount_cents: 25000 }), on('booked'))
    expect(saved('booked')).toMatchObject({ amount_paid_cents: 65000, pending_balance_cents: 35000, is_paid: false })

    await PAY(request('POST', { amount_cents: 35000 }), on('booked'))
    expect(saved('booked')).toMatchObject({ amount_paid_cents: 100000, pending_balance_cents: 0, is_paid: true })
  })

  it.each([undefined, 0])('counts what was paid of an old one that does not say it (%s)', async (amount_paid_cents) => {
    Object.assign(saved('booked')!, { price_cents: 150000, amount_paid_cents, pending_balance_cents: 90000 })

    await PAY(request('POST', { amount_cents: 10000 }), on('booked'))
    expect(saved('booked')).toMatchObject({ amount_paid_cents: 70000, pending_balance_cents: 80000, is_paid: false })
    await PAY(request('POST', { amount_cents: 80000 }), on('booked'))
    expect(saved('booked')).toMatchObject({ amount_paid_cents: 150000, pending_balance_cents: 0, is_paid: true })
  })

  it('refuses more than what is owed', async () => {
    const response = await PAY(request('POST', { amount_cents: 60001 }), on('booked'))

    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({ error: 'Payment exceeds balance' })
    expect(saved('booked')).toMatchObject({ amount_paid_cents: 40000 })
  })

  it('does not charge twice when the first answer was lost on the way', async () => {
    const pay = () => PAY(request('POST', { amount_cents: 25000, expected_balance_cents: 60000 }), on('booked'))

    expect((await pay()).status).toBe(200)
    const again = await pay()

    expect(again.status).toBe(409)
    expect(await again.json()).toMatchObject({ code: 'balance_changed', balance_cents: 35000 })
    expect(saved('booked')).toMatchObject({ amount_paid_cents: 65000, pending_balance_cents: 35000 })
  })

  it.each([['cancelled', { status: 'cancelled' }], ['refunded', { is_refunded: true }]])(
    'refuses a payment for a %s treatment',
    async (_name, state) => {
      Object.assign(saved('booked')!, state)

      const response = await PAY(request('POST', { amount_cents: 10000 }), on('booked'))

      expect(response.status).toBe(409)
      expect(saved('booked')).toMatchObject({ amount_paid_cents: 40000, pending_balance_cents: 60000 })
    }
  )

  it('answers without the fields the database keeps for itself', async () => {
    Object.assign(saved('booked')!, { status: 'completed', _creationTime: 1, convex_snapshot_source: 'backup' })

    const paid = await PAY(request('POST', { amount_cents: 10000 }), on('booked'))
    const refunded = await REFUND(request('PATCH', { refund_reason: 'No quedó conforme' }), on('booked'))

    for (const response of [paid, refunded]) {
      const { data } = await response.json()
      expect(data).toMatchObject({ id: 'booked', amount_paid_cents: 50000 })
      expect(Object.keys(data).filter((key) => key.startsWith('_') || key.startsWith('convex_'))).toEqual([])
    }
  })

  it('does not refund an appointment that has not happened', async () => {
    const response = await REFUND(request('PATCH', { refund_reason: 'No vino' }), on('booked'))

    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({ code: 'refund_not_allowed' })
    expect(saved('booked')?.is_refunded).toBeFalsy()
  })

  it('has nothing to give back when nobody has paid', async () => {
    Object.assign(saved('booked')!, { status: 'completed', amount_paid_cents: 0, pending_balance_cents: 100000 })
    const response = await REFUND(request('PATCH', { refund_reason: 'x', expected_paid_cents: 40000 }), on('booked'))

    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({ code: 'nothing_to_refund' })
    expect(saved('booked')?.is_refunded).toBeFalsy()
  })

  it.each([
    ['one of today', { amount_paid_cents: 40000 }],
    ['an old one that does not say what was paid', { amount_paid_cents: undefined }],
  ])('does not give back another amount than the one on screen, with %s', async (_name, old) => {
    Object.assign(saved('booked')!, { status: 'completed', ...old })
    const refund = (expected_paid_cents: number) =>
      REFUND(request('PATCH', { refund_reason: 'No quedó conforme', expected_paid_cents }), on('booked'))

    // Somebody charged 100.00 with the window open
    const response = await refund(30000)
    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({ code: 'paid_changed', price_cents: 100000, balance_cents: 60000 })
    expect(saved('booked')?.is_refunded).toBeFalsy()

    expect((await refund(40000)).status).toBe(200)
  })

  it('refunds only once', async () => {
    Object.assign(saved('booked')!, { status: 'completed' })
    const refund = () => REFUND(request('PATCH', { refund_reason: 'No quedó conforme' }), on('booked'))

    expect((await refund()).status).toBe(200)
    expect(saved('booked')).toMatchObject({ is_refunded: true, refund_reason: 'No quedó conforme' })
    expect(await (await refund()).json()).toMatchObject({ code: 'ALREADY_REFUNDED' })
  })
})

describe('a change sent again after its answer got lost', () => {
  // 1,000.00, of which 400.00 are paid. The wrong price was saved, and whoever sent it does not know
  const opened = { price_cents: 100000, balance_cents: 60000 }
  const sent = { price_cents: 150000, balance_cents: 110000 }
  const lost = { price_cents: 150000, pending_balance_cents: 110000, expected_money: [opened] }

  it.each([
    ['the same one', { ...lost, expected_money: [opened, sent] }],
    ['the price of before', { price_cents: 100000, pending_balance_cents: 60000, expected_money: [opened, sent] }],
  ])('takes %s, because the money is one of the two it may be', async (_name, changes) => {
    await PUT(request('PUT', lost), on('booked'))
    expect(saved('booked')).toMatchObject({ price_cents: 150000, amount_paid_cents: 40000 })

    expect((await PUT(request('PUT', changes), on('booked'))).status).toBe(200)
    const { expected_money: _, ...money } = changes
    expect(saved('booked')).toMatchObject({ ...money, amount_paid_cents: 40000 })
  })

  it('still tells when somebody charged since', async () => {
    await PUT(request('PUT', lost), on('booked'))
    await PAY(request('POST', { amount_cents: 10000 }), on('booked'))

    const answer = await PUT(request('PUT', { ...lost, expected_money: [opened, sent] }), on('booked'))
    expect(answer.status).toBe(409)
    expect(await answer.json()).toMatchObject({ code: 'balance_changed', price_cents: 150000, balance_cents: 100000 })
  })

  it('does not take the payment of somebody else for its own change, when both leave the same balance', async () => {
    // 100.00 less, which never arrived, and somebody charges 100.00
    await PAY(request('POST', { amount_cents: 10000 }), on('booked'))

    const answer = await PUT(request('PUT', {
      price_cents: 90000, pending_balance_cents: 50000,
      expected_money: [opened, { price_cents: 90000, balance_cents: 50000 }],
    }), on('booked'))
    expect(answer.status).toBe(409)
    expect(saved('booked')).toMatchObject({ price_cents: 100000, amount_paid_cents: 50000 })
  })
})

describe('two people writing in the notes of a treatment', () => {
  const update = (id: string, body: Row) => PUT(request('PUT', body), on(id))

  it('never lets the second one erase what the first one wrote', async () => {
    saved('booked')!.notes = 'Revisar corona'
    await update('booked', { notes: 'Revisar corona. Alergia al látex', seen: [{ notes: 'Revisar corona' }] })

    const mine = { notes: 'Revisar corona. Llega tarde', minutes: 45 }
    const refused = await update('booked', { ...mine, seen: [{ notes: 'Revisar corona' }] })
    expect(refused.status).toBe(409)
    expect(await refused.json()).toMatchObject({
      code: 'changed_meanwhile', changed: { notes: 'Revisar corona. Alergia al látex' },
    })
    expect(saved('booked')).toMatchObject({ notes: 'Revisar corona. Alergia al látex' })
    expect(saved('booked')?.duration_minutes).toBe(60)

    expect((await update('booked', { ...mine, seen: [{ notes: 'Revisar corona. Alergia al látex' }] })).status).toBe(200)
    expect(saved('booked')).toMatchObject({ notes: mine.notes, duration_minutes: 45 })
  })

  it('does not leave in the treatment of one patient what was written about another', async () => {
    const seen = [{ patient_id: 'somebody-else', notes: '' }]
    const answer = await update('booked', { notes: 'Alergia al látex', seen })

    expect(answer.status).toBe(409)
    expect(await answer.json()).toMatchObject({ code: 'changed_meanwhile', changed: { patient_id: PATIENT } })
    expect(saved('booked')?.notes).toBeUndefined()
  })
})

describe('with another clinic open in a second tab', () => {
  beforeEach(() => {
    tables.treatments.push(appointment('north', { clinic_id: OTHER_CLINIC, status: 'completed' }))
  })

  it.each([
    ['charges', () => PAY(request('POST', { clinic_id: OTHER_CLINIC, amount_cents: 60000 }), on('north')), { is_paid: true }],
    ['refunds', () => REFUND(request('PATCH', { clinic_id: OTHER_CLINIC, refund_reason: 'Error' }), on('north')), { is_refunded: true }],
    ['edits', () => PUT(request('PUT', { clinic_id: OTHER_CLINIC, notes: 'Llamar antes' }), on('north')), { notes: 'Llamar antes' }],
    ['deletes', () => DELETE(request('DELETE', undefined, `?clinicId=${OTHER_CLINIC}`), on('north')), undefined],
  ])('%s in the clinic of the screen, not in the one of the cookie', async (_name, change, expected) => {
    expect((await change()).status).toBe(200)

    if (expected) expect(saved('north')).toMatchObject(expected)
    else expect(saved('north')).toBeUndefined()
  })

  it('does not reach a treatment of the other clinic', async () => {
    expect((await DELETE(request('DELETE'), on('north'))).status).toBe(404)
    expect(saved('north')).toBeDefined()
  })
})
