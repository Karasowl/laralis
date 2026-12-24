import { describe, expect, it } from 'vitest'
import type { FixedCost } from '@/hooks/use-fixed-costs'
import { changesToSend, fixedCostFormSchema, monthlyPlan, toFormValues, type FixedCostFormValues } from './fixed-cost-form'

const DECEMBER = '2026-12'
const cost = (row: Partial<FixedCost>) =>
  ({ id: 'c1', clinic_id: 'A', category: 'rent', concept: 'Renta', amount_cents: 1000000, created_at: '', updated_at: '', ...row }) as FixedCost
const rent = cost({})
const insurance = cost({ category: 'insurance', concept: 'Seguro', amount_cents: 83333, frequency: 'yearly', payment_cents: 1000000, effective_from: null })

/** What is sent after the person changes these fields of the window */
const send = (stored: FixedCost | null, typed: Partial<FixedCostFormValues>) =>
  changesToSend(fixedCostFormSchema.parse({ ...toFormValues(stored), ...typed }), stored, DECEMBER)

describe('the window of a fixed cost', () => {
  it('opens with the yearly receipt, so 11,000 is not taken as the amount of each month', () => {
    expect(toFormValues(insurance)).toMatchObject({ frequency: 'yearly', amount_pesos: 10000 })
    expect(send(insurance, { amount_pesos: '11000' })).toEqual({ amount_cents: 1100000, frequency: 'yearly', effective_from: DECEMBER })
  })

  it('opens what was saved before as an amount of every month', () => {
    expect(toFormValues(cost({ amount_cents: 83333 }))).toMatchObject({ frequency: 'monthly', amount_pesos: 833.33 })
    expect(send(rent, {})).toEqual({})
  })

  it('sends only what changed', () => {
    expect(send(insurance, { concept: 'Seguro del local' })).toEqual({ concept: 'Seguro del local' })
    expect(send(insurance, { effective_from: '2026-05' })).toEqual({ effective_from: '2026-05' })
  })

  it('starts another amount this month, or in the one that the person chooses', () => {
    expect(send(rent, { amount_pesos: '12000' })).toEqual({ amount_cents: 1200000, frequency: 'monthly', effective_from: DECEMBER })
    expect(send(rent, { amount_pesos: '12000', effective_from: null })).toMatchObject({ effective_from: null })
    expect(send(rent, { amount_pesos: '12000', effective_from: '2026-10' })).toMatchObject({ effective_from: '2026-10' })
  })

  it('sends a new cost whole, since always', () => {
    expect(send(null, { category: 'rent', concept: 'Renta', amount_pesos: '10000' }))
      .toEqual({ category: 'rent', concept: 'Renta', amount_cents: 1000000, frequency: 'monthly', effective_from: null })
  })
})

describe('while the person types', () => {
  const plan = (stored: FixedCost | null, typed: Partial<FixedCostFormValues>) => monthlyPlan({ ...toFormValues(stored), ...typed }, stored, DECEMBER)

  it('follows the amount, and goes back when it is the stored one again', () => {
    expect(plan(insurance, { amount_pesos: '11000' })).toEqual({ amountCents: 91667, effectiveFrom: DECEMBER })
    expect(plan(insurance, { amount_pesos: '10000' })).toEqual({ amountCents: 83333, effectiveFrom: null })
  })

  it.each(['', '-', 'mil'])('keeps the stored amount while it can only read "%s"', (amount_pesos) => {
    expect(plan(rent, { amount_pesos })).toEqual({ amountCents: 1000000, effectiveFrom: null })
  })
})
