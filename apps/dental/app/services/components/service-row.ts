import { markupPercent, priceBeforeDiscount, type ServicePricing } from '@/components/pricing/service-price'
import { normalizeText } from '@/lib/ai/data-tools/values'
import { calcularPrecioFinal, proposedPriceCents } from '@/lib/calc/tarifa'
import { formatCurrency, pesosToCents } from '@/lib/money'
import { MAX_MARGIN_PCT } from './service-draft'

/** Below it, a supply that goes up a little may leave the service without profit */
export const LOW_MARKUP_PCT = 10
/** The stored markup has two decimals, so it may be a hair above the one that its own price gives */
const STORED_MARKUP_ROUNDING = 0.01
const LOOKS_LIKE_ID = /^[0-9a-f-]{10,}$/i

/** What the list reads of a service. A stored row may lack any of these fields. */
export interface ListedService extends ServicePricing {
  id: string
  name?: string | null
  description?: string | null
  category?: string | null
  family_name?: string | null
  is_active?: boolean | null
  est_minutes?: number | null
  /** The name of est_minutes in older rows */
  duration_minutes?: number | null
  margin_pct?: number | string | null
  discount_reason?: string | null
  /** The discount came from the one for all the services. Without it, somebody put it in this one */
  discount_is_general?: boolean | null
  fixed_cost_cents?: number | null
  variable_cost_cents?: number | null
  total_cost_cents?: number | null
  /** Its supplies. Only an empty list says that nobody added any */
  service_supplies?: unknown[] | null
}

export interface CategoryOption {
  id?: string | null
  code?: string | null
  name?: string | null
  display_name?: string | null
  is_system?: boolean | null
  clinic_id?: string | null
}

export type ProfitStatus = 'loss' | 'low' | 'ok'

/**
 * Null when nobody configured it, or when the price asked for more than the app can store. Zero is a
 * configured markup: the service is sold at cost.
 */
function configuredMarkupOf({ margin_pct }: ListedService): number | null {
  const stored = margin_pct == null || margin_pct === '' ? NaN : Number(margin_pct)
  return stored >= 0 && stored < MAX_MARGIN_PCT ? stored : null
}

export function hasDiscount({ discount_type, discount_value }: ServicePricing): boolean {
  return (discount_type === 'percentage' || discount_type === 'fixed') && Number(discount_value) > 0
}

/** A discount that somebody put in this service. The one for all the services does not touch it. */
export const hasOwnDiscount = (service: ServicePricing & { discount_is_general?: boolean | null }): boolean =>
  hasDiscount(service) && service.discount_is_general !== true

function discountText(service: ListedService): string | null {
  if (!hasDiscount(service)) return null
  const value = Number(service.discount_value)
  return service.discount_type === 'percentage' ? `${value}%` : formatCurrency(pesosToCents(value))
}

/** A tiny loss rounds to zero, and "-0%" says nothing to the person. */
export const markupText = (markup: number, decimals: number) =>
  `${markup.toFixed(decimals).replace(/^-(?=0\.?0*$)/, '')}%`

/**
 * The price to charge to earn again the markup that was saved, or null when the price still reaches it. The
 * markup is saved for the price before the discount, so that is the one compared here.
 */
function suggestedPrice(beforeDiscountCents: number, costCents: number, configuredMarkup: number | null): number | null {
  const reached = markupPercent(beforeDiscountCents, costCents)
  if (reached === null || configuredMarkup === null || reached >= configuredMarkup - STORED_MARKUP_ROUNDING) return null
  const proposed = proposedPriceCents(costCents, configuredMarkup)
  // With a small markup the rounding may fall below the cost, and nobody should be told to charge that
  const price = proposed < costCents ? calcularPrecioFinal(costCents, configuredMarkup) : proposed
  return price > beforeDiscountCents ? price : null
}

/** Everything the list shows about the money of one service. */
export function priceFigures(service: ListedService) {
  const minutes = service.est_minutes || service.duration_minutes || 0
  const fixedCostCents = service.fixed_cost_cents ?? 0
  const costCents = service.total_cost_cents ?? 0
  // A price of zero is a free service. Without one, nobody has said how much it costs the patient
  const hasPrice = service.price_cents != null
  const priceCents = service.price_cents ?? 0
  const priceBeforeDiscountCents = priceBeforeDiscount(service)
  const markup = hasPrice ? markupPercent(priceCents, costCents) : null
  const configuredMarkup = configuredMarkupOf(service)
  const status: ProfitStatus =
    hasPrice && priceCents < costCents ? 'loss' : markup !== null && markup < LOW_MARKUP_PCT ? 'low' : 'ok'

  return {
    minutes,
    fixedCostCents,
    variableCostCents: service.variable_cost_cents ?? 0,
    withoutSupplies: service.service_supplies?.length === 0,
    costCents,
    // The settings of the clinic are not for every role, and the service already carries this cost
    costPerMinuteCents: minutes > 0 ? Math.round(fixedCostCents / minutes) : 0,
    hasPrice,
    priceCents,
    priceBeforeDiscountCents,
    discount: discountText(service),
    profitCents: priceCents - costCents,
    markup,
    status,
    configuredMarkup,
    // Two percentages with the same digits on the screen would only make the person look for a difference
    configuredMarkupDiffers:
      configuredMarkup !== null && markup !== null && markupText(configuredMarkup, 1) !== markupText(markup, 1),
    suggestedPriceCents: hasPrice ? suggestedPrice(priceBeforeDiscountCents, costCents, configuredMarkup) : null,
  }
}

export type PriceFigures = ReturnType<typeof priceFigures>

/** Every clinic has these ones, and none can change them. */
export const comesWithLaralis = ({ is_system, clinic_id }: CategoryOption) => !!is_system && !clinic_id

/**
 * Names of the categories. Each service keeps the id, the code or the name of its own, depending on
 * the screen that saved it. Null when there is no name to show.
 * The ones that come with Laralis are stored in Spanish, so `translate` gives their name in other languages.
 */
export function categoryLabeler(categories: CategoryOption[], translate?: (code: string) => string | undefined) {
  const labels = new Map<string, string>()
  for (const category of categories) {
    const { id, code, name, display_name } = category
    const translated = comesWithLaralis(category) ? translate?.(normalizeText(code || name)) : undefined
    const label = translated || display_name || name || code
    for (const key of [id, code, name, display_name].map(normalizeText)) {
      if (label && key && !labels.has(key)) labels.set(key, label)
    }
  }
  return (stored?: string | null): string | null => {
    const text = stored?.trim()
    if (!text) return null
    const key = normalizeText(text)
    // When the list could not be read, the ones that come with Laralis still have their name among the texts
    const name = labels.get(key) ?? (categories.length === 0 ? translate?.(key) : undefined)
    return name ?? (LOOKS_LIKE_ID.test(text) ? null : text)
  }
}

/** A service with the values that the list sorts and filters by. */
export function serviceRow<T extends ListedService>(service: T, category: string) {
  const figures = priceFigures(service)
  return {
    id: service.id,
    service,
    figures,
    category,
    // The table compares letter by letter, so an accent or a lower case would send a name to the end
    nameOrder: normalizeText(service.name),
    categoryOrder: normalizeText(category),
    minutes: figures.minutes,
    cost: figures.costCents,
    // In pesos, the way the filter is typed
    price: figures.priceCents / 100,
    takenOff: figures.priceBeforeDiscountCents - figures.priceCents,
    hasDiscount: figures.discount ? 'yes' : 'no',
  }
}

export type ServiceRow<T extends ListedService> = ReturnType<typeof serviceRow<T>>
