import { describe, expect, it } from 'vitest'
import {
  amountOfMonth, defaultStart, fixedCostsOfMonth, paymentOf, toMonthlyCents, withAmountSince, type DatedCost,
} from './fixed-costs'

/** What a cost was in each of these months */
const months = (cost: DatedCost, ...list: string[]) => list.map((month) => amountOfMonth(cost, month))

describe('monthly amount of a fixed cost', () => {
  it.each([
    ['monthly', 1850000, 1850000],
    ['weekly', 100000, 433333], // 1,000.00 x 52 weeks / 12 months
    ['biweekly', 500000, 1000000], // 5,000.00 on the 15th and on the last day
    ['quarterly', 300000, 100000],
    ['yearly', 1200000, 100000],
    ['yearly', 999999999, 83333333],
  ] as const)('%s of %i cents is %i cents a month', (frequency, paid, monthly) => {
    expect(toMonthlyCents(paid, frequency)).toBe(monthly)
  })
})

describe('the rent goes up in December', () => {
  const rent = { concept: 'Renta', amount_cents: 1000000 }
  const raised = { ...rent, ...withAmountSince(rent, 1200000, '2026-12') }

  it('leaves November as it was, and every month before', () => {
    expect(months(raised, '2001-01', '2026-11', '2026-12', '2027-05')).toEqual([1000000, 1000000, 1200000, 1200000])
    expect(raised.amount_cents).toBe(1200000)
  })

  it('and again the year after, with the three amounts each in its months', () => {
    const again = withAmountSince(raised, 1350000, '2027-12')
    expect(months(again, '2026-11', '2026-12', '2027-11', '2027-12')).toEqual([1000000, 1200000, 1200000, 1350000])
  })

  it('is the same when it is saved twice, because the answer got lost', () => {
    expect(withAmountSince(raised, 1200000, '2026-12')).toEqual(withAmountSince(rent, 1200000, '2026-12'))
  })

  it('corrects the amount of the month without leaving the wrong one behind', () => {
    const corrected = withAmountSince(raised, 1250000, '2026-12')
    expect(corrected.previous_amounts).toEqual([{ from: null, amount_cents: 1000000 }])
    expect(months(corrected, '2026-11', '2026-12')).toEqual([1000000, 1250000])
  })

  it('had gone up before, or later, than what was written', () => {
    expect(months(withAmountSince(raised, 1200000, '2026-10'), '2026-09', '2026-10', '2026-12')).toEqual([1000000, 1200000, 1200000])
    const later = withAmountSince({ ...rent, ...withAmountSince(rent, 1200000, '2026-10') }, 1200000, '2026-12')
    expect(months(later, '2026-09', '2026-11', '2026-12')).toEqual([1000000, 1000000, 1200000])
  })

  it('was always that when the person says so', () => {
    expect(withAmountSince(raised, 1300000, null)).toEqual({ amount_cents: 1300000, effective_from: null, previous_amounts: [] })
  })

  it('does not change the row that it receives', () => {
    const history = [{ from: null, amount_cents: 1000000 }]
    withAmountSince({ amount_cents: 1200000, effective_from: '2026-10', previous_amounts: history }, 1300000, '2026-12')
    expect(history).toHaveLength(1)
  })
})

describe('fixedCostsOfMonth', () => {
  it('counts what was already stored in every month', () => {
    const stored = [{ id: 'rent', amount_cents: 1000000 }, { id: 'light', amount_cents: 80000, effective_from: null, previous_amounts: null }]
    expect(fixedCostsOfMonth(stored, '2020-01').map((cost) => cost.amount_cents)).toEqual([1000000, 80000])
  })

  it('leaves out the cost that had not started, and keeps the rest of its row', () => {
    const software = { id: 'software', concept: 'Software', amount_cents: 50000, effective_from: '2026-12' }
    expect(fixedCostsOfMonth([software], '2026-11')).toEqual([])
    expect(fixedCostsOfMonth([software], '2026-12')).toEqual([software])
  })

  it('takes a day as its month, and a missing amount as nothing', () => {
    expect(amountOfMonth({ amount_cents: 50000, effective_from: '2026-12' }, '2026-12-01')).toBe(50000)
    expect(amountOfMonth({}, '2026-12')).toBe(0)
  })
})

describe('since when an amount applies when nobody says it', () => {
  const rent = { amount_cents: 1000000, effective_from: '2026-03' }
  it('is always for a new cost, this month for another amount, and the same month for the same one', () => {
    expect(defaultStart(null, 1000000, '2026-12')).toBeNull()
    expect(defaultStart(rent, 1200000, '2026-12')).toBe('2026-12')
    expect(defaultStart(rent, 1000000, '2026-12')).toBe('2026-03')
    expect(defaultStart({ amount_cents: 1000000 }, 1000000, '2026-12')).toBeNull()
  })
})

describe('how a cost is paid', () => {
  it('is what the person wrote', () => {
    expect(paymentOf({ amount_cents: 83333, frequency: 'yearly', payment_cents: 1000000 })).toEqual({ frequency: 'yearly', payment_cents: 1000000 })
  })

  it.each([
    ['was saved before', { amount_cents: 83333 }],
    ['got its monthly amount changed by other means', { amount_cents: 90000, frequency: 'yearly' as const, payment_cents: 1000000 }],
    ['has a payment without its frequency', { amount_cents: 90000, payment_cents: 1000000 }],
    ['is a salary of 5,000 that was stored with 26 payments a year', { amount_cents: 1083333 }],
  ])('is every month when it %s', (_case, cost) => {
    expect(paymentOf(cost)).toEqual({ frequency: 'monthly', payment_cents: cost.amount_cents })
  })
})
