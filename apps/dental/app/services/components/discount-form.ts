import { z } from 'zod'
import { priceAfterDiscount, priceBeforeDiscount, type DiscountType } from '@/components/pricing/service-price'
import { pesosToCents } from '@/lib/money'
import { hasDiscount, type ListedService } from './service-row'

const MAX_FIXED_PESOS = 99_999_999.99
const MAX_REASON = 500

/** The amount stays as it was typed, so a half written one never changes under the cursor. */
export interface DiscountDraft {
  discount_type: DiscountType
  discount_value: string
  discount_reason: string
}

export interface Discount {
  type: DiscountType
  value: number
  reason?: string
}

export interface DiscountRules {
  /** Price of the service. Without it, a fixed discount may be bigger than the price */
  priceCents?: number
  /** False when no service has a discount, so choosing none would do nothing */
  removable?: boolean
  /** False when every service has its own discount, so the one for all of them would do nothing */
  applicable?: boolean
}

export const discountSchema = ({ priceCents, removable = true, applicable = true }: DiscountRules = {}) =>
  z
    .object({
      discount_type: z.enum(['none', 'percentage', 'fixed']),
      discount_value: z.string(),
      discount_reason: z.string(),
    })
    .superRefine(({ discount_type: type, discount_value, discount_reason }, ctx) => {
      const reject = (field: keyof DiscountDraft, message: string) =>
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: [field], message })
      const value = Number(discount_value)
      if (type !== 'none' && discount_reason.length > MAX_REASON) reject('discount_reason', 'services.errors.reason_long')

      if (type === 'none') {
        if (!removable) reject('discount_type', 'services.errors.discount_type')
      } else if (!applicable) {
        reject('discount_type', 'services.errors.discount_all_own')
      } else if (!(value > 0)) {
        reject('discount_value', 'services.errors.discount_amount')
      } else if (type === 'percentage') {
        if (value > 100) reject('discount_value', 'services.errors.discount_percentage')
      } else if (value > MAX_FIXED_PESOS) {
        reject('discount_value', 'services.errors.discount')
      } else if (priceCents !== undefined && pesosToCents(value) > priceCents) {
        reject('discount_value', 'services.errors.discount_over_price')
      }
    })

export function draftOf(service?: ListedService | null): DiscountDraft {
  if (!service || !hasDiscount(service)) return { discount_type: 'none', discount_value: '', discount_reason: '' }
  return {
    discount_type: service.discount_type as DiscountType,
    discount_value: String(service.discount_value),
    discount_reason: service.discount_reason ?? '',
  }
}

export function discountOf(draft: DiscountDraft): Discount {
  if (draft.discount_type === 'none') return { type: 'none', value: 0, reason: undefined }
  return { type: draft.discount_type, value: Number(draft.discount_value), reason: draft.discount_reason.trim() || undefined }
}

/** The price that will be saved with what is typed so far. */
export function previewDiscount(service: ListedService, draft: DiscountDraft) {
  const value = Math.max(0, Number(draft.discount_value) || 0)
  const beforeCents = priceBeforeDiscount(service)
  const afterCents = priceAfterDiscount(beforeCents, draft.discount_type, value)
  const free = afterCents === 0 && beforeCents > 0
  return {
    beforeCents,
    afterCents,
    savingsCents: beforeCents - afterCents,
    free,
    belowCost: !free && afterCents < (service.total_cost_cents ?? 0),
  }
}

export function previewDiscountForAll(services: ListedService[], draft: DiscountDraft) {
  return services
    .map((service) => previewDiscount(service, draft))
    .reduce(
      (total, one) => ({
        beforeCents: total.beforeCents + one.beforeCents,
        afterCents: total.afterCents + one.afterCents,
        savingsCents: total.savingsCents + one.savingsCents,
        free: total.free + Number(one.free),
        belowCost: total.belowCost + Number(one.belowCost),
      }),
      { beforeCents: 0, afterCents: 0, savingsCents: 0, free: 0, belowCost: 0 }
    )
}
