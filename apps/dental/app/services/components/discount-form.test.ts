import { describe, expect, it } from 'vitest'
import {
  discountOf,
  discountSchema,
  draftOf,
  previewDiscount,
  previewDiscountForAll,
  type DiscountDraft,
} from './discount-form'

const cleaning = { id: 's1', name: 'Limpieza dental', price_cents: 65000, original_price_cents: 65000, discount_type: 'none', discount_value: 0, total_cost_cents: 19840 }
const filling = { id: 's2', name: 'Resina simple', price_cents: 80955, original_price_cents: 89950, discount_type: 'percentage', discount_value: 10, discount_reason: 'Promoción', total_cost_cents: 33670 }
const extraction = { id: 's3', name: 'Extracción', price_cents: 105000, original_price_cents: 120000, discount_type: 'fixed', discount_value: 150, total_cost_cents: 28860 }
const all = [cleaning, filling, extraction]

const draft = (discount_type: DiscountDraft['discount_type'], discount_value = '', discount_reason = ''): DiscountDraft =>
  ({ discount_type, discount_value, discount_reason })
const problem = (value: DiscountDraft, options: Parameters<typeof discountSchema>[0] = {}) => {
  const issue = discountSchema(options).safeParse(value).error?.issues[0]
  return issue && [issue.path[0], issue.message]
}

describe('discountSchema', () => {
  it('accepts decimals in both kinds of discount', () => {
    expect(problem(draft('percentage', '12.5'))).toBeUndefined()
    expect(problem(draft('fixed', '155.50'))).toBeUndefined()
    expect(problem(draft('percentage', '100'))).toBeUndefined()
  })

  it.each(['', '  ', '0', '-5', 'abc'])('asks for an amount when it reads "%s"', (value) => {
    expect(problem(draft('percentage', value))).toEqual(['discount_value', 'services.errors.discount_amount'])
    expect(problem(draft('fixed', value))).toEqual(['discount_value', 'services.errors.discount_amount'])
  })

  it('does not take more than everything off', () => {
    expect(problem(draft('percentage', '100.01'))).toEqual(['discount_value', 'services.errors.discount_percentage'])
    expect(problem(draft('fixed', '650'), { priceCents: 65000 })).toBeUndefined()
    expect(problem(draft('fixed', '650.01'), { priceCents: 65000 })).toEqual(['discount_value', 'services.errors.discount_over_price'])
    expect(problem(draft('fixed', '100000000'))).toEqual(['discount_value', 'services.errors.discount'])
  })

  it('ignores a hidden amount when there is no discount', () => {
    expect(problem(draft('none', ''), { removable: true })).toBeUndefined()
    expect(problem(draft('none', '-5'), { removable: true })).toBeUndefined()
  })

  it('asks for a kind of discount when there is none to remove', () => {
    expect(problem(draft('none'), { removable: false })).toEqual(['discount_type', 'services.errors.discount_type'])
  })

  it('does not apply the one for all when every service has its own, but still takes them off', () => {
    expect(problem(draft('percentage', '10'), { applicable: false })).toEqual(['discount_type', 'services.errors.discount_all_own'])
    expect(problem(draft('none'), { applicable: false })).toBeUndefined()
  })
})

describe('draft of a discount', () => {
  it('starts with what the service has', () => {
    expect(draftOf(filling)).toEqual(draft('percentage', '10', 'Promoción'))
    expect(draftOf(extraction)).toEqual(draft('fixed', '150'))
  })

  it('starts empty when the service has no discount', () => {
    expect(draftOf(cleaning)).toEqual(draft('none'))
    expect(draftOf(undefined)).toEqual(draft('none'))
    expect(draftOf({ ...cleaning, discount_type: null, discount_value: null })).toEqual(draft('none'))
  })

  it('turns what was typed into the discount to save', () => {
    expect(discountOf(draft('fixed', '155.50', '  Vecino  '))).toEqual({ type: 'fixed', value: 155.5, reason: 'Vecino' })
    expect(discountOf(draft('percentage', '10', '   '))).toEqual({ type: 'percentage', value: 10, reason: undefined })
    expect(discountOf(draft('none', '25', 'Promoción'))).toEqual({ type: 'none', value: 0, reason: undefined })
  })
})

describe('previewDiscount', () => {
  it('shows to the cent what will be saved', () => {
    expect(previewDiscount(filling, draft('percentage', '10'))).toMatchObject({ beforeCents: 89950, afterCents: 80955, savingsCents: 8995 })
    expect(previewDiscount(extraction, draft('fixed', '155.50'))).toMatchObject({ beforeCents: 120000, afterCents: 104450, savingsCents: 15550 })
  })

  it('starts from the price before the discount, not from the one that already has it', () => {
    expect(previewDiscount(extraction, draft('percentage', '15'))).toMatchObject({ beforeCents: 120000, afterCents: 102000 })
  })

  it('changes nothing while the amount is empty or negative', () => {
    expect(previewDiscount(filling, draft('percentage', ''))).toMatchObject({ afterCents: 89950, savingsCents: 0 })
    expect(previewDiscount(filling, draft('fixed', '-40'))).toMatchObject({ afterCents: 89950, savingsCents: 0 })
  })

  it('tells when the service ends up free or below its cost', () => {
    expect(previewDiscount(filling, draft('percentage', '100'))).toMatchObject({ afterCents: 0, free: true, belowCost: false })
    expect(previewDiscount(filling, draft('percentage', '70'))).toMatchObject({ afterCents: 26985, free: false, belowCost: true })
    expect(previewDiscount(filling, draft('percentage', '10'))).toMatchObject({ free: false, belowCost: false })
    expect(previewDiscount({ ...filling, total_cost_cents: null }, draft('percentage', '99'))).toMatchObject({ belowCost: false })
  })
})

describe('previewDiscountForAll', () => {
  it('gives the first service that changes as an example, to the cent', () => {
    expect(previewDiscountForAll(all, draft('percentage', '15')).example).toMatchObject({
      service: cleaning,
      beforeCents: 65000,
      afterCents: 55250,
    })
    const withoutPrice = { ...cleaning, id: 's0', price_cents: null, original_price_cents: null }
    expect(previewDiscountForAll([withoutPrice, filling], draft('percentage', '10')).example).toMatchObject({ service: filling })
    expect(previewDiscountForAll([withoutPrice], draft('percentage', '10'))).toEqual({ example: undefined, free: 0, belowCost: [] })
  })

  it('counts the services that end up free and names the ones that end up below their cost', () => {
    expect(previewDiscountForAll(all, draft('fixed', '700'))).toMatchObject({ free: 1, belowCost: ['Resina simple'] })
    expect(previewDiscountForAll(all, draft('percentage', '100'))).toMatchObject({ free: 3, belowCost: [] })
  })
})
