import { describe, expect, it } from 'vitest'
import {
  creditTaken,
  getStartingMoney,
  mayLackPrice,
  type MoneyChange,
  planMoneyChange,
  sumCredit,
  type TreatmentMoney,
  usableCredit,
} from './treatment-money'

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

describe('planMoneyChange', () => {
  const treatment = (extra: Partial<TreatmentMoney> = {}): TreatmentMoney => ({
    status: 'completed', priceCents: 100000, paidCents: 100000, creditUsedCents: 0, creditLeftCents: 0, ...extra,
  })
  /** The money it ends with and what each movement of the credit adds or takes */
  const after = (saved: TreatmentMoney, change: MoneyChange) => {
    const plan = planMoneyChange(saved, change)
    if ('unansweredCents' in plan) return plan
    const { paidCents, creditUsedCents, creditLeftCents, priceCents } = plan.money
    return {
      paid: paidCents, owes: priceCents - paidCents, used: creditUsedCents, left: creditLeftCents,
      credits: Object.fromEntries(plan.credits.map(({ kind, cents }) => [kind, cents])),
      ...(plan.isRefund && { isRefund: true }),
    }
  }

  describe('cancelling', () => {
    it('asks what happened with all that was paid, or with a part', () => {
      expect(after(treatment(), { status: 'cancelled' })).toEqual({ unansweredCents: 100000 })
      expect(after(treatment({ status: 'scheduled', paidCents: 25000 }), { status: 'no_show' })).toEqual({ unansweredCents: 25000 })
      // The new price does not change what was paid
      expect(after(treatment(), { status: 'cancelled', priceCents: 40000 })).toEqual({ unansweredCents: 100000 })
    })

    it('asks nothing when nobody paid', () => {
      expect(after(treatment({ paidCents: 0 }), { status: 'cancelled' }))
        .toEqual({ paid: 0, owes: 100000, used: 0, left: 0, credits: {} })
    })

    it('moves to the credit what was paid, also what had come from it', () => {
      expect(after(treatment({ paidCents: 70000, creditUsedCents: 60000 }), { status: 'cancelled', answer: 'credit' }))
        .toEqual({ paid: 0, owes: 100000, used: 0, left: 70000, credits: { cancelled: 70000 } })
    })

    it('refunds one that is done, and leaves the trace of a deposit that was given back', () => {
      expect(after(treatment(), { status: 'cancelled', answer: 'returned' }))
        .toEqual({ paid: 100000, owes: 0, used: 0, left: 0, credits: {}, isRefund: true })
      expect(after(treatment({ status: 'scheduled', paidCents: 50000 }), { status: 'cancelled', answer: 'returned' }))
        .toEqual({ paid: 0, owes: 100000, used: 0, left: 0, credits: { cancelled: 50000, returned: -50000 } })
    })

    it('leaves alone one that was already cancelled', () => {
      const old = treatment({ status: 'cancelled', paidCents: 100000 })
      expect(after(old, { status: 'cancelled' })).toMatchObject({ paid: 100000, credits: {} })
      expect(after(old, { status: 'no_show', priceCents: 120000 })).toMatchObject({ paid: 100000, credits: {} })
      const left = treatment({ status: 'cancelled', paidCents: 0, creditLeftCents: 70000 })
      expect(after(left, { priceCents: 120000 })).toMatchObject({ owes: 120000, left: 70000, credits: {} })
    })
  })

  describe('opening it again', () => {
    const cancelled = treatment({ status: 'cancelled', paidCents: 0, creditLeftCents: 70000 })

    it('takes back what it left', () => {
      expect(after(cancelled, { status: 'scheduled' }))
        .toEqual({ paid: 70000, owes: 30000, used: 70000, left: 0, credits: { reactivated: -70000 } })
    })

    it('takes no more than its new price', () => {
      expect(after(cancelled, { status: 'completed', priceCents: 50000 }))
        .toEqual({ paid: 50000, owes: 0, used: 50000, left: 0, credits: { reactivated: -50000 } })
    })

    it('owes everything when the credit is gone', () => {
      expect(after(cancelled, { status: 'scheduled', withoutCredit: true }))
        .toEqual({ paid: 0, owes: 100000, used: 0, left: 0, credits: {} })
      expect(after(cancelled, { status: 'completed', withoutCredit: true, balanceCents: 0 }))
        .toEqual({ paid: 100000, owes: 0, used: 0, left: 0, credits: {} })
    })

    it('takes it back first when the rest is charged in the same step', () => {
      expect(after(cancelled, { status: 'completed', balanceCents: 10000 }))
        .toEqual({ paid: 90000, owes: 10000, used: 70000, left: 0, credits: { reactivated: -70000 } })
      // With more credit that the patient had from something else
      expect(after(cancelled, { status: 'completed', balanceCents: 0, creditCents: 40000 }))
        .toEqual({ paid: 100000, owes: 0, used: 100000, left: 0, credits: { reactivated: -70000, used: -30000 } })
      // And no more than what is said to be paid
      expect(after(cancelled, { status: 'completed', balanceCents: 60000 }))
        .toEqual({ paid: 40000, owes: 60000, used: 40000, left: 0, credits: { reactivated: -40000 } })
      expect(after(cancelled, { status: 'completed', balanceCents: 100000 })).toMatchObject({ paid: 0, credits: {} })
    })

    it('comes back as it was when it was cancelled before the credit existed', () => {
      expect(after(treatment({ status: 'cancelled', paidCents: 100000 }), { status: 'completed' }))
        .toEqual({ paid: 100000, owes: 0, used: 0, left: 0, credits: {} })
    })
  })

  describe('another price', () => {
    it('leaves what was paid as it is, and what is owed follows', () => {
      expect(after(treatment(), { priceCents: 120000 })).toMatchObject({ paid: 100000, owes: 20000, credits: {} })
      expect(after(treatment({ paidCents: 40000 }), { priceCents: 70000 })).toMatchObject({ paid: 40000, owes: 30000 })
    })

    it('asks what happened with what is left over, and it does not disappear', () => {
      expect(after(treatment(), { priceCents: 70000 })).toEqual({ unansweredCents: 30000 })
      expect(after(treatment(), { priceCents: 70000, answer: 'credit' }))
        .toMatchObject({ paid: 70000, owes: 0, credits: { price_lowered: 30000 } })
      expect(after(treatment(), { priceCents: 70000, answer: 'returned' }))
        .toMatchObject({ paid: 70000, owes: 0, credits: { price_lowered: 30000, returned: -30000 } })
    })

    it('asks it too of one that was cancelled before the credit existed, which still has what was paid', () => {
      const old = treatment({ status: 'cancelled' })
      expect(after(old, { priceCents: 70000 })).toEqual({ unansweredCents: 30000 })
      expect(after(old, { priceCents: 70000, answer: 'credit' }))
        .toMatchObject({ paid: 70000, left: 0, credits: { price_lowered: 30000 } })
    })
  })

  describe('charging with the credit', () => {
    const owed = treatment({ priceCents: 90000, paidCents: 0 })

    it('counts as paid, together with what is paid now', () => {
      expect(after(owed, { balanceCents: 0, creditCents: 60000 }))
        .toEqual({ paid: 90000, owes: 0, used: 60000, left: 0, credits: { used: -60000 } })
    })

    it('takes no more than what is being charged', () => {
      expect(after(owed, { balanceCents: 60000, creditCents: 60000 })).toMatchObject({ paid: 30000, used: 30000, credits: { used: -30000 } })
      expect(after(treatment(), { balanceCents: 0, creditCents: 60000 })).toMatchObject({ used: 0, credits: {} })
    })

    it('goes back to the patient when what was paid is corrected under it', () => {
      const paid = treatment({ priceCents: 90000, paidCents: 90000, creditUsedCents: 60000 })
      expect(after(paid, { balanceCents: 20000 })).toMatchObject({ paid: 70000, used: 60000, credits: {} })
      expect(after(paid, { balanceCents: 50000 })).toMatchObject({ paid: 40000, used: 40000, credits: { unused: 20000 } })
      expect(after(paid, { priceCents: 50000, answer: 'credit' }))
        .toMatchObject({ paid: 50000, used: 50000, credits: { price_lowered: 40000 } })
    })
  })

  it('never loses nor invents a peso: what is paid and what is in favor add up to what the patient gave', () => {
    let money = treatment()
    let credit = 0
    let given = 100000
    const step = (change: MoneyChange, paysNow = 0) => {
      const plan = planMoneyChange(money, change)
      if ('unansweredCents' in plan) throw new Error(`Nobody said what happened with ${plan.unansweredCents}`)
      money = plan.money
      credit += plan.credits.reduce((total, { cents }) => total + cents, 0)
      given += paysNow + plan.credits.filter(({ kind }) => kind === 'returned').reduce((total, { cents }) => total + cents, 0)
      expect(money.paidCents + credit).toBe(given)
      expect(money.paidCents).toBeGreaterThanOrEqual(0)
      expect(money.paidCents).toBeLessThanOrEqual(money.priceCents)
      expect(money.creditUsedCents).toBeLessThanOrEqual(money.paidCents)
    }

    step({ priceCents: 120000 })
    step({ balanceCents: 0 }, 20000)
    step({ priceCents: 70000, answer: 'credit' })
    step({ status: 'cancelled', answer: 'credit' })
    step({ status: 'scheduled' })
    step({ priceCents: 90000 })
    step({ status: 'completed', balanceCents: 0, creditCents: 15000 }, 5000)
    step({ status: 'scheduled' })
    step({ status: 'cancelled', answer: 'returned' })
    expect({ paid: money.paidCents, credit, given }).toEqual({ paid: 0, credit: 35000, given: 35000 })
  })
})

describe('mayLackPrice', () => {
  const done = { status: 'completed', priceCents: 0 }

  it('is what was done for nothing and costs something in the catalog, or is not there', () => {
    expect(mayLackPrice({ ...done, catalogCents: 250000 })).toBe(true)
    expect(mayLackPrice({ ...done, catalogCents: null })).toBe(true)
    expect(mayLackPrice(done)).toBe(true)
  })

  it('is not what the catalog gives for free, what has a price, nor what is not done yet', () => {
    expect(mayLackPrice({ ...done, catalogCents: 0 })).toBe(false)
    expect(mayLackPrice({ ...done, priceCents: 1, catalogCents: 250000 })).toBe(false)
    expect(mayLackPrice({ ...done, status: 'scheduled', catalogCents: 250000 })).toBe(false)
  })
})

describe('the credit of a patient', () => {
  it('is what its movements add up to', () => {
    expect(sumCredit([])).toBe(0)
    expect(sumCredit([{ amount_cents: 100000 }, { amount_cents: -60000 }, { amount_cents: null }])).toBe(40000)
  })

  it('is used up to what there is and what is owed', () => {
    expect(usableCredit(100000, 90000)).toBe(90000)
    expect(usableCredit(40000, 90000)).toBe(40000)
    expect(usableCredit(-1, 90000)).toBe(0)
  })
})

describe('creditTaken', () => {
  it('tells what comes back with a treatment from what is used to charge it', () => {
    const credits = [
      { kind: 'reactivated', cents: -50000 }, { kind: 'used', cents: -30000 }, { kind: 'unused', cents: 10000 },
    ] as const
    expect(creditTaken([...credits], 'reactivated')).toBe(50000)
    expect(creditTaken([...credits], 'used')).toBe(30000)
    expect(creditTaken([], 'used')).toBe(0)
  })
})
