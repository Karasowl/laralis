import { describe, expect, it } from 'vitest'
import { outsideLines, summarizeOutsideLines } from './outside-lines'

const supplies = [
  { id: 'gloves', name: 'Guantes', category: 'insumo', portions: 100, price_cents: 20_000 },
  { id: 'endo', name: 'Endodoncia Dra Quintanar', category: 'insumo', portions: 1, price_cents: 200_000 },
  { id: 'crown', name: 'Corona de zirconia', category: 'Laboratorio', portions: 1, price_cents: 90_000 },
]
const recipes = [
  { service_id: 'root', supply_id: 'gloves', qty: 2 },
  { service_id: 'root', supply_id: 'endo', qty: 1 },
  { service_id: 'crowns', supply_id: 'crown', qty: 2 },
  { service_id: 'cleaning', supply_id: 'gloves', qty: 2 },
]
type Row = Record<string, unknown>
const treatment = (id: string, service: 'root' | 'crowns' | 'cleaning', date: string, changes: Row = {}): Row => ({
  id, service_id: service, patient_id: 'ana', treatment_date: date, status: 'completed',
  price_cents: 500_000, amount_paid_cents: 500_000,
  variable_cost_cents: { root: 200_400, crowns: 180_000, cleaning: 400 }[service], ...changes,
})
const expense = (date: string, cents: number, description: string, changes: Row = {}): Row =>
  ({ expense_date: date, amount_cents: cents, description, category: 'Otros', ...changes })

const lines = (treatments: Row[], expenses: Row[] = []) => outsideLines({ treatments, expenses, recipes, supplies })
const missing = (treatments: Row[], expenses: Row[] = []) =>
  Object.fromEntries(lines(treatments, expenses).map((line) => [line.treatment_id, line.missing_cents]))

describe('what each treatment pays to others', () => {
  it('has the lab and the specialists, and never the materials', () => {
    expect(lines([treatment('t1', 'root', '2026-10-05'), treatment('t2', 'crowns', '2026-10-06'), treatment('t3', 'cleaning', '2026-10-06')]))
      .toMatchObject([
        { treatment_id: 't1', supply_id: 'endo', name: 'Endodoncia Dra Quintanar', date: '2026-10-05', expected_cents: 200_000, missing_cents: 200_000, is_charged: true },
        { treatment_id: 't2', supply_id: 'crown', expected_cents: 180_000 },
      ])
  })

  it('does not count more than what the treatment cost that day', () => {
    expect(missing([treatment('t1', 'root', '2026-10-05', { variable_cost_cents: 150_000 })])).toEqual({ t1: 150_000 })
  })

  it('joins the same work written twice in a recipe', () => {
    const twice = [...recipes, { service_id: 'root', supply_id: 'endo', qty: 1 }]
    const [line, ...others] = outsideLines({
      treatments: [treatment('t1', 'root', '2026-10-05', { variable_cost_cents: 400_400 })], expenses: [], recipes: twice, supplies,
    })
    expect(line.expected_cents).toBe(400_000)
    expect(others).toEqual([])
  })
})

describe('what is already in the expenses', () => {
  const two = [treatment('t1', 'root', '2026-10-05'), treatment('t2', 'root', '2026-10-20')]

  it('is not missing, whatever the month of the payment is', () => {
    expect(missing(two, [expense('2026-11-02', 200_000, 'Pago a Quintanar')])).toEqual({ t1: 200_000, t2: 0 })
  })

  it('is of work that was already done', () => {
    const later = [treatment('t1', 'root', '2026-10-05'), treatment('t2', 'root', '2026-12-20')]
    // A new treatment asks for its own payment, and does not take the ones of others
    expect(missing(later, [expense('2026-10-20', 200_000, 'Endodoncia'), expense('2026-11-20', 200_000, 'Endodoncia')]))
      .toEqual({ t1: 0, t2: 200_000 })
    expect(missing([later[1]], [expense('2026-12-19', 200_000, 'Endodoncia')])).toEqual({ t2: 200_000 })
    expect(missing([later[1]], [expense('2026-12-20', 200_000, 'Endodoncia')])).toEqual({ t2: 0 })
  })

  it('looks at the day before the amount', () => {
    const treatments = [treatment('t1', 'crowns', '2026-09-01'), treatment('t2', 'crowns', '2026-10-05', { variable_cost_cents: 90_000 })]
    expect(missing(treatments, [expense('2026-10-06', 180_000, 'Laboratorio')])).toEqual({ t1: 90_000, t2: 0 })
  })

  it('goes to the crown of the material that it says', () => {
    const metal = { id: 'metal', name: 'Corona de metal con porcelana', category: 'Laboratorio', portions: 1, price_cents: 90_000 }
    const lines = outsideLines({
      treatments: [treatment('t1', 'crowns', '2026-10-01'), treatment('t2', 'crowns', '2026-10-09', { service_id: 'metals' })],
      expenses: [expense('2026-10-10', 180_000, 'Corona de zirconia')],
      recipes: [...recipes, { service_id: 'metals', supply_id: 'metal', qty: 2 }], supplies: [...supplies, metal],
    })
    expect(lines.map((line) => line.missing_cents)).toEqual([0, 180_000])
  })

  it('pays one treatment and not two, also when it was a bit more expensive', () => {
    expect(missing(two, [expense('2026-10-05', 250_000, 'Endodoncia')])).toEqual({ t1: 0, t2: 200_000 })
  })

  it('pays several when the payment is of all of them', () => {
    expect(missing(two, [expense('2026-10-31', 400_000, 'Endodoncias de octubre')])).toEqual({ t1: 0, t2: 0 })
  })

  it('leaves the rest of what was paid in part', () => {
    expect(missing([two[0]], [expense('2026-10-05', 80_000, 'Endodoncia')])).toEqual({ t1: 120_000 })
  })

  it('counts as whole one that was almost what the recipe says', () => {
    expect(missing(two, [expense('2026-10-05', 185_000, 'Endodoncia')])).toEqual({ t1: 0, t2: 200_000 })
    expect(missing([two[0]], [expense('2026-10-05', 170_000, 'Endodoncia')])).toEqual({ t1: 30_000 })
  })

  it('knows who was paid by the short name of the recipe', () => {
    const surgery = { id: 'surgery', name: 'Cirujía con Leo', category: 'insumo', portions: 1, price_cents: 150_000 }
    const rows = {
      treatments: [treatment('t1', 'crowns', '2026-10-05'), treatment('t2', 'root', '2026-10-20', { service_id: 'molar', variable_cost_cents: 150_000 })],
      recipes: [...recipes, { service_id: 'molar', supply_id: 'surgery', qty: 1 }], supplies: [...supplies, surgery],
    }
    const left = (vendor: string) => outsideLines({ ...rows, expenses: [expense('2026-10-20', 150_000, 'Servicio', { vendor })] })
      .map((line) => line.missing_cents)
    expect(left('Leonardo Prueba')).toEqual([180_000, 0])
    expect(left('Gonzalo Prueba')).toEqual([180_000, 150_000])
  })

  it('goes to the work of who was paid', () => {
    const both = [treatment('t1', 'crowns', '2026-10-05'), treatment('t2', 'root', '2026-10-20')]
    expect(missing(both, [expense('2026-10-20', 200_000, 'Quintanar')])).toEqual({ t1: 180_000, t2: 0 })
    expect(missing(both, [expense('2026-10-20', 180_000, 'Laboratorio')])).toEqual({ t1: 0, t2: 200_000 })
  })

  it('does not use materials or other bills', () => {
    expect(missing([two[0]], [expense('2026-10-05', 200_000, 'Insumos para corona'), expense('2026-10-05', 200_000, 'Anuncios')]))
      .toEqual({ t1: 200_000 })
  })
})

describe('a payment that was written down for a treatment', () => {
  const two = [treatment('t1', 'root', '2026-10-05'), treatment('t2', 'root', '2026-10-05')]
  const linked = (cents: number, changes: Row = {}) =>
    expense('2026-10-05', cents, 'Endodoncia', { related_treatment_id: 't2', outside_supply_id: 'endo', ...changes })

  it.each([0, 120_000, 260_000])('leaves nothing missing with %i', (cents) => {
    expect(missing(two, [linked(cents)])).toEqual({ t1: 200_000, t2: 0 })
  })

  it('does not send to another treatment what had been paid before', () => {
    const before = expense('2026-10-05', 80_000, 'Quintanar')
    // It took the first one, so the answer is of that one
    expect(missing(two, [before])).toEqual({ t1: 120_000, t2: 200_000 })
    const answer = linked(120_000, { related_treatment_id: 't1', outside_before_cents: 80_000 })
    expect(missing(two, [before, answer])).toEqual({ t1: 0, t2: 200_000 })
  })

  it('stays out of the way when its treatment is no longer done', () => {
    expect(missing([two[0], { ...two[1], status: 'pending' }], [linked(200_000)])).toEqual({ t1: 200_000 })
  })

  it('goes with the one that was written again after deleting its treatment', () => {
    const again = treatment('t3', 'root', '2026-10-05')
    const older = treatment('t0', 'root', '2026-09-01')
    expect(missing([older, again], [linked(200_000)])).toEqual({ t0: 200_000, t3: 0 })
  })

  it('still pays its treatment when the recipe has another lab since then', () => {
    const withOther = {
      treatments: [treatment('t1', 'crowns', '2026-10-05')],
      expenses: [expense('2026-10-05', 95_000, 'Corona de otro laboratorio', { related_treatment_id: 't1', outside_supply_id: 'gone' })],
      recipes, supplies,
    }
    expect(outsideLines(withOther).map((line) => line.missing_cents)).toEqual([0])
  })

  it('pays the work of the same kind when the recipe changed and has two', () => {
    const both = [...recipes, { service_id: 'root', supply_id: 'crown', qty: 1 }]
    const lines = outsideLines({
      treatments: [treatment('t1', 'root', '2026-10-05', { variable_cost_cents: 300_000 })],
      expenses: [expense('2026-10-05', 200_000, 'Corona vieja', { related_treatment_id: 't1', outside_supply_id: 'gone' })],
      recipes: both, supplies,
    })
    expect(lines.map((line) => [line.supply_id, line.missing_cents])).toEqual([['endo', 200_000], ['crown', 0]])
  })
})

describe('the summary of a period', () => {
  const all = lines([
    treatment('t1', 'root', '2026-10-05'),
    treatment('t2', 'root', '2026-10-31'),
    treatment('t3', 'crowns', '2026-11-01'),
    treatment('t4', 'root', '2026-10-10', { amount_paid_cents: 0, is_paid: false }),
    treatment('t5', 'crowns', '2026-10-12', { is_refunded: true }),
  ], [expense('2026-10-05', 200_000, 'Quintanar')])

  it('has what is missing of the charged ones, the refunded ones included', () => {
    expect(summarizeOutsideLines(all, { from: '2026-10-01', to: '2026-10-31' })).toEqual({
      expected_cents: 580_000, registered_cents: 200_000, missing_cents: 380_000,
      works: [
        { name: 'Endodoncia Dra Quintanar', count: 1, cents: 200_000 },
        { name: 'Corona de zirconia', count: 1, cents: 180_000 },
      ],
    })
  })

  it('adds up by months', () => {
    const missingOf = (from?: string, to?: string) => summarizeOutsideLines(all, { from, to }).missing_cents
    expect(missingOf('2026-10-01', '2026-10-31') + missingOf('2026-11-01', '2026-11-30')).toBe(missingOf())
  })
})
