import { describe, expect, it } from 'vitest'
import { isOutsidePayment, isOutsideWork, readPayment } from './outside-work'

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

describe('what counts as its payment', () => {
  const people = new Set(['quintanar'])

  it.each([
    [{ subcategory: 'Laboratorio', description: 'Pago de la semana' }],
    [{ description: 'Pago a Quintanar', category: 'Otros' }],
    [{ description: 'Corona de porcelana', category: 'Insumos' }],
  ])('%o', (expense) => expect(readPayment(expense, people)).not.toBeNull())

  it.each([
    [{ description: 'Insumos para corona' }],
    [{ description: 'Limas de endodoncia', category: 'Otros' }],
    // The same person can charge for something else
    [{ description: 'Renta', vendor: 'Dra Quintanar', category: 'Otros' }],
    [{ description: 'Anuncios', category: 'Marketing' }],
  ])('not %o', (expense) => expect(readPayment(expense, people)).toBeNull())

  it('is always the one that was written down for a treatment', () => {
    expect(isOutsidePayment({ description: 'Insumo propio', related_treatment_id: 't' })).toBe(true)
  })
})
