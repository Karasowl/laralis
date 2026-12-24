import { describe, it, expect } from 'vitest'
import {
  canRefundTreatment,
  canRegisterTreatmentPayment,
  deriveTreatmentPaymentState,
  getOwedCents,
  getTreatmentOutstandingBalanceCents,
} from '@/lib/calc/treatment-payment'

/**
 * Parity tests for the Convex port of the calculate_treatment_is_paid trigger
 * (migration 73). is_paid = COALESCE(pending,0)==0 OR status=='cancelled';
 * pending clamped to >= 0 afterwards.
 */
describe('deriveTreatmentPaymentState', () => {
  it('fully paid (pending 0) -> is_paid true', () => {
    expect(deriveTreatmentPaymentState({ pendingBalanceCents: 0, status: 'completed' })).toEqual({
      pendingBalanceCents: 0,
      isPaid: true,
    })
  })

  it('null pending -> treated as 0 -> is_paid true, clamped to 0', () => {
    expect(deriveTreatmentPaymentState({ pendingBalanceCents: null, status: 'scheduled' })).toEqual({
      pendingBalanceCents: 0,
      isPaid: true,
    })
  })

  it('positive pending -> is_paid false', () => {
    expect(deriveTreatmentPaymentState({ pendingBalanceCents: 5000, status: 'completed' })).toEqual({
      pendingBalanceCents: 5000,
      isPaid: false,
    })
  })

  it('cancelled is always is_paid true regardless of pending', () => {
    expect(deriveTreatmentPaymentState({ pendingBalanceCents: 5000, status: 'cancelled' })).toEqual({
      pendingBalanceCents: 5000,
      isPaid: true,
    })
  })

  it('negative pending -> is_paid false (COALESCE pre-clamp), pending clamped to 0', () => {
    expect(deriveTreatmentPaymentState({ pendingBalanceCents: -500, status: 'completed' })).toEqual({
      pendingBalanceCents: 0,
      isPaid: false,
    })
  })

  it('negative pending but cancelled -> is_paid true, pending clamped to 0', () => {
    expect(deriveTreatmentPaymentState({ pendingBalanceCents: -500, status: 'cancelled' })).toEqual({
      pendingBalanceCents: 0,
      isPaid: true,
    })
  })
})

describe('treatment payment availability', () => {
  it('uses the explicit pending balance as the source of truth', () => {
    expect(getTreatmentOutstandingBalanceCents({
      price_cents: 10000,
      amount_paid_cents: 0,
      pending_balance_cents: 2500,
    })).toBe(2500)
  })

  it('falls back to price minus paid amount for legacy records', () => {
    expect(getTreatmentOutstandingBalanceCents({
      price_cents: 10000,
      amount_paid_cents: 4000,
      pending_balance_cents: undefined,
    })).toBe(6000)
  })

  it('does not offer payments for cancelled, refunded, or settled treatments', () => {
    expect(canRegisterTreatmentPayment({ pending_balance_cents: 500, status: 'cancelled' })).toBe(false)
    expect(canRegisterTreatmentPayment({ pending_balance_cents: 500, is_refunded: true })).toBe(false)
    expect(canRegisterTreatmentPayment({ pending_balance_cents: 0, status: 'completed' })).toBe(false)
  })
})

describe('getOwedCents', () => {
  it('keeps what is owed for what is done apart from what the appointments will be', () => {
    expect(getOwedCents({ status: 'completed', pending_balance_cents: 30000 })).toEqual({ doneCents: 30000, bookedCents: 0 })
    for (const status of ['scheduled', 'pending', 'in_progress']) {
      expect(getOwedCents({ status, pending_balance_cents: 200000 })).toEqual({ doneCents: 0, bookedCents: 200000 })
    }
  })

  it('is nothing for what nobody will pay', () => {
    const nothing = { doneCents: 0, bookedCents: 0 }
    expect(getOwedCents({ status: 'completed', pending_balance_cents: 0 })).toEqual(nothing)
    expect(getOwedCents({ status: 'cancelled', pending_balance_cents: 30000 })).toEqual(nothing)
    expect(getOwedCents({ status: 'no_show', pending_balance_cents: 30000 })).toEqual(nothing)
    expect(getOwedCents({ status: 'completed', pending_balance_cents: 30000, is_refunded: true })).toEqual(nothing)
  })
})

describe('canRefundTreatment', () => {
  const done = { status: 'completed', price_cents: 100000 }

  it.each([
    ['paid', { ...done, pending_balance_cents: 0 }, true],
    ['paid in part', { ...done, pending_balance_cents: 99999 }, true],
    ['an old one without a balance', { ...done, amount_paid_cents: 40000 }, true],
    ['owing everything', { ...done, pending_balance_cents: 100000 }, false],
    ['free', { ...done, price_cents: 0, pending_balance_cents: 0 }, false],
    ['already refunded', { ...done, pending_balance_cents: 0, is_refunded: true }, false],
    ['an appointment with its deposit', { ...done, status: 'scheduled', pending_balance_cents: 50000 }, false],
  ])('%s: %#', (_name, treatment, expected) => {
    expect(canRefundTreatment(treatment)).toBe(expected)
  })
})
