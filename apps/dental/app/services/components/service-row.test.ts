import { describe, expect, it } from 'vitest'
import { categoryLabeler, hasDiscount, markupText, priceFigures } from './service-row'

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

  it('leaves out the biggest markup that can be stored, because the person wrote a price above it', () => {
    const quickLook = { ...cleaning, price_cents: 50000, original_price_cents: 50000, total_cost_cents: 4240, margin_pct: 999.99 }
    expect(priceFigures(quickLook)).toMatchObject({ configuredMarkup: null, suggestedPriceCents: null })
  })

  it('suggests a price that still leaves the markup once the discount is taken', () => {
    const with60 = (discount_type: string, discount_value: number) =>
      priceFigures({ ...cleaning, discount_type, discount_value }).suggestedPriceCents
    expect(with60('fixed', 500)).toBe(31744 + 50000)
    expect(with60('percentage', 50)).toBe(63488)
    expect(with60('percentage', 100)).toBeNull()
  })

  it('writes a markup that rounds to zero without a minus sign', () => {
    expect(markupText(-0.157, 0)).toBe('0%')
    expect(markupText(-0.04, 1)).toBe('0.0%')
    expect(markupText(-0.2, 1)).toBe('-0.2%')
    expect(markupText(331.95, 0)).toBe('332%')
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

describe('categoryLabeler', () => {
  const labelOf = categoryLabeler([
    { id: '4ad937b9-708b-42b8-97ca-b07c0849f222', code: 'otros', name: 'otros', display_name: 'Otros' },
    { id: 'c2', code: 'cirugia_oral', name: 'cirugia_oral', display_name: 'Cirugía oral' },
    { id: 'c3', name: 'Estética' },
  ])

  it('gives the same name to everything that a service may keep of its category', () => {
    for (const stored of ['otros', 'Otros', ' OTROS ', '4ad937b9-708b-42b8-97ca-b07c0849f222']) expect(labelOf(stored)).toBe('Otros')
    for (const stored of ['cirugia_oral', 'Cirugía oral', 'cirugia oral', 'c2']) expect(labelOf(stored)).toBe('Cirugía oral')
    expect(labelOf('estetica')).toBe('Estética')
  })

  it('keeps the text of a category that is not in the list any more', () => {
    expect(labelOf('Ortodoncia')).toBe('Ortodoncia')
  })

  it('has no name without a category, or with an id that nobody knows', () => {
    expect(labelOf(null)).toBeNull()
    expect(labelOf('  ')).toBeNull()
    expect(labelOf('0c9f8d11-aaaa-4bbb-8ccc-1234567890ab')).toBeNull()
  })

  it('translates the ones that come with Laralis, whatever a service keeps of them, and never what the clinic wrote', () => {
    const english: Record<string, string> = { cirugia: 'Surgery', otros: 'Other' }
    const shared = { is_system: true, clinic_id: null }
    const nameOf = categoryLabeler(
      [
        { id: 'c1', name: 'cirugia', display_name: 'Cirugía', ...shared },
        { id: 'c2', name: 'laser', display_name: 'Láser', ...shared },
        { id: 'c3', name: 'otros', display_name: 'Otros', is_system: false, clinic_id: 'norte' },
      ],
      (code) => english[code]
    )
    for (const stored of ['c1', 'cirugia', 'Cirugía', 'CIRUGÍA ']) expect(nameOf(stored)).toBe('Surgery')
    expect(nameOf('laser')).toBe('Láser')
    expect(nameOf('otros')).toBe('Otros')
  })

  it('names the ones that come with Laralis also when the list could not be read', () => {
    const texts: Record<string, string> = { cirugia: 'Cirugía', otros: 'Otros' }
    const nameOf = categoryLabeler([], (code) => texts[code])
    expect(['otros', 'cirugia', 'Coronas'].map(nameOf)).toEqual(['Otros', 'Cirugía', 'Coronas'])
  })
})
