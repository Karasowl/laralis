import { calculateVariableCost } from '@/lib/calc/variable'

export type DiscountType = 'none' | 'percentage' | 'fixed'

export interface ServicePricing {
  price_cents?: number | null
  original_price_cents?: number | null
  discount_type?: string | null
  discount_value?: number | string | null
}

export interface RecipeLine {
  qty: number | string | null | undefined
  supply?: { price_cents?: number | null; portions?: number | null } | null
}

const toNumber = (value: unknown): number => {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

/**
 * What the patient pays. Stored prices already follow this rule: the percentage is applied to
 * the price and only the result is rounded, and a fixed discount is typed in pesos.
 */
export function priceAfterDiscount(originalPriceCents: number, discountType: string, discountValue: number): number {
  if (discountType === 'percentage') {
    return Math.max(0, Math.round(originalPriceCents * (1 - discountValue / 100)))
  }
  if (discountType === 'fixed') {
    return Math.max(0, originalPriceCents - Math.round(discountValue * 100))
  }
  return originalPriceCents
}

/** A discount in pesos bigger than the price is almost always a typing mistake, and it charges nothing */
export const isDiscountOverPrice = (originalPriceCents: number, discountType: string, discountValue: number): boolean =>
  discountType === 'fixed' && Math.round(discountValue * 100) > originalPriceCents

/**
 * Price before the discount. `price_cents` is what patients pay, so a stored original that does
 * not lead to it (older rows, or a price changed on its own) gives way to that price.
 */
export function priceBeforeDiscount(service: ServicePricing): number {
  const price = toNumber(service.price_cents)
  const original = toNumber(service.original_price_cents)
  const type = service.discount_type ?? 'none'
  const value = toNumber(service.discount_value)

  if (service.price_cents == null) return original
  if (service.original_price_cents != null && priceAfterDiscount(original, type, value) === price) return original
  if (type === 'percentage') return value < 100 ? Math.round(price / (1 - value / 100)) : original
  if (type === 'fixed') return price + Math.round(value * 100)
  return price
}

/** Profit as a percentage of the cost. Negative when the price does not cover it, null without a cost. */
export function markupPercent(priceCents: number, costCents: number): number | null {
  return costCents > 0 ? ((priceCents - costCents) / costCents) * 100 : null
}

/** Supplies of one service: quantity x price / portions, rounded once per line. */
export function recipeCostCents(lines: RecipeLine[]): number {
  return calculateVariableCost(
    lines.flatMap(({ qty, supply }) => {
      const quantity = toNumber(qty)
      const portions = toNumber(supply?.portions)
      if (quantity <= 0 || portions <= 0) return []
      return [{ supplyId: '', name: '', quantity, unitCostCents: toNumber(supply?.price_cents) / portions }]
    })
  )
}
