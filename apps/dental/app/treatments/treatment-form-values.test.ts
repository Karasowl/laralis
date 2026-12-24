import { describe, expect, it } from 'vitest'
import {
  balanceWithPrice,
  emptyTreatmentForm,
  errorsOfChanges,
  getServiceCostBasis,
  getServiceDefaults,
  getTreatmentCostCents,
  marginFromPrice,
  priceFromMargin,
  sumOfCopies,
  toCreatePayload,
  toUpdatePayload,
  treatmentFormSchema,
  treatmentToFormValues,
  type TreatmentFormData,
} from './treatment-form-values'

const treatment = {
  id: 't1',
  patient_id: 'p1',
  service_id: 's1',
  treatment_date: '2026-03-10',
  treatment_time: '10:30:00',
  minutes: 45,
  fixed_per_minute_cents: 400,
  variable_cost_cents: 12050,
  margin_pct: 60,
  price_cents: 85050,
  pending_balance_cents: 42525,
  status: 'pending' as const,
  notes: 'Revisar corona',
}

const validForm: TreatmentFormData = {
  ...emptyTreatmentForm('2026-03-10'),
  patient_id: 'p1',
  service_id: 's1',
  sale_price: 850,
}

function errorsOf(values: Partial<TreatmentFormData>) {
  const result = treatmentFormSchema.safeParse({ ...validForm, ...values })
  if (result.success) return {}
  return Object.fromEntries(result.error.issues.map((issue) => [issue.path.join('.'), issue.message]))
}

describe('cost, price and markup of a treatment', () => {
  it('adds the chair time and the materials', () => {
    expect(getTreatmentCostCents({ fixedPerMinuteCents: 400, variableCostCents: 12050 }, 45)).toBe(30050)
  })

  it('does not break while the duration is being typed', () => {
    const basis = { fixedPerMinuteCents: 400, variableCostCents: 12050 }
    expect(getTreatmentCostCents(basis, undefined)).toBe(12050)
    expect(getTreatmentCostCents(basis, Number.NaN)).toBe(12050)
    expect(getTreatmentCostCents(basis, -10)).toBe(12050)
  })

  it('reads the cost per minute behind the catalog cost of a service', () => {
    expect(
      getServiceCostBasis({ est_minutes: 30, fixed_cost_cents: 12000, variable_cost_cents: 5000 })
    ).toEqual({ fixedPerMinuteCents: 400, variableCostCents: 5000 })
    expect(getServiceCostBasis({ est_minutes: 0, fixed_cost_cents: 0, variable_cost_cents: 5000 })).toEqual({
      fixedPerMinuteCents: 0,
      variableCostCents: 5000,
    })
    expect(getServiceCostBasis(undefined)).toEqual({ fixedPerMinuteCents: 0, variableCostCents: 0 })
  })

  it('goes from markup to a price in whole pesos and back', () => {
    // 300.50 of cost plus 60% is 480.80
    expect(priceFromMargin(30050, 60)).toBe(481)
    expect(marginFromPrice(30050, 480.8)).toBe(60)
    expect(marginFromPrice(30050, 850.5)).toBe(183)
  })

  it('shows the loss when the price does not cover the cost, and never throws', () => {
    expect(marginFromPrice(50000, 400)).toBe(-20)
    expect(marginFromPrice(0, 100)).toBe(0)
    expect(priceFromMargin(30050, -5)).toBe(301)
  })
})

describe('getServiceDefaults', () => {
  const service = {
    est_minutes: 30,
    fixed_cost_cents: 12000,
    variable_cost_cents: 5000,
    price_cents: 85050,
  }

  it('fills the duration, the catalog price and its markup', () => {
    expect(getServiceDefaults(service)).toEqual({ minutes: 30, sale_price: 850.5, margin_pct: 400.3 })
  })

  it('works out a price from the cost when the service has none yet', () => {
    expect(getServiceDefaults({ ...service, price_cents: null })).toEqual({
      minutes: 30,
      sale_price: 272,
      margin_pct: 60,
    })
  })

  it('does not make up a price for a service that is free', () => {
    expect(getServiceDefaults({ ...service, price_cents: 0 })).toEqual({ minutes: 30, sale_price: 0, margin_pct: -100 })
  })

  it('uses half an hour when the service has no duration', () => {
    expect(getServiceDefaults({ price_cents: 50000 })).toEqual({ minutes: 30, sale_price: 500, margin_pct: 0 })
  })

  // The cost of the service is 170 pesos in 30 minutes, and 230 in 45
  it('leaves the price and the duration that were already written, with their markup', () => {
    expect(getServiceDefaults(service, { sale_price: 340 })).toEqual({ minutes: 30, sale_price: 340, margin_pct: 100 })
    expect(getServiceDefaults(service, { minutes: 45 })).toEqual({ minutes: 45, sale_price: 850.5, margin_pct: 269.8 })
    expect(getServiceDefaults(service, { sale_price: 0 })).toEqual({ minutes: 30, sale_price: 0, margin_pct: -100 })
    expect(getServiceDefaults({ ...service, price_cents: null }, { minutes: 45, sale_price: 460 })).toEqual({
      minutes: 45,
      sale_price: 460,
      margin_pct: 100,
    })
  })
})

describe('treatmentToFormValues', () => {
  it('keeps the cents of the price and of the balance', () => {
    expect(treatmentToFormValues(treatment)).toMatchObject({
      sale_price: 850.5,
      pending_balance: 425.25,
      treatment_time: '10:30',
      minutes: 45,
      notes: 'Revisar corona',
    })
  })

  it('shows the markup over the cost saved that day, not over the cost of today', () => {
    // Cost of that day: 45 min at 4.00 plus 120.50 of materials = 300.50
    expect(treatmentToFormValues(treatment).margin_pct).toBe(183)
  })

  it.each([0, null])('leaves the balance unmarked when nothing is owed (%s)', (pending_balance_cents) => {
    expect(treatmentToFormValues({ ...treatment, pending_balance_cents })).toMatchObject({
      sale_price: 850.5, pending_balance: undefined, paid: undefined,
    })
  })

  it('shows what is owed of an old one that does not have a balance', () => {
    const { pending_balance_cents: _, ...old } = treatment
    expect(treatmentToFormValues({ ...old, amount_paid_cents: 50000 })).toMatchObject({
      sale_price: 850.5, pending_balance: 350.5, paid: 500,
    })
  })

  it('opens a treatment sold below its cost as something that can be saved', () => {
    const values = treatmentToFormValues({ ...treatment, price_cents: 10000, pending_balance_cents: 0 })
    expect(treatmentFormSchema.safeParse(values).success).toBe(true)
  })
})

describe('treatmentFormSchema', () => {
  it('accepts a complete treatment', () => {
    expect(errorsOf({})).toEqual({})
  })

  it('names what is missing with a text of the app, never with one of the library', () => {
    const errors = errorsOf({ patient_id: '', service_id: '', treatment_date: '', sale_price: undefined, minutes: Number.NaN })
    expect(errors).toEqual({
      patient_id: 'treatments.errors.patientRequired',
      service_id: 'treatments.errors.serviceRequired',
      treatment_date: 'treatments.errors.dateRequired',
      sale_price: 'treatments.errors.priceRequired',
      minutes: 'treatments.errors.minutesInvalid',
    })
  })

  it('refuses a year typed with two digits, which saved the treatment in another century', () => {
    expect(errorsOf({ treatment_date: '0026-12-23' })).toEqual({ treatment_date: 'prescriptions.errors.date_invalid' })
    expect(errorsOf({ treatment_date: '122326-12-23' })).toEqual({ treatment_date: 'prescriptions.errors.date_invalid' })
  })

  it('rejects half minutes, negative amounts and prices nobody charges', () => {
    expect(errorsOf({ minutes: 30.5 })).toEqual({ minutes: 'treatments.errors.minutesInvalid' })
    expect(errorsOf({ minutes: 100000 })).toEqual({ minutes: 'treatments.errors.minutesInvalid' })
    expect(errorsOf({ sale_price: -1 })).toEqual({ sale_price: 'treatments.errors.priceInvalid' })
    expect(errorsOf({ sale_price: 1e12 })).toEqual({ sale_price: 'treatments.errors.priceInvalid' })
    expect(errorsOf({ quantity: 0 })).toEqual({ quantity: 'treatments.errors.quantityInvalid' })
  })

  it('refuses an amount typed behind the one that was there', () => {
    expect(errorsOf({ sale_price: 850.753 })).toEqual({ sale_price: 'treatments.errors.tooManyDecimals' })
    expect(errorsOf({ pending_balance: 425.253 })).toEqual({ pending_balance: 'treatments.errors.tooManyDecimals' })
    for (const amount of [0.07, 1.1, 33.33, 1005.29, 21474836.47]) {
      expect(errorsOf({ sale_price: amount, pending_balance: amount })).toEqual({})
    }
  })

  it('asks for the amount once the balance is marked', () => {
    expect(errorsOf({ pending_balance: null })).toEqual({ pending_balance: 'treatments.errors.balanceRequired' })
    expect(errorsOf({ pending_balance: 0 })).toEqual({ pending_balance: 'treatments.errors.balanceRequired' })
  })

  it('does not let the balance be higher than the price', () => {
    expect(errorsOf({ pending_balance: 850.01 })).toEqual({
      pending_balance: 'treatments.errors.balanceExceedsPrice',
    })
    expect(errorsOf({ pending_balance: 850 })).toEqual({})
  })

  it('does not take a price under what was already paid, and says it only once', () => {
    expect(errorsOf({ paid: 400, pending_balance: 600, sale_price: 100 })).toEqual({
      sale_price: 'treatments.errors.priceBelowPaid',
    })
    expect(errorsOf({ paid: 400, pending_balance: undefined, sale_price: 400 })).toEqual({})
  })

  it('asks for a price to complete a treatment', () => {
    expect(errorsOf({ status: 'completed', sale_price: 0 })).toEqual({
      status: 'treatments.errors.completedRequiresPrice',
    })
  })

  it('asks for the hour of an appointment that is still ahead', () => {
    expect(errorsOf({ treatment_date: '2099-01-01' })).toEqual({
      treatment_time: 'settings.calendar.timeRequired',
    })
    expect(errorsOf({ treatment_date: '2099-01-01', treatment_time: '09:00' })).toEqual({})
    expect(errorsOf({ treatment_date: '2099-01-01', status: 'cancelled' })).toEqual({})
  })
})

describe('errorsOfChanges', () => {
  // Saved before these rules: ahead and without an hour, and owing more than its price
  const old = { ...validForm, treatment_date: '2099-01-01', treatment_time: '', pending_balance: 900 }
  const errorsAfter = (changes: Partial<TreatmentFormData>) =>
    errorsOfChanges(errorsOf({ ...old, ...changes }), { ...old, ...changes }, [old])

  it('does not refuse a note for what was already wrong', () => {
    expect(Object.keys(errorsOf(old))).toEqual(['treatment_time', 'pending_balance'])
    expect(errorsAfter({ notes: 'Llamar antes' })).toEqual({})
  })

  it('asks for the hour when the day or the state changes, and for the balance when the money does', () => {
    expect(errorsAfter({ treatment_date: '2099-01-02' })).toEqual({ treatment_time: 'settings.calendar.timeRequired' })
    expect(errorsAfter({ sale_price: 800 })).toEqual({ pending_balance: 'treatments.errors.balanceExceedsPrice' })
  })
})

describe('toCreatePayload', () => {
  it('sends whole cents and leaves the costs to the server', () => {
    expect(toCreatePayload({ ...validForm, sale_price: 850.5, pending_balance: 425.25, treatment_time: '' })).toEqual({
      patient_id: 'p1',
      service_id: 's1',
      treatment_date: '2026-03-10',
      treatment_time: undefined,
      quantity: 1,
      minutes: 30,
      margin_pct: 60,
      status: 'pending',
      notes: '',
      price_cents: 85050,
      pending_balance_cents: 42525,
      amount_paid_cents: 42525,
    })
  })

  it('records the full payment when no balance is marked', () => {
    expect(toCreatePayload(validForm)).toMatchObject({
      price_cents: 85000,
      pending_balance_cents: 0,
      amount_paid_cents: 85000,
    })
  })

  it('saves the lowest markup that the route takes when the treatment is sold at a loss', () => {
    const atLoss = { ...validForm, margin_pct: -20 }
    expect(errorsOf(atLoss)).toEqual({})
    expect(toCreatePayload(atLoss).margin_pct).toBe(0)
    expect(toUpdatePayload(atLoss, [validForm]).margin_pct).toBe(0)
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

  it('comes back with the right price after one typed wrong', () => {
    const wrong = { ...owed, pending_balance: balanceWithPrice(owed, 100) }
    expect(wrong.pending_balance).toBe(600)
    expect(balanceWithPrice(wrong, 1000)).toBe(600)
  })

  it('leaves alone the balance that somebody typed', () => {
    expect(balanceWithPrice({ paid: undefined, pending_balance: 250 }, 1200)).toBe(250)
    expect(balanceWithPrice({ paid: undefined, pending_balance: undefined }, 1200)).toBeUndefined()
  })
})

describe('toUpdatePayload', () => {
  const opened = treatmentToFormValues(treatment)
  /** Whose it was goes with any change */
  const seen = [{ patient_id: 'p1' }]

  it('sends nothing but what the person changed', () => {
    expect(toUpdatePayload({ ...opened, notes: 'Otra nota' }, [opened])).toEqual({ notes: 'Otra nota', seen: [{ patient_id: 'p1', notes: opened.notes }] })
    expect(toUpdatePayload(opened, [opened])).toEqual({})
  })

  it('does not touch the money when only the date moves', () => {
    expect(toUpdatePayload({ ...opened, treatment_date: '2026-03-11', treatment_time: '' }, [opened])).toEqual({
      treatment_date: '2026-03-11',
      treatment_time: '',
      seen,
    })
  })

  it('sends the price and the balance only when they change', () => {
    // With the balance that was on screen, so the server can tell when somebody charged meanwhile
    const expected_money = [{ price_cents: 85050, balance_cents: 42525 }]
    // The price went up and the difference was paid there: the balance is the one it had, and still has to be sent
    expect(toUpdatePayload({ ...opened, sale_price: 900 }, [opened])).toEqual({
      price_cents: 90000, pending_balance_cents: 42525, expected_money, seen,
    })
    expect(toUpdatePayload({ ...opened, pending_balance: undefined }, [opened])).toEqual({ pending_balance_cents: 0, expected_money, seen })
    expect(toUpdatePayload({ ...opened, pending_balance: 100.1 }, [opened])).toEqual({ pending_balance_cents: 10010, expected_money, seen })
  })

  it('puts back the price that was there when the answer to the wrong one got lost', () => {
    const wrong = { ...opened, sale_price: 77, pending_balance: undefined }
    // Together: somebody may charge just what the price goes down
    const expected_money = [{ price_cents: 85050, balance_cents: 42525 }, { price_cents: 7700, balance_cents: 0 }]

    expect(toUpdatePayload(opened, [opened, wrong])).toEqual({
      price_cents: 85050, pending_balance_cents: 42525, expected_money, seen: [...seen, ...seen],
    })
    expect(toUpdatePayload(wrong, [opened, wrong])).toEqual({
      price_cents: 7700, pending_balance_cents: 0, expected_money, seen: [...seen, ...seen],
    })
  })

  it('erases the notes when the person clears them', () => {
    expect(toUpdatePayload({ ...opened, notes: '' }, [opened])).toEqual({ notes: '', seen: [{ patient_id: 'p1', notes: opened.notes }] })
  })
})
