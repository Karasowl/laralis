import { describe, expect, it } from 'vitest'
import type { Treatment } from '@/hooks/use-treatments'
import { findQuestion, withChanges } from './change-questions'

// 2,500.00 with a deposit of 500.00
const appointment = {
  id: 't1', status: 'pending', price_cents: 250000, amount_paid_cents: 50000, pending_balance_cents: 200000,
} as Treatment
const whoCharges = { canCharge: true }

describe('completing an appointment', () => {
  it('offers to charge what it owes', () => {
    expect(findQuestion(appointment, { status: 'completed' }, whoCharges)).toBe('charge')
  })

  it.each([
    ['nothing is owed', { ...appointment, amount_paid_cents: 250000, pending_balance_cents: 0 }, { status: 'completed' }, true],
    ['the form says that the rest was paid', appointment, { status: 'completed', pending_balance_cents: 0 }, true],
    ['it was already completed', { ...appointment, status: 'completed' }, { notes: 'Sin dolor', status: 'completed' }, true],
    ['who completes it may not charge', appointment, { status: 'completed' }, false],
    ['it is only moved to another day', appointment, { treatment_date: '2026-07-01' }, true],
  ] as const)('does not when %s', (_name, saved, changes, canCharge) => {
    expect(findQuestion(saved as Treatment, changes, { canCharge })).toBeUndefined()
  })

  it('offers what is owed with the price that is about to be saved', () => {
    expect(withChanges(appointment, { status: 'completed', price_cents: 300000 }))
      .toMatchObject({ status: 'completed', price_cents: 300000, amount_paid_cents: 50000, pending_balance_cents: 250000 })
    expect(withChanges(appointment, { status: 'completed', price_cents: 300000, pending_balance_cents: 100000 }))
      .toMatchObject({ amount_paid_cents: 200000, pending_balance_cents: 100000 })
  })
})
