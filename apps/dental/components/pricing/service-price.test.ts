import { describe, expect, it } from 'vitest'
import { isDiscountOverPrice, markupPercent, priceAfterDiscount, priceBeforeDiscount, recipeCostCents } from './service-price'

describe('priceAfterDiscount', () => {
  it('leaves the price alone without a discount', () => {
    expect(priceAfterDiscount(89950, 'none', 25)).toBe(89950)
  })

  it('rounds the price and not the discount, as the stored prices do', () => {
    expect(priceAfterDiscount(89950, 'percentage', 10)).toBe(80955)
    // 76,457.5: rounding the discount first would give 76,457
    expect(priceAfterDiscount(89950, 'percentage', 15)).toBe(76458)
  })

  it('takes a fixed discount in pesos and never goes below zero', () => {
    expect(priceAfterDiscount(120000, 'fixed', 150)).toBe(105000)
    expect(priceAfterDiscount(120000, 'fixed', 150.5)).toBe(104950)
    expect(priceAfterDiscount(10000, 'fixed', 150)).toBe(0)
    expect(priceAfterDiscount(10000, 'percentage', 100)).toBe(0)
  })
})

describe('isDiscountOverPrice', () => {
  it.each([
    ['fixed', 150, 10000, true],
    ['fixed', 150, 15000, false],
    ['fixed', 150.01, 15000, true],
    ['percentage', 100, 0, false],
    ['none', 150, 10000, false],
  ])('%s of %d over %i cents is %s', (type, value, price, over) => {
    expect(isDiscountOverPrice(price as number, type as string, value as number)).toBe(over)
  })
})

describe('priceBeforeDiscount', () => {
  it('uses the stored original when it leads to the price patients pay', () => {
    const service = { price_cents: 80955, original_price_cents: 89950, discount_type: 'percentage', discount_value: 10 }
    expect(priceBeforeDiscount(service)).toBe(89950)
    expect(priceBeforeDiscount({ price_cents: 0, original_price_cents: 5000, discount_type: 'percentage', discount_value: 100 })).toBe(5000)
  })

  it('keeps a service without price at zero, whatever discount it had', () => {
    expect(priceBeforeDiscount({ price_cents: 0, original_price_cents: 0, discount_type: 'fixed', discount_value: 200 })).toBe(0)
    expect(priceBeforeDiscount({ price_cents: 0, original_price_cents: 0, discount_type: 'percentage', discount_value: 10 })).toBe(0)
  })

  it('follows the price when it was changed without its original', () => {
    expect(priceBeforeDiscount({ price_cents: 70000, original_price_cents: 65000, discount_type: 'none', discount_value: 0 })).toBe(70000)
    expect(priceBeforeDiscount({ price_cents: 90000, original_price_cents: 89950, discount_type: 'percentage', discount_value: 10 })).toBe(100000)
    expect(priceBeforeDiscount({ price_cents: 90000, original_price_cents: null, discount_type: 'fixed', discount_value: 150 })).toBe(105000)
  })

  it('always leads back to the same price', () => {
    for (const price of [1, 333, 80955, 76458, 1234567]) {
      for (const discount of [0.5, 10, 33, 66.67, 99]) {
        const original = priceBeforeDiscount({ price_cents: price, discount_type: 'percentage', discount_value: discount })
        expect(priceAfterDiscount(original, 'percentage', discount)).toBe(price)
      }
    }
  })
})

describe('markupPercent', () => {
  it('is the profit over the cost, negative when the price does not cover it', () => {
    expect(markupPercent(13000, 10000)).toBeCloseTo(30)
    expect(markupPercent(10000, 10000)).toBe(0)
    expect(markupPercent(7500, 10000)).toBeCloseTo(-25)
  })

  it('has no value without a cost', () => {
    expect(markupPercent(10000, 0)).toBeNull()
  })
})

describe('recipeCostCents', () => {
  it('gives the same totals as the reference spreadsheet', () => {
    // CV - Cita Valoración: 5.82 pesos
    expect(
      recipeCostCents([
        { qty: 1, supply: { price_cents: 19000, portions: 100 } },
        { qty: 1, supply: { price_cents: 4500, portions: 50 } },
        { qty: 1, supply: { price_cents: 4600, portions: 50 } },
        { qty: 0.04, supply: { price_cents: 1625, portions: 1 } },
        { qty: 4, supply: { price_cents: 2000, portions: 100 } },
        { qty: 0.025, supply: { price_cents: 2600, portions: 1 } },
      ])
    ).toBe(582)
  })

  it('does not round the cost of one portion before multiplying', () => {
    // 11.22 pesos / 50 portions x 10
    expect(recipeCostCents([{ qty: 10, supply: { price_cents: 1122, portions: 50 } }])).toBe(224)
  })

  it('skips lines without a supply, a quantity or portions', () => {
    expect(
      recipeCostCents([
        { qty: 2, supply: null },
        { qty: '', supply: { price_cents: 100, portions: 1 } },
        { qty: -3, supply: { price_cents: 100, portions: 1 } },
        { qty: 2, supply: { price_cents: 100, portions: 0 } },
        { qty: '1.5', supply: { price_cents: 100, portions: 1 } },
      ])
    ).toBe(150)
  })
})
