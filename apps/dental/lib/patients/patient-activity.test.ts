import { describe, expect, it } from 'vitest'
import { getReceivedCents, summarizePatientActivity } from './patient-activity'

const row = (extra: Record<string, unknown>) => ({
  patient_id: 'a',
  status: 'completed',
  treatment_date: '2026-12-01',
  price_cents: 100000,
  pending_balance_cents: 0,
  ...extra,
})

describe('activity of each patient', () => {
  it('adds what was completed and what is owed for it, with the appointments apart', () => {
    const activity = summarizePatientActivity([
      row({}),
      row({ treatment_date: '2026-12-01T10:00:00Z', price_cents: 50000, pending_balance_cents: 20000 }),
      row({ status: 'scheduled', treatment_date: '2027-01-10', pending_balance_cents: 100000 }),
      row({ patient_id: 'b', price_cents: 1 }),
    ])
    expect(activity.get('a')).toEqual({ treatments: 3, visits: 2, spent_cents: 150000, paid_cents: 130000, balance_cents: 20000, booked_cents: 100000 })
    expect(activity.get('b')).toEqual({ treatments: 1, visits: 1, spent_cents: 1, paid_cents: 1, balance_cents: 0, booked_cents: 0 })
  })

  it('leaves cancelled out, and money given back is neither spent nor owed', () => {
    const activity = summarizePatientActivity([
      row({ status: 'cancelled', pending_balance_cents: 100000 }),
      row({ is_refunded: true, pending_balance_cents: 30000 }),
    ])
    expect(activity.get('a')).toEqual({ treatments: 1, visits: 1, spent_cents: 0, paid_cents: 0, balance_cents: 0, booked_cents: 0 })
  })

  it('does not know patients without treatments', () => {
    expect(summarizePatientActivity([]).get('a')).toBeUndefined()
  })
})

describe('what a patient has already paid', () => {
  it('leaves the deposit of an appointment apart from what was paid for what is done', () => {
    expect(getReceivedCents(row({ pending_balance_cents: 30000 }))).toEqual({ doneCents: 70000, bookedCents: 0 })
    expect(getReceivedCents(row({ status: 'pending', pending_balance_cents: 80000 }))).toEqual({ doneCents: 0, bookedCents: 20000 })
  })

  it('reads from the price the old ones that do not say what is left to pay', () => {
    expect(getReceivedCents({ status: 'completed', price_cents: 50000, amount_paid_cents: 20000 }).doneCents).toBe(20000)
  })

  it.each([
    ['given back', { is_refunded: true }],
    ['cancelled', { status: 'cancelled' }],
    ['of an appointment nobody came to', { status: 'no_show' }],
  ])('does not count what was %s', (_name, extra) => {
    expect(getReceivedCents(row(extra))).toEqual({ doneCents: 0, bookedCents: 0 })
  })
})
