import { describe, expect, it } from 'vitest'
import { changedValues } from './changed-values'

describe('changedValues', () => {
  it('leaves out what the person did not change, so a correction made from another device stays', () => {
    const before = { vendor: '', quantity: 2, amount_pesos: 379.8, days: { manual: [1, 2] } }
    const typed = { ...before, vendor: 'Depósito Dental', days: { manual: [1, 2] } }
    expect(changedValues({ ...typed, amount_pesos: 379.8 }, before, typed)).toEqual({ vendor: 'Depósito Dental' })
  })

  it('compares what was typed and gives it as it is sent', () => {
    const before = { purchase_price_pesos: 1200, category: 'Dental' }
    const typed = { purchase_price_pesos: '1500.50', category: '' }
    expect(changedValues({ purchase_price_pesos: 1500.5, category: undefined }, before, typed))
      .toEqual({ purchase_price_pesos: 1500.5, category: undefined })
  })
})
