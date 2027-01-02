import { z } from 'zod'
import type { RecipeEntry } from '@/components/pricing/recipe'
import {
  markupPercent,
  priceBeforeDiscount,
  recipeCostCents,
  type RecipeLine,
  type ServicePricing,
} from '@/components/pricing/service-price'
import { PROPOSED_MARKUP_PCT, proposedPriceCents } from '@/lib/calc/tarifa'
import { calculateTreatmentCost } from '@/lib/calc/variable'
import { normalizeFamilyName } from '@/lib/calc/service-family'
import { pesosToCents } from '@/lib/money'

export const MAX_MARGIN_PCT = 999.99
const MAX_PRICE_PESOS = 21_474_836.47
const MAX_QUANTITY = 99_999_999.99

export interface EditableService extends ServicePricing {
  id: string
  clinic_id?: string
  name: string
  category?: string | null
  family_name?: string | null
  est_minutes: number
  description?: string | null
  service_supplies?: Array<{ supply_id: string; qty: number | string; supplies?: { name?: string } | null }>
}

export type SupplyPrices = Map<string, NonNullable<RecipeLine['supply']>>

export interface RecipeDraftLine {
  supply_id: string
  quantity: string
}

/** Numbers stay as they were typed, so a half written one never changes under the cursor. */
export interface ServiceDraft {
  name: string
  category: string
  family_name: string
  est_minutes: string
  description: string
  margin_pct: string
  price: string
  /** The last one typed rules: true for the price, false for the markup. The other is worked out. */
  priceRules: boolean
  supplies: RecipeDraftLine[]
}

const numberOrZero = (value: string): number => {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

const isBetween = (value: string, min: number, max: number) =>
  value.trim() !== '' && Number(value) >= min && Number(value) <= max

export const recipeDraftSchema = z.array(
  z
    .object({ supply_id: z.string(), quantity: z.string() })
    // A line without a supply is an empty line, it is left out
    .refine((line) => !line.supply_id || isBetween(line.quantity, 0.0001, MAX_QUANTITY), {
      path: ['quantity'],
      message: 'services.errors.quantity',
    })
)

export const serviceDraftSchema = z
  .object({
    name: z.string().trim().min(1, 'services.errors.name').max(200, 'services.errors.name_long'),
    category: z.string(),
    family_name: z.string().max(100, 'validation.invalid'),
    est_minutes: z
      .string()
      .refine((value) => isBetween(value, 1, 1440) && Number.isInteger(Number(value)), 'services.errors.minutes'),
    description: z.string().max(5000, 'services.errors.description_long'),
    margin_pct: z.string(),
    price: z.string(),
    priceRules: z.boolean(),
    supplies: recipeDraftSchema,
  })
  .superRefine((draft, ctx) => {
    if (draft.priceRules ? isBetween(draft.price, 0, MAX_PRICE_PESOS) : isBetween(draft.margin_pct, 0, MAX_MARGIN_PCT)) return
    const [field, message] = draft.priceRules
      ? ['price', 'services.errors.price']
      : ['margin_pct', 'services.errors.margin']
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: [field], message })
  })

export const recipeDraft = (service: EditableService): RecipeDraftLine[] =>
  (service.service_supplies ?? []).map((line) => ({ supply_id: line.supply_id, quantity: String(line.qty ?? '') }))

export function newServiceDraft(category: string): ServiceDraft {
  return {
    name: '',
    category,
    family_name: '',
    est_minutes: '30',
    description: '',
    margin_pct: String(PROPOSED_MARKUP_PCT),
    price: '',
    priceRules: false,
    supplies: [],
  }
}

/** The stored price rules: opening a service never moves it, whatever its cost is today. */
export function draftFromService(service: EditableService): ServiceDraft {
  return {
    name: service.name,
    category: service.category ?? '',
    family_name: service.family_name ?? '',
    est_minutes: String(service.est_minutes ?? ''),
    description: service.description ?? '',
    margin_pct: '',
    price: (priceBeforeDiscount(service) / 100).toFixed(2),
    priceRules: true,
    supplies: recipeDraft(service),
  }
}

export const recipeDraftCostCents = (lines: RecipeDraftLine[], supplies: SupplyPrices): number =>
  recipeCostCents(lines.map((line) => ({ qty: line.quantity, supply: supplies.get(line.supply_id) })))

/**
 * What the service costs and what is charged for it, with what is typed so far. Without the cost of a
 * minute the cost of the service is null, because a zero would look like a real one.
 */
export function serviceFigures(draft: ServiceDraft, costPerMinuteCents: number | null | undefined, supplies: SupplyPrices) {
  const variableCostCents = recipeDraftCostCents(draft.supplies, supplies)
  const cost = costPerMinuteCents == null
    ? { variableCostCents, fixedCostCents: null, baseCostCents: null }
    : calculateTreatmentCost(Math.max(0, numberOrZero(draft.est_minutes)), costPerMinuteCents, variableCostCents)
  const typedMargin = Math.min(MAX_MARGIN_PCT, Math.max(0, numberOrZero(draft.margin_pct)))
  if (!draft.priceRules) {
    return { ...cost, priceCents: proposedPriceCents(cost.baseCostCents ?? 0, typedMargin), markup: typedMargin }
  }
  const priceCents = pesosToCents(Math.max(0, numberOrZero(draft.price)))
  return { ...cost, priceCents, markup: cost.baseCostCents === null ? null : markupPercent(priceCents, cost.baseCostCents) }
}

export type ServiceFigures = ReturnType<typeof serviceFigures>

/** The recipe with which a service opened */
export const storedRecipe = (service: EditableService): RecipeEntry[] =>
  (service.service_supplies ?? []).map((line) => ({ supply_id: line.supply_id, qty: Number(line.qty) || 0 }))

/** The recipe of a window, without its empty lines */
export const typedRecipe = (lines: RecipeDraftLine[]): RecipeEntry[] =>
  lines.filter((line) => line.supply_id).map((line) => ({ supply_id: line.supply_id, qty: Number(line.quantity) }))

const recipeKey = (lines: RecipeEntry[]) =>
  JSON.stringify(lines.map(({ supply_id, qty }) => [supply_id, qty]).sort())

/** The recipe to send, or undefined when it is the one already stored. */
export function changedRecipe(lines: RecipeDraftLine[], service?: EditableService) {
  const recipe = typedRecipe(lines)
  return service && recipeKey(recipe) === recipeKey(storedRecipe(service)) ? undefined : recipe
}

/** The markup as it is stored: never negative, with two decimals and within the limit of the app. */
export const storableMarkup = (markup: number) => Math.round(Math.min(MAX_MARGIN_PCT, Math.max(0, markup)) * 100) / 100

/**
 * Everything for a new service. For one that existed, only what changed. Who cannot set prices sends
 * none, and the API gives a new service the proposed one.
 */
export function servicePayload(draft: ServiceDraft, figures: ServiceFigures, canSetPrices: boolean, service?: EditableService) {
  const before = service && draftFromService(service)
  const margin = figures.markup === null ? undefined : storableMarkup(figures.markup)
  const priceChanged = canSetPrices && (!service || !draft.priceRules || figures.priceCents !== priceBeforeDiscount(service))

  const family = normalizeFamilyName(draft.family_name)
  const payload = {
    family_name: family === normalizeFamilyName(before?.family_name) ? undefined : family,
    name: draft.name.trim() === before?.name ? undefined : draft.name.trim(),
    category: draft.category === before?.category ? undefined : draft.category || undefined,
    est_minutes: draft.est_minutes === before?.est_minutes ? undefined : Number(draft.est_minutes),
    description: draft.description === before?.description ? undefined : draft.description.trim() || null,
    margin_pct: priceChanged ? margin : undefined,
    original_price_cents: priceChanged ? figures.priceCents : undefined,
    supplies: changedRecipe(draft.supplies, service),
  }
  return Object.fromEntries(Object.entries(payload).filter(([, value]) => value !== undefined))
}
