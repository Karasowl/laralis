// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { onTheWay, stored } from '@/tests/helpers/convex-on-tables'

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

import { PUT } from './[id]/route'
import { POST as PAY } from './[id]/payment/route'
import { PATCH as REFUND } from './[id]/refund/route'

const FORM = '55555555-5555-4555-8555-555555555555'
const OTHER_FORM = '66666666-6666-4666-8666-666666666666'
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
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-06-10T18:00:00Z'))
  for (const table of Object.keys(stored)) delete stored[table]
  missingPermissions = []
  onTheWay.do = async () => {}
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
afterEach(() => vi.useRealTimers())

describe('cancelling one that was paid', () => {
  it.each([
    ['cleaning', 'cancelled', 100000, { price_cents: 100000, balance_cents: 0 }],
    ['cleaning', 'no_show', 100000, { price_cents: 100000, balance_cents: 0 }],
    ['filling', 'cancelled', 50000, { price_cents: 250000, balance_cents: 200000 }],
  ])('does not cancel %s as %s until somebody says what happened with the money', async (id, status, paid_cents, now) => {
    const before = { ...treatment(id) }

    expect(await change(id, { status })).toMatchObject({ http: 409, code: 'money_answer_required', paid_cents, ...now })
    expect(treatment(id)).toEqual(before)
    expect(movements()).toEqual([])
  })

  it('leaves it in favor of the patient', async () => {
    expect(await change('cleaning', { status: 'cancelled', money_answer: 'credit' })).toMatchObject({ http: 200, data: { status: 'cancelled' } })

    expect(treatment()).toMatchObject({
      status: 'cancelled', price_cents: 100000, amount_paid_cents: 0, pending_balance_cents: 100000, credit_left_cents: 100000,
    })
    expect(stored.patient_credits).toMatchObject([{
      clinic_id: 'c1', patient_id: 'ana', treatment_id: 'cleaning', kind: 'cancelled', amount_cents: 100000, note: null, created_by: 'u1',
      created_at: '2026-06-10T18:00:00.000Z',
    }])
  })

  it('refunds one that is done when its money was given back, as the refund does', async () => {
    await change('cleaning', { status: 'cancelled', money_answer: 'returned', refund_reason: 'No quedó conforme', price_cents: 5 })

    expect(treatment()).toMatchObject({
      ...paid, status: 'completed', is_refunded: true, refund_reason: 'No quedó conforme', refunded_at: '2026-06-10T18:00:00.000Z',
    })
    expect(movements()).toEqual([])
    // It is over: nobody cancels it again, nor writes another reason
    expect(await change('cleaning', { status: 'cancelled', money_answer: 'returned', refund_reason: 'Otro' }))
      .toMatchObject({ http: 409, code: 'ALREADY_REFUNDED' })
    expect(treatment()).toMatchObject({ refund_reason: 'No quedó conforme' })
  })

  it('cancels an appointment and leaves written that its deposit was given back', async () => {
    await change('filling', { status: 'cancelled', money_answer: 'returned', refund_reason: 'Se mudó' })

    expect(treatment('filling')).toMatchObject({ status: 'cancelled', amount_paid_cents: 0, pending_balance_cents: 250000 })
    expect(treatment('filling').is_refunded).toBeUndefined()
    expect(stored.patient_credits).toMatchObject([
      { kind: 'cancelled', amount_cents: 50000, note: null }, { kind: 'returned', amount_cents: -50000, note: 'Se mudó' },
    ])
  })

  it('asks for the reason when it was given back', async () => {
    expect(await change('cleaning', { status: 'cancelled', money_answer: 'returned' })).toMatchObject({ http: 400 })
    expect(treatment()).toMatchObject({ status: 'completed' })
  })

  it('asks nothing when nobody has paid', async () => {
    expect(await change('crown', { status: 'cancelled' })).toMatchObject({ http: 200 })
    expect(treatment('crown')).toMatchObject({ status: 'cancelled', pending_balance_cents: 90000 })
    expect(movements()).toEqual([])
  })

  it('takes the permission to charge, with or without the answer', async () => {
    missingPermissions = ['treatments.mark_paid']
    for (const answer of [{}, { money_answer: 'credit' }, { money_answer: 'returned', refund_reason: 'x' }]) {
      expect(await change('cleaning', { status: 'cancelled', ...answer })).toMatchObject({ http: 403, code: 'charge_permission_required' })
    }
    expect(treatment()).toMatchObject({ status: 'completed', ...paid })
    expect(movements()).toEqual([])

    expect(await change('crown', { status: 'cancelled' })).toMatchObject({ http: 200 })
  })

  describe('only once', () => {
    const onScreen = [{ price_cents: 100000, balance_cents: 0, status: 'completed', credit_left_cents: 0 }]
    const cancel = (extra: Row = {}) => change('cleaning', {
      status: 'cancelled', money_answer: 'credit', expected_money: onScreen, request_id: FORM, ...extra,
    })

    it('when it is sent again because its answer got lost', async () => {
      await cancel()
      expect(await cancel()).toMatchObject({ http: 200, data: { status: 'cancelled' } })
      expect(movements()).toEqual([['cancelled', 100000]])
    })

    const isCancelledOnce = () => {
      expect(movements()).toEqual([['cancelled', 100000]])
      expect(treatment()).toMatchObject({ status: 'cancelled', credit_left_cents: 100000 })
    }

    it('when it is touched twice', async () => {
      expect(await Promise.all([cancel(), cancel()])).toMatchObject([{ http: 200 }, { http: 200 }])
      isCancelledOnce()
    })

    it('when it is cancelled by two people, and the second one hears that their answer was not saved', async () => {
      const answers = await Promise.all([cancel(), cancel({ request_id: OTHER_FORM })])
      expect(answers).toMatchObject([{ http: 200 }, { http: 409, code: 'changed_state' }])
      // Also when their screen does not say what it shows
      const late = { request_id: OTHER_FORM, expected_money: undefined }
      expect(await cancel(late)).toMatchObject({ http: 409, code: 'changed_state' })
      expect(await cancel({ ...late, money_answer: 'returned', refund_reason: 'x' })).toMatchObject({ http: 409, code: 'changed_state' })
      isCancelledOnce()
    })

    it('and with all the money, also when somebody charges at that same moment', async () => {
      onTheWay.do = async () => {
        onTheWay.do = async () => {}
        await pay('filling', { amount_cents: 20000 })
      }
      const cancelFilling = { status: 'cancelled', money_answer: 'credit' }

      expect(await change('filling', { ...cancelFilling, expected_money: [{ price_cents: 250000, balance_cents: 200000 }] }))
        .toMatchObject({ http: 409, code: 'balance_changed', balance_cents: 180000 })
      expect(treatment('filling')).toMatchObject({ status: 'scheduled', amount_paid_cents: 70000 })

      await change('filling', cancelFilling)
      expect(credit()).toBe(70000)
    })

    it('and not at all when the first payment arrives while it is being cancelled', async () => {
      onTheWay.do = async () => {
        onTheWay.do = async () => {}
        await pay('crown', { amount_cents: 30000 })
      }
      expect(await change('crown', { status: 'cancelled' })).toMatchObject({ http: 409, code: 'money_answer_required', paid_cents: 30000 })
      expect(treatment('crown')).toMatchObject({ status: 'completed', amount_paid_cents: 30000 })
    })
  })
})

describe('a price under what was paid', () => {
  it('asks what happened with the rest, and nothing is saved meanwhile', async () => {
    expect(await change('cleaning', { price_cents: 70000 })).toMatchObject({
      http: 409, code: 'money_answer_required', paid_cents: 30000, price_cents: 100000, balance_cents: 0,
    })
    expect(await change('filling', { price_cents: 40000, pending_balance_cents: 0 })).toMatchObject({ http: 409, paid_cents: 10000 })
    expect(treatment()).toMatchObject(paid)
    expect(movements()).toEqual([])
  })

  it('leaves the rest in favor of the patient', async () => {
    await change('cleaning', { price_cents: 120000 })
    await change('cleaning', { price_cents: 70000, pending_balance_cents: 0, money_answer: 'credit' })

    expect(treatment()).toMatchObject({ price_cents: 70000, amount_paid_cents: 70000, pending_balance_cents: 0, is_paid: true })
    expect(movements()).toEqual([['price_lowered', 30000]])
    // It is not what a cancellation left: opening it again would not bring it back
    expect(treatment().credit_left_cents).toBeUndefined()
  })

  it('leaves written that the rest was given back, and it is not a refund', async () => {
    await change('cleaning', { price_cents: 70000, money_answer: 'returned', refund_reason: 'Descuento' })
    expect(treatment()).toMatchObject({ status: 'completed', price_cents: 70000, amount_paid_cents: 70000, pending_balance_cents: 0 })
    expect(treatment().is_refunded).toBeUndefined()
    expect(stored.patient_credits).toMatchObject([
      { kind: 'price_lowered', amount_cents: 30000, note: null }, { kind: 'returned', amount_cents: -30000, note: 'Descuento' },
    ])
  })

  it('goes to the credit once when its answer got lost', async () => {
    const lower = () => change('cleaning', {
      price_cents: 70000, money_answer: 'credit', request_id: FORM, expected_money: [{ price_cents: 100000, balance_cents: 0 }],
    })
    await lower()
    expect(await lower()).toMatchObject({ http: 200, data: { price_cents: 70000 } })
    expect(movements()).toEqual([['price_lowered', 30000]])
  })

  it('takes the permission to charge', async () => {
    missingPermissions = ['treatments.mark_paid']
    expect(await change('cleaning', { price_cents: 70000, money_answer: 'credit' }))
      .toMatchObject({ http: 403, code: 'charge_permission_required' })
    expect(treatment()).toMatchObject({ price_cents: 100000 })
    // What is owed is not money that anybody paid
    expect(await change('crown', { price_cents: 70000 })).toMatchObject({ http: 200 })
    expect(treatment('crown')).toMatchObject({ amount_paid_cents: 0, pending_balance_cents: 70000 })
  })
})

describe('charging and refunding at the same time as somebody else', () => {
  const meanwhile = (action: () => Promise<unknown>) => {
    onTheWay.do = async () => {
      onTheWay.do = async () => {}
      await action()
    }
  }

  it('adds up two payments that arrive together', async () => {
    meanwhile(() => pay('crown', { amount_cents: 30000 }))
    expect(await pay('crown', { amount_cents: 20000 })).toMatchObject({ http: 200 })
    expect(treatment('crown')).toMatchObject({ amount_paid_cents: 50000, pending_balance_cents: 40000 })
  })

  it('does not charge one that was cancelled a moment ago, nor bring back its money', async () => {
    meanwhile(() => change('filling', { status: 'cancelled', money_answer: 'credit' }))
    expect(await pay('filling', { amount_cents: 20000 })).toMatchObject({ http: 409, code: 'payment_not_allowed' })
    expect(treatment('filling')).toMatchObject({ status: 'cancelled', amount_paid_cents: 0 })
    expect(credit()).toBe(50000)
  })

  it('does not refund less than what was paid a moment ago', async () => {
    Object.assign(treatment('crown'), { amount_paid_cents: 40000, pending_balance_cents: 50000 })
    meanwhile(() => pay('crown', { amount_cents: 50000 }))
    const refunded = await read(await REFUND(request('PATCH', { refund_reason: 'x', expected_paid_cents: 40000 }), on('crown')))
    expect(refunded).toMatchObject({ http: 409, code: 'paid_changed', balance_cents: 0 })
    expect(treatment('crown').is_refunded).toBeUndefined()
  })
})

describe('opening again a cancelled one', () => {
  const cancel = (id = 'cleaning') => change(id, { status: 'cancelled', money_answer: 'credit' })
  const useSome = (amount_cents: number) =>
    stored.patient_credits.push({ id: 'used', clinic_id: 'c1', patient_id: 'ana', kind: 'used', amount_cents })

  it('takes back the credit it left when nobody has used it', async () => {
    await cancel()
    expect(await change('cleaning', { status: 'completed' })).toMatchObject({ http: 200 })

    expect(treatment()).toMatchObject({ status: 'completed', ...paid, credit_left_cents: null })
    expect(movements()).toEqual([['cancelled', 100000], ['reactivated', -100000]])
    expect(credit()).toBe(0)
  })

  it('explains it when it was used, and opens it owing everything', async () => {
    await cancel()
    useSome(-60000)

    expect(await change('cleaning', { status: 'pending' })).toMatchObject({ http: 409, code: 'credit_used', left_cents: 100000, credit_cents: 40000 })
    expect(treatment()).toMatchObject({ status: 'cancelled', credit_left_cents: 100000 })
    expect(credit()).toBe(40000)

    expect(await change('cleaning', { status: 'pending', without_credit: true })).toMatchObject({ http: 200 })
    expect(treatment()).toMatchObject({ status: 'scheduled', amount_paid_cents: 0, pending_balance_cents: 100000, is_paid: false, credit_left_cents: null })
    expect(credit()).toBe(40000)
  })

  it('leaves the credit with the patient when who opens it may not charge', async () => {
    await cancel()
    missingPermissions = ['treatments.mark_paid']

    expect(await change('cleaning', { status: 'completed' })).toMatchObject({ http: 200 })
    expect(treatment()).toMatchObject({ status: 'completed', amount_paid_cents: 0, pending_balance_cents: 100000 })
    expect(credit()).toBe(100000)
  })

  it('takes it back once when it is touched twice', async () => {
    await cancel()
    await Promise.all([change('cleaning', { status: 'completed' }), change('cleaning', { status: 'completed' })])
    expect(movements()).toEqual([['cancelled', 100000], ['reactivated', -100000]])
  })

  it('stays cancelled, with its credit, when somebody took its hour at that same moment', async () => {
    await cancel('filling')
    const before = { ...treatment('filling') }
    onTheWay.do = async () => {
      onTheWay.do = async () => {}
      stored.treatments.push({ ...treatment('filling'), id: 'just-made', status: 'scheduled' })
    }

    expect(await change('filling', { status: 'pending' })).toMatchObject({ http: 409, code: 'appointment_conflict' })
    expect(treatment('filling')).toMatchObject(before)
    expect(movements()).toEqual([['cancelled', 50000]])
  })

  it('comes back as it was when it was cancelled before the credit existed', async () => {
    Object.assign(treatment(), { status: 'cancelled' })
    expect(await change('cleaning', { status: 'completed' })).toMatchObject({ http: 200 })
    expect(treatment()).toMatchObject({ status: 'completed', ...paid })
    expect(movements()).toEqual([])
  })
})

describe('charging over what a screen showed', () => {
  const all = { price_cents: 250000, balance_cents: 250000 }
  const asOpen = { ...all, status: 'pending', credit_left_cents: 0 }
  const asCancelled = { ...all, status: 'cancelled', credit_left_cents: 50000 }
  const inFavor = { money_answer: 'credit' }
  const givenBack = { money_answer: 'returned', refund_reason: 'Se mudó' }
  const cancel = (answer: Row = inFavor) => change('filling', { status: 'cancelled', ...answer })
  const charge = (...expected_money: Row[]) => change('filling', { status: 'completed', pending_balance_cents: 0, expected_money })

  it.each([
    ['its deposit is in favor of the patient', inFavor, asOpen],
    ['its deposit was given back', givenBack, asOpen],
    ['it left something else by then', inFavor, { ...asCancelled, credit_left_cents: 30000 }],
  ])('does not charge one that is cancelled now, when %s', async (_name, answer, onScreen) => {
    await cancel(answer)
    const before = { ...treatment('filling') }

    expect(await charge(onScreen)).toMatchObject({ http: 409, code: 'changed_state', status: 'cancelled', ...all })
    expect(treatment('filling')).toEqual(before)
  })

  it('does not charge one that was opened again, because what it left is not there', async () => {
    await cancel()
    await change('filling', { status: 'pending', without_credit: true })

    expect(await charge(asCancelled)).toMatchObject({ http: 409, code: 'changed_state' })
    expect(treatment('filling')).toMatchObject({ status: 'scheduled', amount_paid_cents: 0 })
    expect(credit()).toBe(50000)
  })

  it('does not look at what was left by one that is open, which the version before does not erase', async () => {
    Object.assign(treatment('filling'), { credit_left_cents: 30000 })
    expect(await change('filling', { price_cents: 260000, pending_balance_cents: 210000, expected_money: [{ ...asOpen, balance_cents: 200000 }] }))
      .toMatchObject({ http: 200 })
    expect(treatment('filling')).toMatchObject({ price_cents: 260000, amount_paid_cents: 50000, credit_left_cents: null })
  })

  it('charges it when it is as one of those that may be saved', async () => {
    await cancel()
    expect(await charge(asOpen, asCancelled)).toMatchObject({ http: 200 })
    expect(movements()).toEqual([['cancelled', 50000], ['reactivated', -50000]])
  })

  it('does not say that it charged one that stays cancelled', async () => {
    await cancel()
    expect(await change('filling', { pending_balance_cents: 100000 })).toMatchObject({ http: 409, code: 'payment_not_allowed' })
    expect(await change('filling', { amount_paid_cents: 100000 })).toMatchObject({ http: 409, code: 'payment_not_allowed' })
    // What it owes is the same, and the rest is saved
    expect(await change('filling', { pending_balance_cents: 250000, notes: 'Llamar' })).toMatchObject({ http: 200 })
    expect(treatment('filling')).toMatchObject({ notes: 'Llamar', amount_paid_cents: 0, credit_left_cents: 50000 })
  })
})
