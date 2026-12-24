import { describe, expect, it } from 'vitest'
import { getStartingMoney } from './treatment-money'

describe('the money a treatment starts with', () => {
  const resin = { priceCents: 250000 }

  it.each(['scheduled', 'pending', 'in_progress'])('leaves a new one that is %s owing everything', (status) => {
    expect(getStartingMoney({ ...resin, status })).toEqual({ paidCents: 0, balanceCents: 250000 })
  })

  it('takes the deposit out of what is owed, said either way', () => {
    const owes200000 = { paidCents: 50000, balanceCents: 200000 }

    expect(getStartingMoney({ ...resin, status: 'scheduled', paidCents: 50000 })).toEqual(owes200000)
    expect(getStartingMoney({ ...resin, status: 'scheduled', balanceCents: 200000 })).toEqual(owes200000)
    expect(getStartingMoney({ ...resin, status: 'scheduled', paidCents: 50000, balanceCents: 200000 })).toEqual(owes200000)
  })

  it('does not take for charged an appointment that only repeats its price as paid', () => {
    expect(getStartingMoney({ ...resin, status: 'scheduled', paidCents: 250000 })).toEqual({ paidCents: 0, balanceCents: 250000 })
  })

  it('takes an appointment paid in full when it says that nothing is owed', () => {
    expect(getStartingMoney({ ...resin, status: 'scheduled', paidCents: 250000, balanceCents: 0 }))
      .toEqual({ paidCents: 250000, balanceCents: 0 })
  })

  it.each([
    ['paid', { paidCents: 250000, balanceCents: 0 }, { paidCents: 250000, balanceCents: 0 }],
    ['paid, without its balance', { paidCents: 250000 }, { paidCents: 250000, balanceCents: 0 }],
    ['with a debt', { balanceCents: 100000 }, { paidCents: 150000, balanceCents: 100000 }],
    ['without a word about its money', {}, { paidCents: 0, balanceCents: 250000 }],
  ])('leaves one that is already done as it comes: %s', (_name, money, expected) => {
    expect(getStartingMoney({ ...resin, status: 'completed', ...money })).toEqual(expected)
  })

  it('keeps no money in one that is born cancelled', () => {
    expect(getStartingMoney({ ...resin, status: 'cancelled', paidCents: 250000, balanceCents: 0 }))
      .toEqual({ paidCents: 0, balanceCents: 250000 })
  })

  it('owes nothing when it is free', () => {
    expect(getStartingMoney({ priceCents: 0, status: 'scheduled', paidCents: 0 })).toEqual({ paidCents: 0, balanceCents: 0 })
  })
})
