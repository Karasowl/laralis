import { describe, expect, it } from 'vitest'
import type { Treatment } from '@/hooks/use-treatments'
import { describeSavedChange, findQuestion, withChanges } from './change-questions'
import type { TreatmentChanges } from './treatment-form-values'

// 2,500.00 with a deposit of 500.00
const appointment = {
  id: 't1', status: 'pending', price_cents: 250000, amount_paid_cents: 50000, pending_balance_cents: 200000,
} as Treatment
const question = (treatment: Treatment, changes: TreatmentChanges, canCharge = true) => findQuestion({ treatment, changes }, canCharge)

describe('completing an appointment', () => {
  it('offers to charge what it owes', () => {
    expect(question(appointment, { status: 'completed' })).toBe('charge')
  })

  it.each([
    ['nothing is owed', { ...appointment, amount_paid_cents: 250000, pending_balance_cents: 0 }, { status: 'completed' }, true],
    ['the form says that the rest was paid', appointment, { status: 'completed', pending_balance_cents: 0 }, true],
    ['it was already completed', { ...appointment, status: 'completed' }, { notes: 'Sin dolor', status: 'completed' }, true],
    ['who completes it may not charge', appointment, { status: 'completed' }, false],
    ['it is only moved to another day', appointment, { treatment_date: '2026-07-01' }, true],
  ] as const)('does not when %s', (_name, saved, changes, canCharge) => {
    expect(question(saved as Treatment, changes, canCharge)).toBeUndefined()
  })

  it('offers what is owed with the price that is about to be saved', () => {
    expect(withChanges({ treatment: appointment, changes: { status: 'completed', price_cents: 300000 } }))
      .toMatchObject({ status: 'completed', price_cents: 300000, amount_paid_cents: 50000, pending_balance_cents: 250000 })
    expect(withChanges({ treatment: appointment, changes: { status: 'completed', price_cents: 300000, pending_balance_cents: 100000 } }))
      .toMatchObject({ amount_paid_cents: 200000, pending_balance_cents: 100000 })
  })

  it('charges it on the day that is about to be saved', () => {
    const changes = { status: 'completed', treatment_date: '2026-06-30' } as const
    expect(withChanges({ treatment: appointment, changes }).treatment_date).toBe('2026-06-30')
    expect(withChanges({ treatment: appointment, changes: { status: 'completed' } }).treatment_date).toBe(appointment.treatment_date)
  })
})

describe('cancelling', () => {
  it('asks what happened with what was paid, all or a part', () => {
    expect(question(appointment, { status: 'cancelled' })).toBe('money')
    expect(question({ ...appointment, status: 'completed', pending_balance_cents: 0 }, { status: 'cancelled' })).toBe('money')
  })

  it.each([
    ['nobody has paid', { ...appointment, amount_paid_cents: 0, pending_balance_cents: 250000 }, true],
    ['who cancels it may not charge, and the server explains it', appointment, false],
    ['it was already cancelled', { ...appointment, status: 'cancelled' }, true],
  ] as const)('does not when %s', (_name, saved, canCharge) => {
    expect(question(saved as Treatment, { status: 'cancelled' }, canCharge)).toBeUndefined()
  })
})

describe('another price', () => {
  const paid = { ...appointment, status: 'completed', price_cents: 100000, amount_paid_cents: 100000, pending_balance_cents: 0 } as Treatment

  it('asks what happened with the rest when it goes under what was paid', () => {
    expect(question(paid, { price_cents: 70000, pending_balance_cents: 0 })).toBe('money')
    expect(question(appointment, { price_cents: 40000, pending_balance_cents: 0 })).toBe('money')
    expect(question(paid, { price_cents: 120000, pending_balance_cents: 20000 })).toBeUndefined()
    expect(question(paid, { price_cents: 70000 }, false)).toBeUndefined()
    expect(question({ ...paid, status: 'cancelled' }, { price_cents: 70000 })).toBe('money')
  })
})

describe('opening again a cancelled one that left 500.00 in favor of the patient', () => {
  const cancelled = { ...appointment, status: 'cancelled', pending_balance_cents: 250000, amount_paid_cents: 0, credit_left_cents: 50000 } as Treatment

  it('offers to charge what is left once that credit comes back, or all of it without that credit', () => {
    const complete = { treatment: cancelled, changes: { status: 'completed' as const } }
    expect(findQuestion(complete, true)).toBe('charge')
    expect(withChanges(complete)).toMatchObject({ amount_paid_cents: 50000, pending_balance_cents: 200000 })
    expect(withChanges({ treatment: cancelled, changes: { status: 'completed', without_credit: true } }))
      .toMatchObject({ amount_paid_cents: 0, pending_balance_cents: 250000 })
  })

  it('asks nothing when it comes back paid, or is still ahead', () => {
    expect(question({ ...cancelled, credit_left_cents: 250000 }, { status: 'completed' })).toBeUndefined()
    expect(question(cancelled, { status: 'pending' })).toBeUndefined()
  })
})

describe('what the person reads when it was saved', () => {
  const t = (key: string, values?: object) => (values ? `${key} ${JSON.stringify(values)}` : key)
  const expected_money = [{ price_cents: 250000, balance_cents: 200000 }]

  it.each([
    ['it was charged', { status: 'completed', pending_balance_cents: 0, expected_money }, {}, 'treatments.complete.charged'],
    ['it was refunded', { status: 'cancelled', money_answer: 'returned' }, { is_refunded: true }, 'treatments.refund.success'],
    ['it left a credit', { status: 'cancelled', money_answer: 'credit' }, { credit_left_cents: 50000 }, 'treatments.money.leftInFavor {"amount":"$500.00"}'],
    ['its price left a credit', { price_cents: 30000, money_answer: 'credit', expected_money }, {}, 'treatments.money.restInFavor {"amount":"$200.00"}'],
    ['its deposit was given back', { status: 'cancelled', money_answer: 'returned' }, {}, undefined],
    ['what is owed was corrected', { pending_balance_cents: 210000, expected_money }, {}, undefined],
  ] as const)('says that %s', (_name, changes, saved, words) => {
    expect(describeSavedChange(t, changes as unknown as TreatmentChanges, saved)).toBe(words)
  })
})
