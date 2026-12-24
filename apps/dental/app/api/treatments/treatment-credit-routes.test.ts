// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { stored } from '@/tests/helpers/convex-on-tables'

type Row = Record<string, any>
let missingPermissions: string[] = []

vi.mock('next/headers', () => ({ cookies: () => ({ get: () => undefined }) }))
vi.mock('@/lib/clinic', () => ({ resolveClinicContext: async () => ({ clinicId: 'c1', userId: 'u1' }) }))
vi.mock('@/lib/permissions', () => ({
  forbiddenIfMissingPermission: async (_user: string, _clinic: string, permission: string) =>
    missingPermissions.includes(permission) ? Response.json({ error: 'Forbidden' }, { status: 403 }) : null,
}))
vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: {} }))
vi.mock('@/lib/google-calendar', () => ({}))
vi.mock('@/lib/data-backend', () => ({
  shouldReturnConvexData: () => true, shouldUseConvexOnlyWritePath: () => true, shouldWriteConvexData: () => true,
}))
vi.mock('@/lib/convex/client', async () => (await import('@/tests/helpers/convex-on-tables')).convexClient)
vi.mock('@/lib/convex/server', async () => (await import('@/tests/helpers/convex-on-tables')).convexServer)

import { DELETE, PUT } from './[id]/route'
import { POST as PAY } from './[id]/payment/route'

const FORM = '55555555-5555-4555-8555-555555555555'
const OTHER_PATIENT = '77777777-7777-4777-8777-777777777777'

const request = (method: string, body?: Row) =>
  new NextRequest('http://localhost/api/treatments', { method, body: body && JSON.stringify(body) })
const on = (id: string) => ({ params: { id } })
/** The status and the body of the answer, together */
const read = async (response: Response) => ({ http: response.status, ...await response.json() })
const change = async (id: string, body: Row) => read(await PUT(request('PUT', body), on(id)))
const pay = async (id: string, body: Row) => read(await PAY(request('POST', body), on(id)))

const treatment = (id = 'cleaning') => stored.treatments.find((row) => row.id === id)!
const movements = () => (stored.patient_credits ?? []).map(({ kind, amount_cents }) => [kind, amount_cents])
const credit = () => (stored.patient_credits ?? []).reduce((total, row) => total + row.amount_cents, 0)

const paid = { price_cents: 100000, amount_paid_cents: 100000, pending_balance_cents: 0, is_paid: true }
const owed = { price_cents: 90000, amount_paid_cents: 0, pending_balance_cents: 90000, is_paid: false }

beforeEach(() => {
  for (const table of Object.keys(stored)) delete stored[table]
  missingPermissions = []
  const ofAna = { clinic_id: 'c1', patient_id: 'ana', service_id: 's1', duration_minutes: 60 }
  stored.patients = [{ id: 'ana', clinic_id: 'c1' }, { id: OTHER_PATIENT, clinic_id: 'c1' }]
  stored.treatments = [
    // 1,000.00 already done and paid
    { ...ofAna, id: 'cleaning', status: 'completed', treatment_date: '2026-06-09', treatment_time: '10:00', ...paid },
    // 900.00 that nobody has paid
    { ...ofAna, id: 'crown', status: 'completed', treatment_date: '2026-06-10', treatment_time: '09:00', ...owed },
    // An appointment of 2,500.00 with a deposit of 500.00
    {
      ...ofAna, id: 'filling', status: 'scheduled', treatment_date: '2026-06-20', treatment_time: '12:00',
      price_cents: 250000, amount_paid_cents: 50000, pending_balance_cents: 200000, is_paid: false,
    },
  ]
})

describe('paying with the credit', () => {
  const cancel = (id = 'cleaning') => change(id, { status: 'cancelled', money_answer: 'credit' })
  const crownWith = (credit_cents: number, amount_cents = 0) =>
    pay('crown', { amount_cents, credit_cents, expected_balance_cents: 90000 })

  it('uses a part of it and charges the rest, and what is not used stays in favor of the patient', async () => {
    await cancel()
    expect(await crownWith(60000, 30000)).toMatchObject({ http: 200, data: { balance_cents: 0, payment_registered_cents: 90000 } })

    expect(treatment('crown')).toMatchObject({
      status: 'completed', amount_paid_cents: 90000, pending_balance_cents: 0, is_paid: true, credit_used_cents: 60000,
    })
    expect(movements()).toEqual([['cancelled', 100000], ['used', -60000]])
    expect(stored.patient_credits[1]).toMatchObject({ clinic_id: 'c1', patient_id: 'ana', treatment_id: 'crown', created_by: 'u1' })
    expect(credit()).toBe(40000)
  })

  it('leaves owed what neither covers', async () => {
    await cancel('filling')
    await crownWith(50000)
    expect(treatment('crown')).toMatchObject({ amount_paid_cents: 50000, pending_balance_cents: 40000, is_paid: false })
    expect(credit()).toBe(0)
    // What is charged later is not credit
    await pay('crown', { amount_cents: 40000 })
    expect(treatment('crown')).toMatchObject({ amount_paid_cents: 90000, credit_used_cents: 50000 })
  })

  it('never uses more than there is, nor more than what is owed', async () => {
    await cancel('filling')
    expect(await crownWith(50001)).toMatchObject({ http: 409, code: 'not_enough_credit', credit_cents: 50000 })
    expect(await crownWith(50000, 40001)).toMatchObject({ http: 400, code: 'payment_exceeds_balance' })
    expect(await crownWith(0)).toMatchObject({ http: 400 })
    expect(await crownWith(-50000, 90000)).toMatchObject({ http: 400 })
    expect(treatment('crown')).toMatchObject(owed)
    expect(credit()).toBe(50000)
  })

  it('does not use what is of another patient', async () => {
    await cancel()
    Object.assign(treatment('crown'), { patient_id: OTHER_PATIENT })
    expect(await crownWith(10000)).toMatchObject({ http: 409, code: 'not_enough_credit', credit_cents: 0 })
  })

  it('takes the permission to charge', async () => {
    await cancel()
    missingPermissions = ['treatments.mark_paid']
    expect(await crownWith(60000)).toMatchObject({ http: 403 })
    expect(await change('crown', { pending_balance_cents: 0, credit_cents: 90000 })).toMatchObject({ http: 403, code: 'charge_permission_required' })
    expect(credit()).toBe(100000)
  })

  it('uses it once when it is touched twice, or sent again because its answer got lost', async () => {
    await cancel()
    const answers = await Promise.all([crownWith(60000), crownWith(60000)])
    expect(answers.map(({ http }) => http).sort()).toEqual([200, 409])
    // The balance on screen is the one of before, and the window knows that it is its own payment
    expect(await crownWith(60000)).toMatchObject({ http: 409, code: 'balance_changed', balance_cents: 30000 })
    expect(credit()).toBe(40000)
    // Without the balance on screen nobody could tell one from the other
    expect(await pay('crown', { amount_cents: 0, credit_cents: 10000 })).toMatchObject({ http: 400 })
  })

  it('is not used twice by two people who charge two treatments at the same time', async () => {
    await cancel()
    stored.treatments.push({ ...treatment('crown'), id: 'bridge' })
    const answers = await Promise.all([
      crownWith(90000), pay('bridge', { amount_cents: 0, credit_cents: 90000, expected_balance_cents: 90000 }),
    ])
    expect(answers.map(({ http }) => http).sort()).toEqual([200, 409])
    expect(credit()).toBe(10000)
  })

  it('completes an appointment and charges it with the credit in the same step, only once', async () => {
    await cancel()
    const complete = (extra: Row = {}) => change('filling', {
      status: 'completed', pending_balance_cents: 50000, credit_cents: 100000, request_id: FORM,
      expected_money: [{ price_cents: 250000, balance_cents: 200000 }], ...extra,
    })
    expect(await complete()).toMatchObject({ http: 200 })
    expect(await complete()).toMatchObject({ http: 200 })

    expect(treatment('filling')).toMatchObject({
      status: 'completed', amount_paid_cents: 200000, pending_balance_cents: 50000, credit_used_cents: 100000,
    })
    expect(treatment('filling')).not.toHaveProperty('credit_cents')
    expect(movements()).toEqual([['cancelled', 100000], ['used', -100000]])
  })

  it('does not complete it when there is not that much, or it is more than what is charged', async () => {
    await cancel()
    const complete = (credit_cents: number, pending_balance_cents?: number) =>
      change('filling', { status: 'completed', credit_cents, pending_balance_cents })
    expect(await complete(150000, 0)).toMatchObject({ http: 409, code: 'not_enough_credit', credit_cents: 100000 })
    expect(await complete(60000, 190000)).toMatchObject({ http: 409, code: 'balance_changed' })
    expect(await complete(60000)).toMatchObject({ http: 400 })
    expect(treatment('filling')).toMatchObject({ status: 'scheduled', pending_balance_cents: 200000 })
    expect(credit()).toBe(100000)
  })

  it('says what is left when an opened one takes its own back and there is not enough for the rest', async () => {
    await cancel('filling')
    stored.patient_credits.push({ id: 'more', clinic_id: 'c1', patient_id: 'ana', kind: 'cancelled', amount_cents: 30000 })
    const open = (credit_cents: number) => change('filling', { status: 'completed', pending_balance_cents: 0, credit_cents })
    expect(await open(40000)).toMatchObject({ http: 409, code: 'not_enough_credit', credit_cents: 30000 })
    expect(await open(30000)).toMatchObject({ http: 200 })
    expect(treatment('filling')).toMatchObject({ amount_paid_cents: 250000, credit_used_cents: 80000, credit_left_cents: null })
    expect(credit()).toBe(0)
  })

  it('goes back when somebody corrects what was paid, or cancels it', async () => {
    await cancel()
    await crownWith(60000, 30000)
    // They only paid 200.00, so 400.00 of the credit was not used
    await change('crown', { pending_balance_cents: 70000 })
    expect(treatment('crown')).toMatchObject({ amount_paid_cents: 20000, credit_used_cents: 20000 })
    expect(credit()).toBe(80000)

    await change('crown', { status: 'cancelled', money_answer: 'credit' })
    expect(treatment('crown')).toMatchObject({ amount_paid_cents: 0, credit_used_cents: null, credit_left_cents: 20000 })
    expect(credit()).toBe(100000)
  })
})

describe('one that was paid with the credit', () => {
  beforeEach(async () => {
    await change('cleaning', { status: 'cancelled', money_answer: 'credit' })
    await change('cleaning', { status: 'completed' })
  })

  it('is not deleted, because the credit would go with it', async () => {
    expect(await read(await DELETE(request('DELETE'), on('cleaning')))).toMatchObject({ http: 409, code: 'paid_with_credit' })
    expect(treatment()).toBeDefined()

    await change('cleaning', { status: 'cancelled', money_answer: 'credit' })
    expect((await DELETE(request('DELETE'), on('cleaning'))).status).toBe(200)
    expect(credit()).toBe(100000)
  })

  it('does not move to another patient, neither does the one that left it', async () => {
    const move = () => change('cleaning', { patient_id: OTHER_PATIENT })
    expect(await move()).toMatchObject({ http: 409, code: 'credit_keeps_patient' })
    await change('cleaning', { status: 'cancelled', money_answer: 'credit' })
    expect(await move()).toMatchObject({ http: 409, code: 'credit_keeps_patient' })
    expect(treatment()).toMatchObject({ patient_id: 'ana' })
  })
})
