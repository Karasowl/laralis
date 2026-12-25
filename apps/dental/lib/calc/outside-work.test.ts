import { describe, expect, it } from 'vitest'
import { isOutsideWork, summarizeOutsideWork } from './outside-work'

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
const root = { service_id: 'root', variable_cost_cents: 200_400 }
const summary = (treatments: Record<string, unknown>[], expenses: Record<string, unknown>[] = []) =>
  summarizeOutsideWork({ treatments, expenses, recipes, supplies })

describe('what counts as outside work', () => {
  it.each([
    [{ name: 'Lo que sea', category: 'Laboratorio' }],
    [{ name: 'Lo que sea', category: 'Recurso humano' }],
    [{ name: 'Puente de 3 unidades', category: 'insumo', portions: 1 }],
    [{ name: 'Cirugía de terceros molares', category: 'insumo', portions: 1 }],
  ])('%o', (supply) => expect(isOutsideWork(supply)).toBe(true))

  it.each([
    [{ name: 'Fresa para corona', category: 'insumo', portions: 1 }],
    [{ name: 'Cemento para puentes', category: 'insumo', portions: 1 }],
    // It comes in a box, and nobody sells a crown in portions
    [{ name: 'Coronas de acero infantil', category: 'insumo', portions: 24 }],
    [{ name: 'Guantes', category: 'insumo', portions: 1 }],
  ])('not %o', (supply) => expect(isOutsideWork(supply)).toBe(false))
})

describe('outside work of a period', () => {
  it('adds the lab and the specialists of each treatment, and never its materials', () => {
    const { expected_cents, works } = summary([root, root, { service_id: 'crowns', variable_cost_cents: 180_000 }])

    expect(expected_cents).toBe(580_000)
    expect(works).toEqual([
      { name: 'Endodoncia Dra Quintanar', count: 2, cents: 400_000 },
      { name: 'Corona de zirconia', count: 1, cents: 180_000 },
    ])
  })

  it('does not count more than what the treatment cost that day', () => {
    expect(summary([{ service_id: 'root', variable_cost_cents: 150_000 }]).expected_cents).toBe(150_000)
    expect(summary([{ service_id: 'cleaning', variable_cost_cents: 400 }]).works).toEqual([])
  })

  it.each([
    ['by its category', { subcategory: 'Laboratorio', description: 'Pago de la semana' }],
    ['by the name of the specialist', { description: 'Pago a Quintanar', category: 'Otros' }],
    ['by the work', { description: 'Corona de porcelana', category: 'Insumos' }],
  ])('recognizes a payment %s', (_how, expense) => {
    expect(summary([root], [{ ...expense, amount_cents: 80_000 }])).toMatchObject({
      registered_cents: 80_000, missing_cents: 120_000,
    })
  })

  it('does not take materials or other bills for a payment', () => {
    const expenses = [
      { description: 'Insumos para corona', amount_cents: 50_000 },
      { description: 'Limas de endodoncia', category: 'Otros', amount_cents: 30_000 },
      // The same person can charge for something else
      { description: 'Renta', vendor: 'Dra Quintanar', category: 'Otros', amount_cents: 400_000 },
      { description: 'Anuncios', category: 'Marketing', amount_cents: 60_000 },
    ]
    expect(summary([root], expenses)).toMatchObject({ registered_cents: 0, missing_cents: 200_000 })
  })

  it('misses nothing when more was paid than what this period used', () => {
    expect(summary([root], [{ category: 'Laboratorio', amount_cents: 900_000 }]).missing_cents).toBe(0)
  })
})
