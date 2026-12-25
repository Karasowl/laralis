import { expect, it } from 'vitest'
import { openPastAppointments } from './open-appointments'

const today = '2026-10-20'
const past = { status: 'scheduled', treatment_date: '2026-10-05', price_cents: 200_000 }

it('counts the ones that went by and what was paid for them', () => {
  expect(openPastAppointments([
    { ...past, amount_paid_cents: 50_000 },
    { ...past, status: 'pending', is_paid: true },
    { ...past, status: 'in_progress', amount_paid_cents: 0 },
  ], today)).toEqual({ count: 3, collected_cents: 250_000 })
})

it('leaves out the ones of today, the ones to come and the ones that did not take place', () => {
  expect(openPastAppointments([
    { ...past, treatment_date: today },
    { ...past, treatment_date: '2026-10-28' },
    { ...past, status: 'cancelled' },
    { ...past, status: 'no_show' },
    { ...past, status: 'completed' },
    { ...past, is_refunded: true, amount_paid_cents: 200_000 },
    { ...past, treatment_date: null },
  ], today)).toEqual({ count: 0, collected_cents: 0 })
})
