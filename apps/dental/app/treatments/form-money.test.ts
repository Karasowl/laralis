import { describe, expect, it } from 'vitest'
import { balanceWithPrice, moneyToFormValues, moneyWithStatus, owedCents, sumOfCopies } from './form-money'
import { emptyTreatmentForm, type TreatmentFormData } from './treatment-form-values'

const resin: TreatmentFormData = { ...emptyTreatmentForm('2026-07-01'), sale_price: 2500 }

describe('what is owed with what the form says', () => {
  it('is all of an appointment but its deposit', () => {
    expect(owedCents(resin)).toBe(250000)
    expect(owedCents({ ...resin, paid: 500 })).toBe(200000)
    expect(owedCents({ ...resin, paid: 2500 })).toBe(0)
    // While the price is not there yet
    expect(owedCents({ ...resin, sale_price: undefined, paid: 500 })).toBe(0)
  })

  it('is what was marked of one that is done', () => {
    expect(owedCents({ ...resin, status: 'completed' })).toBe(0)
    expect(owedCents({ ...resin, status: 'completed', pending_balance: 1000 })).toBe(100000)
  })
})

describe('changing the state in the form', () => {
  const after = (values: TreatmentFormData, status: TreatmentFormData['status'], isNew: boolean) =>
    ({ ...values, ...moneyWithStatus(values, status, isNew), status })

  it('leaves a new one paid when it is done, and owing everything again when it is not', () => {
    const done = after(resin, 'completed', true)
    expect(done).toMatchObject({ paid: undefined, pending_balance: undefined })
    expect(owedCents(done)).toBe(0)
    expect(owedCents(after(done, 'pending', true))).toBe(250000)
  })

  it('turns the deposit of a new one into what is left to pay, and back', () => {
    const done = after({ ...resin, paid: 500 }, 'completed', true)
    expect(done).toMatchObject({ paid: 500, pending_balance: 2000 })
    expect(after(done, 'pending', true)).toMatchObject({ paid: 500 })
    // Somebody typed what is owed instead
    expect(after({ ...done, paid: undefined, pending_balance: 1500 }, 'pending', true)).toMatchObject({ paid: 1000 })
  })

  it('does not forgive a saved one what it owes', () => {
    const saved = { ...resin, ...moneyToFormValues(250000, 250000, 'pending') }
    const done = after(saved, 'completed', false)
    expect(done).toMatchObject({ paid: 0, pending_balance: 2500 })
    expect(after(done, 'pending', false)).toMatchObject({ paid: undefined, pending_balance: 2500 })
  })

  it('remembers that a saved one was paid', () => {
    const done = { ...resin, status: 'completed' as const, ...moneyToFormValues(250000, 0, 'completed') }
    expect(owedCents(done)).toBe(0)
    const ahead = after(done, 'pending', false)
    expect(ahead.paid).toBe(2500)
    expect(owedCents(ahead)).toBe(0)
  })

  it('remembers what was paid with a price under it, whatever the state', () => {
    const lower = (saved: TreatmentFormData) => ({ ...saved, sale_price: 300, pending_balance: balanceWithPrice(saved, 300) })
    const ahead = after(lower({ ...resin, status: 'completed', ...moneyToFormValues(250000, 0, 'completed') }), 'pending', false)
    expect(ahead).toMatchObject({ paid: 2500, sale_price: 300 })
    expect(balanceWithPrice(after(ahead, 'completed', false), 3000)).toBe(500)

    // The deposit of a new one that pays for all of it
    const done = after({ ...resin, paid: 2500 }, 'completed', true)
    expect(after(done, 'pending', true)).toMatchObject({ paid: 2500 })
  })

  it('goes through cancelled without touching the money', () => {
    const saved = { ...resin, ...moneyToFormValues(250000, 200000, 'pending') }
    const cancelled = after(saved, 'cancelled', false)
    expect(cancelled).toMatchObject({ paid: 500, pending_balance: 2000 })
    expect(after(cancelled, 'pending', false)).toMatchObject({ paid: 500 })
    expect(after(cancelled, 'completed', false)).toMatchObject({ paid: 500, pending_balance: 2000 })
  })
})

describe('sumOfCopies', () => {
  it('adds up in cents what all of them cost, or what is owed for all of them', () => {
    expect(sumOfCopies(3, 850.75)).toBe(255225)
    expect(sumOfCopies(3, 552.25)).toBe(165675)
    expect(sumOfCopies(2, 0.01)).toBe(2)
    expect(sumOfCopies(100, 1005.29)).toBe(10052900)
  })

  it.each([undefined, 1, 0, -3, 2.5, 101, Number.NaN])('has nothing to add up with %s of them', (quantity) => {
    expect(sumOfCopies(quantity, 850.75)).toBeUndefined()
  })

  it.each([undefined, null, 0, -552.25, Number.NaN, Number.POSITIVE_INFINITY])('has nothing to add up with an amount of %s', (pesos) => {
    expect(sumOfCopies(3, pesos)).toBeUndefined()
  })
})

describe('balanceWithPrice', () => {
  // 1,000.00, of which 400.00 are paid
  const owed = { paid: 400, pending_balance: 600 }

  it('moves what is owed as much as the price, because what was paid stays the same', () => {
    expect(balanceWithPrice(owed, 1200)).toBe(800)
    expect(balanceWithPrice(owed, 850.5)).toBe(450.5)
    expect(balanceWithPrice({ paid: 0.2, pending_balance: 0.1 }, 0.4)).toBe(0.2)
    expect(balanceWithPrice(owed, 400)).toBeUndefined()
  })

  it('owes nothing under what was paid, and comes back with the right price after one typed wrong', () => {
    const wrong = { ...owed, pending_balance: balanceWithPrice(owed, 100) }
    expect(wrong.pending_balance).toBeUndefined()
    expect(balanceWithPrice(wrong, 1000)).toBe(600)
  })

  it('knows what was paid of one that owes nothing, so a higher price leaves the difference owed', () => {
    const paid = moneyToFormValues(100000, 0, 'completed')
    expect(paid).toEqual({ sale_price: 1000, paid: 1000, pending_balance: undefined })
    expect(balanceWithPrice(paid, 1200)).toBe(200)
    expect(balanceWithPrice(paid, 700)).toBeUndefined()
  })

  it('leaves alone the balance that somebody typed', () => {
    expect(balanceWithPrice({ paid: undefined, pending_balance: 250 }, 1200)).toBe(250)
    expect(balanceWithPrice({ paid: undefined, pending_balance: undefined }, 1200)).toBeUndefined()
  })
})
