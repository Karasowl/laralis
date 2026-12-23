import { describe, expect, it } from 'vitest'
import { hasDiscount, priceFigures } from './service-row'

const cleaning = {
  id: 's1',
  name: 'Limpieza dental',
  est_minutes: 45,
  margin_pct: 60,
  original_price_cents: 65000,
  price_cents: 65000,
  discount_type: 'none',
  discount_value: 0,
  fixed_cost_cents: 19080,
  variable_cost_cents: 760,
  total_cost_cents: 19840,
}
const filling = {
  ...cleaning,
  id: 's3',
  name: 'Resina simple',
  est_minutes: 60,
  margin_pct: 80,
  original_price_cents: 89950,
  price_cents: 80955,
  discount_type: 'percentage',
  discount_value: 10,
  fixed_cost_cents: 25440,
  variable_cost_cents: 8230,
  total_cost_cents: 33670,
}

describe('hasDiscount', () => {
  it('needs a kind of discount and an amount', () => {
    expect(hasDiscount(filling)).toBe(true)
    expect(hasDiscount({ ...filling, discount_type: 'fixed', discount_value: '150' })).toBe(true)
    expect(hasDiscount({ ...filling, discount_value: 0 })).toBe(false)
    expect(hasDiscount({ ...filling, discount_type: 'none' })).toBe(false)
    expect(hasDiscount({})).toBe(false)
  })
})

describe('priceFigures', () => {
  it('takes the price before the discount from the service, not from its cost', () => {
    expect(priceFigures(filling)).toMatchObject({
      priceCents: 80955,
      priceBeforeDiscountCents: 89950,
      discount: '10%',
      profitCents: 47285,
      status: 'ok',
    })
  })

  it('shows a fixed discount in pesos', () => {
    const service = { ...filling, discount_type: 'fixed', discount_value: 149.99, price_cents: 74951 }
    expect(priceFigures(service)).toMatchObject({ discount: '$149.99', priceBeforeDiscountCents: 89950 })
  })

  it('does not call discount one that takes nothing off', () => {
    expect(priceFigures(cleaning).discount).toBeNull()
    expect(priceFigures({ ...cleaning, discount_type: 'percentage' }).discount).toBeNull()
    expect(priceFigures({ ...cleaning, discount_type: null, discount_value: null }).discount).toBeNull()
  })

  it('keeps a configured markup of zero and leaves out one that nobody configured', () => {
    expect(priceFigures({ ...cleaning, margin_pct: 0 })).toMatchObject({ configuredMarkup: 0, suggestedPriceCents: 19840 })
    expect(priceFigures(cleaning)).toMatchObject({ configuredMarkup: 60, suggestedPriceCents: 31744 })
    expect(priceFigures({ ...cleaning, margin_pct: null })).toMatchObject({ configuredMarkup: null, suggestedPriceCents: null })
    expect(priceFigures({ ...cleaning, margin_pct: '' })).toMatchObject({ configuredMarkup: null })
    expect(priceFigures({ ...cleaning, margin_pct: -5 })).toMatchObject({ configuredMarkup: null, suggestedPriceCents: null })
  })

  it('works out the cost per minute from the service itself', () => {
    expect(priceFigures(cleaning).costPerMinuteCents).toBe(424)
    expect(priceFigures({ ...cleaning, est_minutes: 0 }).costPerMinuteCents).toBe(0)
  })

  it('tells apart a loss, a low markup and a service without cost', () => {
    expect(priceFigures({ ...cleaning, price_cents: 19839 }).status).toBe('loss')
    expect(priceFigures({ ...cleaning, price_cents: 19840 }).status).toBe('low')
    expect(priceFigures({ ...cleaning, price_cents: 21823 }).status).toBe('low')
    expect(priceFigures({ ...cleaning, price_cents: 21824 }).status).toBe('ok')
    expect(priceFigures({ ...cleaning, total_cost_cents: 0 })).toMatchObject({ status: 'ok', markup: null })
  })

  it('does not break with a stored row that lacks its fields', () => {
    expect(priceFigures({ id: 'old', name: 'Viejo' })).toMatchObject({ minutes: 0, costCents: 0, priceCents: 0, profitCents: 0, discount: null })
    expect(priceFigures({ id: 'old', name: 'Viejo', duration_minutes: 25 }).minutes).toBe(25)
  })
})
