import { z } from 'zod'
import {
  isDiscountOverPrice, priceAfterDiscount, priceBeforeDiscount, type DiscountType, type ServicePricing,
} from '@/components/pricing/service-price'
import { normalizeFamilyName } from '@/lib/calc/service-family'
import { proposedPriceCents } from '@/lib/calc/tarifa'
import { numberFrom } from '@/lib/validation'

// Some imported price columns were INTEGER, so prices keep that limit
const MAX_PRICE_CENTS = 2_147_483_647
const MAX_DISCOUNT_VALUE = 99_999_999.99
const MAX_QUANTITY = 99_999_999.99
const MIN_QUANTITY = 0.0001
const MAX_MINUTES = 24 * 60

/** The messages are translation keys. An empty value counts as not sent. */
const optionalNumber = (message: string, rule: (schema: z.ZodNumber) => z.ZodNumber) =>
  z.preprocess(
    (value) => (value === undefined || value === null || value === '' ? undefined : numberFrom(value)),
    rule(z.number({ invalid_type_error: message })).optional()
  )

const priceCents = optionalNumber('services.errors.price', (schema) =>
  schema.min(0, 'services.errors.price').max(MAX_PRICE_CENTS, 'services.errors.price')
)

const quantity = optionalNumber('services.errors.quantity', (schema) =>
  schema.min(MIN_QUANTITY, 'services.errors.quantity').max(MAX_QUANTITY, 'services.errors.quantity')
)

const optionalText = (max: number, tooLong: string) => z
  .string()
  .max(max, tooLong)
  .nullish()
  .transform((value) => (value === undefined ? undefined : value?.trim() || null))

export const recipeLineSchema = z
  .object({
    supply_id: z
      .string({ required_error: 'services.errors.supply', invalid_type_error: 'services.errors.supply' })
      .trim()
      .min(1, 'services.errors.supply'),
    qty: quantity,
    quantity,
  })
  .refine((line) => (line.qty ?? line.quantity) !== undefined, 'services.errors.quantity')
  .transform((line) => ({ supply_id: line.supply_id, qty: Number(line.qty ?? line.quantity) }))

/** What a client may send about a service. A field that is not sent stays as it is stored. */
export const serviceInputSchema = z.object({
  name: z
    .string({ invalid_type_error: 'services.errors.name' })
    .trim()
    .min(1, 'services.errors.name')
    .max(200, 'services.errors.name_long')
    .optional(),
  category: optionalText(200, 'validation.invalid'),
  family_name: z.string().nullable()
    .transform(normalizeFamilyName)
    .pipe(z.string().max(100, 'validation.invalid').nullable())
    .optional(),
  is_active: z.boolean().optional(),
  est_minutes: optionalNumber('services.errors.minutes', (schema) =>
    schema.int('services.errors.minutes').min(1, 'services.errors.minutes').max(MAX_MINUTES, 'services.errors.minutes')
  ),
  description: optionalText(5000, 'services.errors.description_long'),
  margin_pct: optionalNumber('services.errors.margin', (schema) =>
    schema.min(0, 'services.errors.margin').max(999.99, 'services.errors.margin')
  ),
  // In pesos, the rest of the prices are in cents
  target_price: optionalNumber('services.errors.price', (schema) =>
    schema.min(0, 'services.errors.price').max(MAX_PRICE_CENTS / 100, 'services.errors.price')
  ),
  original_price_cents: priceCents,
  price_cents: priceCents,
  base_price_cents: priceCents,
  discount_type: z
    .enum(['none', 'percentage', 'fixed'], { errorMap: () => ({ message: 'services.errors.discount' }) })
    .optional(),
  discount_value: optionalNumber('services.errors.discount', (schema) =>
    schema.min(0, 'services.errors.discount').max(MAX_DISCOUNT_VALUE, 'services.errors.discount')
  ),
  discount_reason: optionalText(500, 'services.errors.reason_long'),
  /** It is the discount for all the services, not one for this service */
  discount_is_general: z.boolean().nullish(),
  supplies: z.array(recipeLineSchema).optional(),
  /** The recipe that the person had in front. When it is no longer the stored one, nothing is saved */
  recipe_before: z.array(z.object({ supply_id: z.string(), qty: z.number() })).optional(),
})

export type ServiceInput = z.infer<typeof serviceInputSchema>

/** Price before the discount that a request asks for, or undefined when it does not mention a price. */
export function requestedPriceCents(input: ServiceInput): number | undefined {
  // Forms send 0 as target price when nobody filled it in
  if (input.target_price) return Math.round(input.target_price * 100)
  return input.original_price_cents === undefined ? undefined : Math.round(input.original_price_cents)
}

/** A new service without a price takes the one its cost and its markup give. */
export function newServicePriceCents(input: ServiceInput, costCents = 0): number {
  const requested = requestedPriceCents(input)
  if (requested !== undefined) return requested
  return proposedPriceCents(Math.round(input.base_price_cents ?? costCents), input.margin_pct)
}

interface PricedService extends ServicePricing {
  margin_pct?: number | string | null
  discount_reason?: string | null
  discount_is_general?: boolean | null
}

function pricingKey(service: PricedService): string {
  const { price_cents, discount_type, discount_value, discount_reason, discount_is_general, margin_pct } = service
  const discount = (discount_type ?? 'none') === 'none'
    ? []
    : [discount_type, Number(discount_value ?? 0), discount_reason || null, discount_is_general === true]
  const markup = margin_pct == null || margin_pct === '' ? null : Number(margin_pct)
  return JSON.stringify([Number(price_cents ?? 0), priceBeforeDiscount(service), markup, ...discount])
}

/**
 * True when the columns to write move what the patient pays or what decides it: the price, the markup
 * and the discount, with its place in the one for all. Sending back the ones that were already stored
 * moves nothing.
 */
export const movesPrice = (current: PricedService, changes: PricedService): boolean =>
  pricingKey({ ...current, ...changes }) !== pricingKey(current)

/**
 * Columns to write for an edit. The price only moves when the request brings a price or a discount,
 * and it never comes from the costs. Returns the key of the message when the discount makes no sense.
 */
export function serviceChanges(current: ServicePricing, input: ServiceInput): Record<string, unknown> | string {
  const { name, est_minutes, description, margin_pct, category, discount_type, discount_value, discount_reason } = input
  const changes: Record<string, unknown> = { name, est_minutes, description, margin_pct, discount_type, discount_value, discount_reason }
  if (category !== undefined) changes.category = category ?? 'otros'
  if (input.family_name !== undefined) changes.family_name = input.family_name
  if (input.is_active !== undefined) changes.is_active = input.is_active
  if (discount_type === 'none') Object.assign(changes, { discount_value: 0, discount_reason: null })

  const type = discount_type ?? (current.discount_type as DiscountType | null | undefined) ?? 'none'
  const value = type === 'none' ? 0 : discount_value ?? Number(current.discount_value ?? 0)
  if (type === 'percentage' && value > 100) return 'services.errors.discount_percentage'

  // price_cents alone is the price of a service without discount
  const requested = requestedPriceCents(input) ?? (type === 'none' ? input.price_cents : undefined)
  if (requested !== undefined || discount_type !== undefined || discount_value !== undefined) {
    const original_price_cents = requested ?? priceBeforeDiscount(current)
    const price_cents = priceAfterDiscount(original_price_cents, type, value)
    // The window of the discount for all counts the services that it leaves free, so there it is on purpose
    const isMistake = !input.discount_is_general && isDiscountOverPrice(original_price_cents, type, value)
    if (isMistake && movesPrice(current, { original_price_cents, price_cents, discount_type: type, discount_value: value })) {
      return 'services.errors.discount_over_price'
    }
    Object.assign(changes, { original_price_cents, price_cents, final_price_with_discount_cents: price_cents })
  }
  return Object.fromEntries(Object.entries(changes).filter(([, column]) => column !== undefined))
}

/** Remembers where a discount came from, so the next one for all the services changes only the one before */
export const discountOrigin = ({ discount_type, discount_value, discount_is_general }: ServiceInput) =>
  discount_type === undefined && discount_value === undefined ? {} : { discount_is_general: discount_is_general === true }

/** The text of the first problem in the language of the person. */
export function describeInputProblem(
  t: { (key: string): string; has: (key: string) => boolean },
  error: z.ZodError
): string {
  const message = error.errors[0]?.message ?? ''
  return t.has(message) ? t(message) : t('validation.invalid')
}
