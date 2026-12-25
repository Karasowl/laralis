import { describe, expect, it } from 'vitest'
import {
  emptyTreatmentForm,
  errorsOfChanges,
  getServiceCostBasis,
  getServiceDefaults,
  getTreatmentCostCents,
  marginFromPrice,
  priceFromMargin,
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
  margin_pct: 60,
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

  // It costs 170. With 40% it is 238, and the nearest price of a counter is 250
  it('proposes the same price as Services when the service has none yet', () => {
    expect(getServiceDefaults({ ...service, price_cents: null })).toEqual({ minutes: 30, sale_price: 250, margin_pct: 40 })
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
    expect(treatmentToFormValues({ ...treatment, status: 'completed', pending_balance_cents })).toMatchObject({
      sale_price: 850.5, pending_balance: undefined, paid: 850.5,
    })
  })

  it('shows as its deposit what was paid of an appointment, also when an old one was saved as paid', () => {
    expect(treatmentToFormValues(treatment).paid).toBe(425.25)
    expect(treatmentToFormValues({ ...treatment, pending_balance_cents: 0 }).paid).toBe(850.5)
    expect(treatmentToFormValues({ ...treatment, pending_balance_cents: 85050 }).paid).toBeUndefined()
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
  const done = { status: 'completed' as const }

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
    expect(errorsOf({ ...done, sale_price: 1e12 })).toEqual({ sale_price: 'treatments.errors.priceInvalid' })
    expect(errorsOf({ sale_price: -1 })).toMatchObject({ sale_price: 'treatments.errors.priceInvalid' })
    expect(errorsOf({ sale_price: 1e12 })).toEqual({ sale_price: 'treatments.errors.priceInvalid' })
    expect(errorsOf({ quantity: 0 })).toEqual({ quantity: 'treatments.errors.quantityInvalid' })
  })

  it('refuses an amount typed behind the one that was there', () => {
    expect(errorsOf({ sale_price: 850.753 })).toEqual({ sale_price: 'treatments.errors.tooManyDecimals' })
    expect(errorsOf({ paid: 425.253 })).toEqual({ paid: 'treatments.errors.tooManyDecimals' })
    expect(errorsOf({ ...done, pending_balance: 425.253 })).toEqual({ pending_balance: 'treatments.errors.tooManyDecimals' })
    for (const amount of [0.07, 1.1, 33.33, 1005.29, 21474836.47]) {
      expect(errorsOf({ sale_price: amount, paid: amount })).toEqual({})
      expect(errorsOf({ ...done, sale_price: amount, pending_balance: amount })).toEqual({})
    }
  })

  it('asks for the amount once the balance is marked', () => {
    expect(errorsOf({ ...done, pending_balance: null })).toEqual({ pending_balance: 'treatments.errors.balanceRequired' })
    expect(errorsOf({ ...done, pending_balance: 0 })).toEqual({ pending_balance: 'treatments.errors.balanceRequired' })
  })

  it('does not let the balance, nor the deposit, be higher than the price', () => {
    expect(errorsOf({ ...done, pending_balance: 850.01 })).toEqual({
      pending_balance: 'treatments.errors.balanceExceedsPrice',
    })
    expect(errorsOf({ ...done, pending_balance: 850 })).toEqual({})
    expect(errorsOf({ paid: 850.01 })).toEqual({ paid: 'treatments.errors.depositExceedsPrice' })
    expect(errorsOf({ paid: 850 })).toEqual({})
    expect(errorsOf({ paid: -1 })).toEqual({ paid: 'treatments.errors.depositInvalid' })
  })

  it('takes a price under what was already paid, because saving it asks what happened with the rest', () => {
    expect(errorsOf({ ...done, paid: 400, pending_balance: undefined, sale_price: 100 })).toEqual({})
  })

  it('takes a treatment that is done for nothing, because only the server knows if it is free', () => {
    expect(errorsOf({ status: 'completed', sale_price: 0 })).toEqual({})
    expect(errorsOf({ status: 'completed', sale_price: undefined })).toEqual({ sale_price: 'treatments.errors.priceRequired' })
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
  const old = { ...validForm, treatment_date: '2099-01-01', treatment_time: '', status: 'completed' as const, pending_balance: 900 }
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

describe('the deposit of a saved appointment', () => {
  const saved: TreatmentFormData = { ...validForm, paid: 400 }
  const errorsAfter = (changes: Partial<TreatmentFormData>) =>
    errorsOfChanges(errorsOf({ ...saved, ...changes }), { ...saved, ...changes }, [saved])

  it('is wrong over the price only when it is the deposit that changes', () => {
    expect(errorsAfter({ sale_price: 300 })).toEqual({})
    expect(errorsAfter({ paid: 900 })).toEqual({ paid: 'treatments.errors.depositExceedsPrice' })
  })
})

describe('toCreatePayload', () => {
  it('sends whole cents and leaves the costs to the server', () => {
    expect(toCreatePayload({ ...validForm, sale_price: 850.5, paid: 425.25, treatment_time: '' })).toEqual({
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

  it('leaves an appointment owing everything', () => {
    expect(toCreatePayload(validForm)).toMatchObject({
      price_cents: 85000,
      pending_balance_cents: 85000,
      amount_paid_cents: 0,
    })
  })

  it('records the full payment of one that is done when no balance is marked', () => {
    expect(toCreatePayload({ ...validForm, status: 'completed' })).toMatchObject({
      price_cents: 85000,
      pending_balance_cents: 0,
      amount_paid_cents: 85000,
    })
  })

  it('leaves it owed when who creates it may not charge', () => {
    expect(toCreatePayload({ ...validForm, status: 'completed', paid: 100 }, false)).toMatchObject({
      pending_balance_cents: 85000,
      amount_paid_cents: 0,
    })
  })

  it('saves the lowest markup that the route takes when the treatment is sold at a loss', () => {
    const atLoss = { ...validForm, margin_pct: -20 }
    expect(errorsOf(atLoss)).toEqual({})
    expect(toCreatePayload(atLoss).margin_pct).toBe(0)
    expect(toUpdatePayload(atLoss, [validForm]).margin_pct).toBe(0)
  })
})

describe('toUpdatePayload', () => {
  const opened = treatmentToFormValues({ ...treatment, status: 'completed' })
  /** Whose it was goes with any change */
  const seen = [{ patient_id: 'p1' }]
  /** And how it was, with what is said of its money */
  const done = { status: 'completed', credit_left_cents: 0 }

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
    const expected_money = [{ price_cents: 85050, balance_cents: 42525, ...done }]
    // The price went up and the difference was paid there: the balance is the one it had, and still has to be sent
    expect(toUpdatePayload({ ...opened, sale_price: 900 }, [opened])).toEqual({
      price_cents: 90000, pending_balance_cents: 42525, expected_money, seen,
    })
    expect(toUpdatePayload({ ...opened, pending_balance: undefined }, [opened])).toEqual({ pending_balance_cents: 0, expected_money, seen })
    expect(toUpdatePayload({ ...opened, pending_balance: 100.1 }, [opened])).toEqual({ pending_balance_cents: 10010, expected_money, seen })
  })

  it('leaves the difference owed when the price of a paid one goes up, unless somebody says that it was paid', () => {
    const paid = treatmentToFormValues({ ...treatment, status: 'completed', amount_paid_cents: 85050, pending_balance_cents: 0 })
    const expected_money = [{ price_cents: 85050, balance_cents: 0, ...done }]
    expect(paid).toMatchObject({ paid: 850.5, pending_balance: undefined })
    expect(toUpdatePayload({ ...paid, sale_price: 900, pending_balance: 49.5 }, [paid])).toMatchObject({
      price_cents: 90000, pending_balance_cents: 4950, expected_money,
    })
    // Without the mark on screen it is paid, and the server has to be told
    expect(toUpdatePayload({ ...paid, sale_price: 900 }, [paid])).toMatchObject({ price_cents: 90000, pending_balance_cents: 0 })
  })

  it('puts back the price that was there when the answer to the wrong one got lost', () => {
    const wrong = { ...opened, sale_price: 77, pending_balance: undefined }
    // Together: somebody may charge just what the price goes down
    const expected_money = [{ price_cents: 85050, balance_cents: 42525, ...done }, { price_cents: 7700, balance_cents: 0, ...done }]

    expect(toUpdatePayload(opened, [opened, wrong])).toEqual({
      price_cents: 85050, pending_balance_cents: 42525, expected_money, seen: [...seen, ...seen],
    })
    expect(toUpdatePayload(wrong, [opened, wrong])).toEqual({
      price_cents: 7700, pending_balance_cents: 0, expected_money, seen: [...seen, ...seen],
    })
  })

  it('sends as owed what the deposit of an appointment leaves', () => {
    const appointment = treatmentToFormValues(treatment)
    expect(toUpdatePayload(appointment, [appointment])).toEqual({})
    expect(toUpdatePayload({ ...appointment, paid: 500 }, [appointment])).toEqual({
      pending_balance_cents: 35050,
      expected_money: [{ price_cents: 85050, balance_cents: 42525, status: 'pending', credit_left_cents: 0 }],
      seen,
    })
    expect(toUpdatePayload({ ...appointment, paid: undefined }, [appointment])).toMatchObject({ pending_balance_cents: 85050 })
  })

  it('does not say anything of the money of one that is cancelled', () => {
    const appointment = treatmentToFormValues(treatment)
    expect(toUpdatePayload({ ...appointment, status: 'cancelled', pending_balance: 100 }, [appointment])).toEqual({ status: 'cancelled', seen })
  })

  it('forgets what was left by one that is open, which the version before does not erase', () => {
    const open = treatmentToFormValues({ ...treatment, status: 'completed', credit_left_cents: 42525 })
    expect(open.credit_left).toBeUndefined()
    expect(toUpdatePayload({ ...open, pending_balance: 100 }, [open])).toMatchObject({ pending_balance_cents: 10000, expected_money: [done] })
  })

  it('says what a cancelled one left in favor of the patient, which comes back when it is opened again', () => {
    const cancelled = treatmentToFormValues({ ...treatment, status: 'cancelled', pending_balance_cents: 85050, credit_left_cents: 42525 })
    const open = { ...cancelled, status: 'pending' as const }
    // The second one was sent without an answer. If it was saved, nothing is left there
    expect(toUpdatePayload({ ...open, sale_price: 900 }, [cancelled, open]).expected_money).toEqual([
      { price_cents: 85050, balance_cents: 85050, status: 'cancelled', credit_left_cents: 42525 },
      { price_cents: 85050, balance_cents: 85050, status: 'pending', credit_left_cents: 0 },
    ])
  })

  it('erases the notes when the person clears them', () => {
    expect(toUpdatePayload({ ...opened, notes: '' }, [opened])).toEqual({ notes: '', seen: [{ patient_id: 'p1', notes: opened.notes }] })
  })
})
